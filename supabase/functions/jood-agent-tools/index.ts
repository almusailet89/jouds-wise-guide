import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { runAgentTool } from "../_shared/agent-tools.ts";

// Jood Agent Tools: ElevenLabs Conversational AI server-tool webhook.
// Locked 2026-12-21 (security hardening): every call must carry the shared secret
// in the "x-jood-agent-secret" header, matching the JOOD_AGENT_TOOLS_SECRET
// function secret. If that secret is not set, every call is refused (fail closed).
// Previous version (v4) had no authentication at all and accepted any user_id.

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const expected = Deno.env.get("JOOD_AGENT_TOOLS_SECRET") ?? "";
  const given = req.headers.get("x-jood-agent-secret") ?? "";
  if (expected.length < 16 || !safeEqual(given, expected)) {
    return json({ error: "unauthorized" }, 401);
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );

  try {
    const { tool_name, parameters } = await req.json();
    const userId = parameters?.user_id;
    if (!userId || typeof userId !== "string") return json({ error: "user_id required" }, 400);
    if (typeof tool_name !== "string") return json({ error: "tool_name required" }, 400);

    const params = { ...(parameters ?? {}) } as Record<string, unknown>;
    delete params.user_id;
    const result = await runAgentTool(supabase, userId, tool_name, params);
    return json(result, 200);
  } catch (err) {
    console.error("jood-agent-tools error:", err);
    return json({ error: "internal" }, 500);
  }
});
