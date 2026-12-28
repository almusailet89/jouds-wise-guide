// Asks each provider whether it will really serve us, not just whether the key exists.
import type { Provider } from "./provider-keys.ts";
import { ESSENTIAL_PRICE_ID, SIGNATURE_PRICE_ID } from "./stripe-plan.ts";

export type CheckState =
  | "ok" | "no_credits" | "invalid_key" | "no_access" | "busy" | "not_set" | "unavailable";

const TIMEOUT_MS = 8000;
const OUT_OF_CREDIT = /credit|insufficient|quota|billing|prepa/i;

export function classify(status: number, body: string): CheckState {
  if (status >= 200 && status < 300) return "ok";
  if (status === 402) return "no_credits";
  if (status === 429) return OUT_OF_CREDIT.test(body) ? "no_credits" : "busy";
  if (status === 401 || /api.?key not valid|API_KEY_INVALID/i.test(body)) return "invalid_key";
  if (status === 403 || status === 404) return "no_access";
  return "unavailable";
}

async function ask(url: string, init: RequestInit = {}): Promise<CheckState> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return classify(res.status, await res.text());
  } catch {
    return "unavailable";
  }
}

/** One-token reply: listing models succeeds even with no credits, a real reply does not. */
const checkOpenAI = (key: string) =>
  ask("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-4o-mini", max_tokens: 1, messages: [{ role: "user", content: "hi" }] }),
  });

/** Opens the same kind of voice session the Majlis uses, then hangs up before anything is said. */
async function checkGemini(key: string): Promise<CheckState> {
  const accepted = await ask("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
    headers: { "x-goog-api-key": key },
  });
  if (accepted !== "ok") return accepted;
  const model = Deno.env.get("GEMINI_LIVE_MODEL") ?? "gemini-3.8-live";
  return await new Promise<CheckState>((resolve) => {
    const ws = new WebSocket(
      `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(key)}`,
    );
    const finish = (state: CheckState) => {
      clearTimeout(timer);
      resolve(state);
      try { ws.close(); } catch { /* already closed */ }
    };
    const timer = setTimeout(() => finish("unavailable"), TIMEOUT_MS);
    ws.onopen = () => ws.send(JSON.stringify({
      setup: { model: `models/${model}`, generationConfig: { responseModalities: ["AUDIO"] } },
    }));
    ws.onmessage = () => finish("ok"); // the first message is always setupComplete
    ws.onerror = () => finish("unavailable");
    ws.onclose = (e) => finish(OUT_OF_CREDIT.test(e.reason) ? "no_credits" : "no_access");
  });
}

export const checkProvider = (provider: Provider, key: string): Promise<CheckState> =>
  provider === "openai" ? checkOpenAI(key) : checkGemini(key);

/** The two plans on sale must exist for this Stripe key. */
export async function checkStripe(key?: string): Promise<CheckState> {
  if (!key) return "not_set";
  const states = await Promise.all([ESSENTIAL_PRICE_ID, SIGNATURE_PRICE_ID].map((id) =>
    ask(`https://api.stripe.com/v1/prices/${id}`, { headers: { Authorization: `Bearer ${key}` } })));
  return states.find((s) => s !== "ok") ?? "ok";
}

export async function checkElevenLabs(key?: string): Promise<CheckState> {
  if (!key) return "not_set";
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
      headers: { "xi-api-key": key }, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    if (!res.ok) return /missing_permissions/.test(text) ? "ok" : classify(res.status, text);
    const { character_count: used, character_limit: limit } = JSON.parse(text);
    return limit > 0 && used >= limit ? "no_credits" : "ok";
  } catch {
    return "unavailable";
  }
}
