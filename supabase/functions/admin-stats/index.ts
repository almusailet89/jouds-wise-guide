import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { corsHeadersFor } from "../_shared/cors.ts";
import { getProviderKey } from "../_shared/provider-keys.ts";
import { checkElevenLabs, checkProvider, checkStripe, type CheckState } from "../_shared/provider-check.ts";
import { fetchRevenue } from "../_shared/stripe-revenue.ts";
import { fetchStripeSetup } from "../_shared/stripe-setup.ts";
import { ESSENTIAL_PRICE_ID } from "../_shared/stripe-plan.ts";

// ═══════════════════════════════════════════════════════════════════════════════
// admin-stats — aggregate metrics for the founder dashboard
//
// Browser RLS correctly blocks cross-user reads, so the admin page calls this
// instead. Service role runs the aggregates, but ONLY after verifying the
// caller's JWT belongs to a user with the 'admin' role in user_roles.
//
// Body { action }: "stats" (default), "health", "users", "usage_report", "payments",
// or "set_role" with { user_id, role }.
// ═══════════════════════════════════════════════════════════════════════════════

const ROLES = ["user", "moderator", "admin"];

// deno-lint-ignore no-explicit-any
async function health(supabase: any) {
  const provider = async (p: "openai" | "gemini"): Promise<CheckState> => {
    const key = await getProviderKey(supabase, p);
    return key ? await checkProvider(p, key) : "not_set";
  };
  const [database, openai, gemini, elevenlabs, stripe] = await Promise.all([
    supabase.from("profiles").select("user_id", { head: true, count: "exact" })
      .then((r: { error: unknown }) => (r.error ? "unavailable" : "ok")),
    provider("openai"),
    provider("gemini"),
    checkElevenLabs(Deno.env.get("ELEVENLABS_API_KEY")),
    checkStripe(Deno.env.get("STRIPE_SECRET_KEY")),
  ]);
  return { database, openai, gemini, elevenlabs, stripe };
}

// deno-lint-ignore no-explicit-any
async function listUsers(supabase: any) {
  const accounts = [];
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    accounts.push(...data.users);
    if (data.users.length < 1000) break;
  }
  const [profiles, roles] = await Promise.all([
    supabase.from("profiles").select("user_id, display_name").limit(10000),
    supabase.from("user_roles").select("user_id, role").limit(10000),
  ]);
  if (profiles.error) throw profiles.error;
  if (roles.error) throw roles.error;
  // deno-lint-ignore no-explicit-any
  const byUser = (rows: any[]) => new Map(rows.map((r) => [r.user_id, r]));
  const profileOf = byUser(profiles.data), roleOf = byUser(roles.data);
  return accounts.map((u) => ({
    id: u.id,
    email: u.email ?? null,
    created_at: u.created_at,
    display_name: profileOf.get(u.id)?.display_name ?? null,
    role: roleOf.get(u.id)?.role ?? "user",
  }));
}

/** What the app itself recorded, plus the ElevenLabs allowance. Costs are not known here. */
// deno-lint-ignore no-explicit-any
async function usage(supabase: any) {
  const d30 = new Date(Date.now() - 30 * 86400000).toISOString();
  const messages = (role: string) =>
    supabase.from("chat_messages").select("id", { count: "exact", head: true }).eq("role", role).gte("created_at", d30);
  const [sent, replies, voice, elevenlabs] = await Promise.all([
    messages("user"),
    messages("assistant"),
    supabase.from("voice_usage").select("sessions, engine_seconds")
      .eq("period_month", new Date().toISOString().slice(0, 7) + "-01").limit(10000),
    elevenLabsCharacters(Deno.env.get("ELEVENLABS_API_KEY")),
  ]);
  const failed = sent.error ?? replies.error ?? voice.error;
  if (failed) throw failed;
  const seconds = (engine: string) =>
    // deno-lint-ignore no-explicit-any
    voice.data.reduce((n: number, r: any) => n + Number(r.engine_seconds?.[engine] ?? 0), 0);
  return {
    chat: { sent_30d: sent.count ?? 0, replies_30d: replies.count ?? 0 },
    voice: {
      // deno-lint-ignore no-explicit-any
      sessions_month: voice.data.reduce((n: number, r: any) => n + r.sessions, 0),
      gemini_seconds_month: seconds("gemini"),
      elevenlabs_seconds_month: seconds("elevenlabs"),
    },
    elevenlabs,
  };
}

