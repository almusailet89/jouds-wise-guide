// Admin-only: save and test the AI provider keys. A key is never sent back to the browser.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { corsHeadersFor } from "../_shared/cors.ts";
import { getProviderKey, type Provider } from "../_shared/provider-keys.ts";
import { checkProvider } from "../_shared/provider-check.ts";

const PROVIDERS: Provider[] = ["openai", "gemini"];

/** A valid key is worth saving even while the account behind it is out of credits. */
const SAVEABLE = ["ok", "no_credits", "busy"];

serve(async (req) => {
  const cors = corsHeadersFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );
    const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    const { data: { user } } = await supabase.auth.getUser(token);
    if (!user) return reply({ error: "unauthorized" }, 401);
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
    if (!roles?.some((r: { role: string }) => r.role === "admin")) return reply({ error: "forbidden" }, 403);

    const { action, provider, key } = await req.json();

    if (action === "status") {
      const status: Record<string, { last4: string } | null> = {};
      for (const p of PROVIDERS) {
        const k = await getProviderKey(supabase, p);
        status[p] = k ? { last4: k.slice(-4) } : null;
      }
      return reply({ status });
    }

    if (!PROVIDERS.includes(provider)) return reply({ error: "unknown_provider" }, 400);

    if (action === "test") {
      const k = await getProviderKey(supabase, provider);
      return reply({ state: k ? await checkProvider(provider, k) : "not_set" });
    }

    if (action === "save") {
      const clean = typeof key === "string" ? key.trim() : "";
      if (clean.length < 20 || clean.length > 300 || /\s/.test(clean)) return reply({ error: "invalid_key" }, 400);
      // Only a key the provider accepts is stored, so a typo cannot break chat or voice.
      const state = await checkProvider(provider, clean);
      if (state === "unavailable") return reply({ error: "provider_unreachable" }, 502);
      if (!SAVEABLE.includes(state)) return reply({ error: "rejected_by_provider" }, 400);
      const { error } = await supabase.rpc("set_provider_key", { p_provider: provider, p_key: clean });
      if (error) throw error;
      return reply({ state, last4: clean.slice(-4) });
    }

    return reply({ error: "unknown_action" }, 400);
  } catch (err) {
    console.error("admin-keys error:", err instanceof Error ? err.message : "unknown");
    return reply({ error: "internal" }, 500);
  }
});
