// Shared OpenAI helpers for JOOD edge functions.
//
// Why this exists (Dec 2026):
//  - gpt-4o and gpt-4o-mini shut down on the OpenAI API on 14 Jan 2027
//    (https://developers.openai.com/api/docs/deprecations). OpenAI's named
//    replacement is gpt-6-luna, which is also ~25x cheaper than gpt-4o.
//  - gpt-6-luna is a reasoning model: in Chat Completions it supports function
//    calling only with reasoning_effort "none", and it takes
//    max_completion_tokens instead of max_tokens.
//  - Web search and file/image reading use the Responses API.
//
// Every model is configurable with a Supabase secret, and every call falls back
// to the next model in its chain if the first one is rejected, so a wrong or
// retired model ID degrades gracefully instead of breaking chat.

const OPENAI = "https://api.openai.com/v1";

function env(name: string, fallback: string): string {
  const v = (Deno.env.get(name) ?? "").trim();
  return v || fallback;
}

/** Models used by ai-chat. Override with secrets without redeploying code. */
export function chatModelChain(kind: "full" | "fast"): string[] {
  const primary = kind === "fast"
    ? env("JOOD_CHAT_MODEL_FAST", "gpt-6-luna")
    : env("JOOD_CHAT_MODEL", "gpt-6-luna");
  // Legacy fallback keeps working until 14 Jan 2027.
  const legacy = kind === "fast" ? "gpt-4o-mini" : "gpt-4o";
  return [...new Set([primary, env("JOOD_CHAT_MODEL_FALLBACK", legacy)])];
}

export function searchModelChain(): string[] {
  return [...new Set([env("JOOD_SEARCH_MODEL", "gpt-6-luna"), "gpt-6.1-terra", "gpt-4o-mini"])];
}

export function filesModelChain(): string[] {
  return [...new Set([env("JOOD_FILES_MODEL", "gpt-6.1-terra"), "gpt-6-luna", "gpt-4o"])];
}

/** Newer reasoning-family models take different parameters than gpt-4o. */
export function isReasoningFamily(model: string): boolean {
  return /^(gpt-5|gpt-6|o\d)/i.test(model);
}

// deno-lint-ignore no-explicit-any
type Json = any;

/**
 * Chat Completions call with automatic model fallback.
 * `base` is a legacy-style body (max_tokens, temperature); it is adapted per model.
 */