/** null when the key is missing or may not read its own allowance. */
async function elevenLabsCharacters(key?: string): Promise<{ used: number; limit: number } | null> {
  if (!key) return null;
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
      headers: { "xi-api-key": key }, signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const { character_count: used, character_limit: limit } = await res.json();
    return typeof used === "number" && typeof limit === "number" ? { used, limit } : null;
  } catch {
    return null;
  }
}

serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Authorization required" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } }
    );

    // ── Verify caller is an admin ───────────────────────────────────────────
    const token = authHeader.replace("Bearer ", "");
    const { data: userData } = await supabase.auth.getUser(token);
    if (!userData?.user) {
      return new Response(JSON.stringify({ error: "Invalid token" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const { data: roleRow } = await supabase.from("user_roles")
      .select("role").eq("user_id", userData.user.id).eq("role", "admin").maybeSingle();
    if (!roleRow) {
      return new Response(JSON.stringify({ error: "Admin role required" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body),
      { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const body = await req.json().catch(() => ({}));

    if (body.action === "health") return reply({ health: await health(supabase) });
    if (body.action === "users") return reply({ users: await listUsers(supabase) });
    if (body.action === "usage_report") return reply({ usage_report: await usage(supabase) });
    if (body.action === "payments") {
      const key = Deno.env.get("STRIPE_SECRET_KEY");
      return reply({ payments: key ? await fetchStripeSetup(key, ESSENTIAL_PRICE_ID) : null });
    }
    if (body.action === "set_role") {
      if (typeof body.user_id !== "string" || !ROLES.includes(body.role)) return reply({ error: "invalid_request" }, 400);
      // Stops an admin locking themselves out; another admin can still do it.
      if (body.user_id === userData.user.id) return reply({ error: "own_role" }, 409);
      const { data: saved, error } = await supabase.from("user_roles")
        .upsert({ user_id: body.user_id, role: body.role }, { onConflict: "user_id" })
        .select("role").single();
      if (error) throw error;
      console.log(`role change: ${userData.user.id} set ${body.user_id} to ${saved.role}`);
      return reply({ role: saved.role });
    }

    // ── Aggregates ──────────────────────────────────────────────────────────
    const now = Date.now();
    const d7 = new Date(now - 7 * 86400000).toISOString();
    const d30 = new Date(now - 30 * 86400000).toISOString();

    const cnt = (q: any) => q.then((r: any) => r.count ?? 0);

    const [
      totalUsers, newUsers7d, messages30d, messages7d,
      tasksOpen, events30d, moods30d, voiceRows, conversations, revenue,
    ] = await Promise.all([
      cnt(supabase.from("profiles").select("*", { count: "exact", head: true })),
      cnt(supabase.from("profiles").select("*", { count: "exact", head: true }).gte("created_at", d7)),
      cnt(supabase.from("chat_messages").select("*", { count: "exact", head: true }).gte("created_at", d30)),
      cnt(supabase.from("chat_messages").select("*", { count: "exact", head: true }).gte("created_at", d7)),
      cnt(supabase.from("tasks").select("*", { count: "exact", head: true }).eq("status", "pending")),
      cnt(supabase.from("events").select("*", { count: "exact", head: true }).gte("created_at", d30)),
      cnt(supabase.from("mood_logs").select("*", { count: "exact", head: true }).gte("created_at", d30)),
      supabase.from("voice_usage").select("sessions").eq("period_month", new Date().toISOString().slice(0, 7) + "-01").limit(10000),
      supabase.rpc("count_conversations"),
      // null tells the page Stripe could not be read, which is not the same as zero.
      fetchRevenue(Deno.env.get("STRIPE_SECRET_KEY") ?? "").catch((err) => {
        console.error("revenue lookup failed:", err instanceof Error ? err.message : err);
        return null;
      }),
    ]);

    // Distinct active users last 7d (from chat activity)
    const { data: activeRows } = await supabase.from("chat_messages")
      .select("user_id").gte("created_at", d7).limit(5000);
    const activeUsers7d = new Set((activeRows ?? []).map((r: any) => r.user_id)).size;

    return new Response(JSON.stringify({
      users:  { total: totalUsers, new_7d: newUsers7d, active_7d: activeUsers7d },
      usage:  { conversations: conversations.error ? null : conversations.data, messages_30d: messages30d, messages_7d: messages7d,
                voice_sessions_month: (voiceRows.data ?? []).reduce((n: number, r: any) => n + r.sessions, 0),
                events_30d: events30d,
                moods_30d: moods30d, open_tasks: tasksOpen },
      revenue,
      generated_at: new Date().toISOString(),
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (err) {
    console.error("admin-stats error:", err);
    return new Response(JSON.stringify({ error: "internal" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
