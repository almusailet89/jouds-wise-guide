// Generic per-user, per-endpoint, per-hour rate limiter backed by endpoint_rate_limits.
// Mirrors the pattern already proven in ai-chat/index.ts (usage_counters + ai_requests),
// but kept in its own table so existing ai-chat behavior is untouched.
//
// Non-fatal by design: if the counter read/write itself fails, the request proceeds —
// a broken counter should never be the reason a legitimate user gets blocked.

import { fetchPlan, savePlan } from "./stripe-plan.ts";

// deno-lint-ignore no-explicit-any
type SupabaseClient = any;

export interface RateLimitResult {
  limited: boolean;
  used: number;
  limit: number;
  resetsAt: string;
}

export interface PlanTier {
  isAdmin: boolean;
  isSignature: boolean;
}

const PLAN_CACHE_MS = 15 * 60_000;

/** Signature or not, from Stripe. Uses the last answer for 15 minutes, or for longer if Stripe is down. */
async function hasSignature(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data: cached } = await supabase
    .from("stripe_plan_cache").select("tier, checked_at").eq("user_id", userId).maybeSingle();
  if (cached && Date.now() - new Date(cached.checked_at).getTime() < PLAN_CACHE_MS) {
    return cached.tier === "signature";
  }
  try {
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");
    const { data, error } = await supabase.auth.admin.getUserById(userId);
    if (error) throw error;
    const plan = data.user?.email ? await fetchPlan(stripeKey, data.user.email) : null;
    await savePlan(supabase, userId, plan);
    return plan?.tier === "signature";
  } catch (err) {
    console.error("plan lookup failed:", err instanceof Error ? err.message : err);
    return cached?.tier === "signature";
  }
}

// admin/moderator role → unlimited; Signature plan → higher limit; else → base limit.
// Needs a service-role client.
export async function getPlanTier(supabase: SupabaseClient, userId: string): Promise<PlanTier> {
  const { data: roleRow } = await supabase
    .from("user_roles").select("role").eq("user_id", userId).maybeSingle();
  const isAdmin = roleRow?.role === "admin" || roleRow?.role === "moderator";
  return { isAdmin, isSignature: !isAdmin && await hasSignature(supabase, userId) };
}

export async function checkAndIncrementRateLimit(
  supabase: SupabaseClient,
  userId: string,
  endpoint: string,
  limit: number,
): Promise<RateLimitResult> {
  const windowHour = new Date();
  windowHour.setMinutes(0, 0, 0);
  const windowKey = windowHour.toISOString();
  const resetsAt = new Date(windowHour.getTime() + 3600_000).toISOString();

  try {
    const { data: row } = await supabase
      .from("endpoint_rate_limits")
      .select("request_count")
      .eq("user_id", userId)
      .eq("window_hour", windowKey)
      .eq("endpoint", endpoint)
      .maybeSingle();

    const used = row?.request_count ?? 0;
    if (used >= limit) {
      return { limited: true, used, limit, resetsAt };
    }

    await supabase.from("endpoint_rate_limits").upsert(
      { user_id: userId, window_hour: windowKey, endpoint, request_count: used + 1 },
      { onConflict: "user_id,window_hour,endpoint" },
    );

    return { limited: false, used: used + 1, limit, resetsAt };
  } catch {
    // Counter unavailable — fail open, never block a legitimate request over our own bug.
    return { limited: false, used: 0, limit, resetsAt };
  }
}