export async function chatCompletionWithFallback(
  apiKey: string,
  models: string[],
  base: Json,
): Promise<{ data: Json; model: string }> {
  let lastErr = "";
  for (const model of models) {
    const body: Json = { ...base, model };
    if (isReasoningFamily(model)) {
      body.max_completion_tokens = base.max_tokens;
      delete body.max_tokens;
      delete body.temperature;
      // Function calling in Chat Completions needs reasoning effort "none".
      body.reasoning_effort = "none";
      if (!body.tools) delete body.parallel_tool_calls;
    }
    const res = await fetch(`${OPENAI}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return { data: await res.json(), model };
    lastErr = `${model} ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`;
    console.warn("[openai] chat model rejected, trying next:", lastErr);
    // Only fall through on errors a different model could fix.
    if (![400, 404, 422].includes(res.status)) break;
  }
  throw new Error(`OpenAI ${lastErr}`);
}

async function responsesWithFallback(
  apiKey: string,
  models: string[],
  build: (model: string) => Json,
): Promise<{ data: Json; model: string }> {
  let lastErr = "";
  for (const model of models) {
    const res = await fetch(`${OPENAI}/responses`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(build(model)),
    });
    if (res.ok) return { data: await res.json(), model };
    lastErr = `${model} ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`;
    console.warn("[openai] responses model rejected, trying next:", lastErr);
    if (![400, 404, 422].includes(res.status)) break;
  }
  throw new Error(`OpenAI ${lastErr}`);
}

export interface Source { title: string; url: string }

/** Pull the answer text and url_citation sources out of a Responses API result. */
export function parseResponsesOutput(data: Json): { text: string; sources: Source[] } {
  let text = typeof data?.output_text === "string" ? data.output_text : "";
  const sources: Source[] = [];
  const seen = new Set<string>();
  for (const item of data?.output ?? []) {
    if (item?.type !== "message") continue;
    for (const part of item.content ?? []) {
      if (!text && typeof part?.text === "string") text += part.text;
      for (const a of part?.annotations ?? []) {
        if (a?.type === "url_citation" && typeof a.url === "string" && /^https:\/\//.test(a.url) && !seen.has(a.url)) {
          seen.add(a.url);
          sources.push({ title: String(a.title || new URL(a.url).hostname).slice(0, 120), url: a.url });
        }
      }
    }
  }
  return { text: text.trim(), sources: sources.slice(0, 8) };
}

/** Live web search with citations (Responses API, web_search tool). */
export async function webSearch(
  apiKey: string,
  query: string,
  opts: { english: boolean; instructions: string },
): Promise<{ text: string; sources: Source[]; model: string }> {
  const { data, model } = await responsesWithFallback(apiKey, searchModelChain(), (m) => ({
    model: m,
    instructions: opts.instructions,
    input: query,
    tools: [{
      type: m.startsWith("gpt-4o") ? "web_search_preview" : "web_search",
      user_location: { type: "approximate", country: "SA", city: "Riyadh", timezone: "Asia/Riyadh" },
    }],
    max_output_tokens: 1400,
  }));
  const out = parseResponsesOutput(data);
  return { ...out, model };
}

export interface Attachment { name: string; mime: string; data: string /* base64, no prefix */ }

export const ALLOWED_ATTACHMENT_MIME = new Set([
  "image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf",
]);
export const MAX_ATTACHMENTS = 3;
// ~7.5 MB of base64 per file (~5.6 MB binary), ~15 MB per request.
export const MAX_ATTACHMENT_B64 = 7_500_000;
export const MAX_TOTAL_B64 = 15_000_000;

/** Validate untrusted attachments from the client. Returns an error string or null. */
export function validateAttachments(raw: unknown): { list: Attachment[]; error: string | null } {
  if (raw == null) return { list: [], error: null };
  if (!Array.isArray(raw)) return { list: [], error: "attachments must be an array" };
  if (raw.length > MAX_ATTACHMENTS) return { list: [], error: `max ${MAX_ATTACHMENTS} files` };
  let total = 0;
  const list: Attachment[] = [];
  for (const a of raw as Json[]) {
    const mime = String(a?.mime ?? "");
    const data = String(a?.data ?? "");
    const name = String(a?.name ?? "file").replace(/[^\p{L}\p{N} ._()-]/gu, "").slice(0, 80) || "file";
    if (!ALLOWED_ATTACHMENT_MIME.has(mime)) return { list: [], error: `unsupported file type: ${mime}` };
    if (!/^[A-Za-z0-9+/=]+$/.test(data)) return { list: [], error: "file data must be base64" };
    if (data.length > MAX_ATTACHMENT_B64) return { list: [], error: "file too large (max ~5 MB)" };
    total += data.length;
    list.push({ name, mime, data });
  }
  if (total > MAX_TOTAL_B64) return { list: [], error: "files too large in total" };
  return { list, error: null };
}

/** Read images / PDFs and answer the user's message about them (Responses API). */
export async function answerWithAttachments(
  apiKey: string,
  opts: {
    instructions: string;
    history: { role: string; content: string }[];
    message: string;
    attachments: Attachment[];
    maxTokens: number;
  },
): Promise<{ text: string; model: string }> {
  const content: Json[] = [{ type: "input_text", text: opts.message }];
  for (const a of opts.attachments) {
    const dataUrl = `data:${a.mime};base64,${a.data}`;
    if (a.mime === "application/pdf") {
      content.push({ type: "input_file", filename: a.name.endsWith(".pdf") ? a.name : `${a.name}.pdf`, file_data: dataUrl });
    } else {
      content.push({ type: "input_image", image_url: dataUrl });
    }
  }
  const input: Json[] = [
    ...opts.history.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content })),
    { role: "user", content },
  ];
  const { data, model } = await responsesWithFallback(apiKey, filesModelChain(), (m) => ({
    model: m,
    instructions: opts.instructions,
    input,
    max_output_tokens: opts.maxTokens,
    ...(isReasoningFamily(m) ? { reasoning: { effort: "low" } } : {}),
  }));
  return { text: parseResponsesOutput(data).text, model };
}
