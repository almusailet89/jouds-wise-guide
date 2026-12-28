// Reads a person's plan from Stripe, where subscriptions are sold.
// No remote imports, so the rules below can be unit tested.

export const SIGNATURE_PRODUCT_ID = "prod_UgyKkOjWK4BZpB";
export const SIGNATURE_PRICE_ID = "price_1ThaODDlAGsKyGn8vSc0vlhI";
export const ESSENTIAL_PRICE_ID = "price_1ThaOCDlAGsKyGn8Yhngai7G";

export type Tier = "essential" | "signature";

interface StripeItem {
  current_period_end?: number;
  price: { id: string; product: string; recurring?: { interval?: string } | null };
}
export interface StripeSubscription {
  id: string;
  status: string;
  trial_end?: number | null;
  current_period_end?: number;
  items: { data: StripeItem[] };
}
export interface Plan {
  tier: Tier;
  status: "active" | "trialing" | "past_due";
  interval: "monthly" | "annual";
  periodEnd: string | null;
  trialEnd: string | null;
}

const STATUS_ORDER = ["active", "trialing", "past_due"];
const iso = (seconds?: number | null) => (seconds ? new Date(seconds * 1000).toISOString() : null);

const isSignature = (sub: StripeSubscription) =>
  sub.items.data.some((i) => i.price.product === SIGNATURE_PRODUCT_ID || i.price.id === SIGNATURE_PRICE_ID);

/** The plan to honour: a paid-up one first, then the higher tier. */
export function pickPlan(subs: StripeSubscription[]): Plan | null {
  const [best] = subs
    .filter((s) => STATUS_ORDER.includes(s.status) && s.items.data.length > 0)
    .sort((a, b) =>
      STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
      Number(isSignature(b)) - Number(isSignature(a)));
  if (!best) return null;
  const item = best.items.data[0];
  return {
    tier: isSignature(best) ? "signature" : "essential",
    status: best.status as Plan["status"],
    interval: item.price.recurring?.interval === "year" ? "annual" : "monthly",
    // Newer Stripe versions keep the period on the item, not the subscription.
    periodEnd: iso(item.current_period_end ?? best.current_period_end),
    trialEnd: iso(best.trial_end),
  };
}

export async function fetchPlan(stripeKey: string, email: string): Promise<Plan | null> {
  const query = new URLSearchParams({ email, limit: "10", "expand[]": "data.subscriptions" });
  const res = await fetch(`https://api.stripe.com/v1/customers?${query}`, {
    headers: { Authorization: `Bearer ${stripeKey}`, "Stripe-Version": "2025-08-27.basil" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Stripe ${res.status}`);
  const { data } = await res.json() as { data: { subscriptions?: { data: StripeSubscription[] } }[] };
  return pickPlan(data.flatMap((c) => c.subscriptions?.data ?? []));
}

// deno-lint-ignore no-explicit-any
export async function savePlan(supabase: any, userId: string, plan: Plan | null): Promise<void> {
  const { error } = await supabase.from("stripe_plan_cache").upsert({
    user_id: userId,
    tier: plan?.tier ?? null,
    period_end: plan?.periodEnd ?? null,
    checked_at: new Date().toISOString(),
  });
  if (error) console.error("plan cache write failed:", error.message);
}
