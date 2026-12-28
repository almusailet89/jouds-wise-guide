// Live subscription count and monthly recurring revenue, read from Stripe.
// No remote imports, so the arithmetic can be unit tested.

interface Recurring { interval: string; interval_count?: number }
interface Coupon { percent_off?: number | null; amount_off?: number | null; duration?: string }
interface Discount { coupon?: Coupon; source?: { coupon?: Coupon } }
export interface RevenueSubscription {
  id: string;
  status: string;
  currency: string;
  items: { data: { quantity?: number; price: { unit_amount: number | null; recurring?: Recurring | null } }[] };
  discounts?: (Discount | string)[];
}
export interface Revenue {
  active: number;
  trialing: number;
  past_due: number;
  mrr_sar: number;
  /** Paying subscriptions left out of the SAR total because they bill in another currency. */
  other_currency: number;
}

const MONTHS: Record<string, number> = { day: 12 / 365, week: 12 / 52, month: 1, year: 12 };

function monthlyAmount(sub: RevenueSubscription): number {
  const gross = sub.items.data.reduce((sum, { quantity = 1, price }) => {
    const { interval, interval_count = 1 } = price.recurring ?? { interval: "month" };
    return sum + (price.unit_amount ?? 0) * quantity / ((MONTHS[interval] ?? 1) * interval_count);
  }, 0);
  const first = sub.items.data[0]?.price.recurring;
  const months = (MONTHS[first?.interval ?? "month"] ?? 1) * (first?.interval_count ?? 1);
  const net = (sub.discounts ?? []).reduce<number>((amount, d) => {
    const coupon = typeof d === "string" ? undefined : d.coupon ?? d.source?.coupon;
    // A one-time coupon lowers a single invoice, not the recurring amount.
    if (!coupon || coupon.duration === "once") return amount;
    return amount * (1 - (coupon.percent_off ?? 0) / 100) - (coupon.amount_off ?? 0) / months;
  }, gross);
  return Math.max(0, net) / 100;
}

/** Trials pay nothing yet, so they are counted but add no revenue. */
export function summarize(subs: RevenueSubscription[]): Revenue {
  const count = (status: string) => subs.filter((s) => s.status === status).length;
  const paying = subs.filter((s) => s.status === "active" || s.status === "past_due");
  const inSar = paying.filter((s) => s.currency === "sar");
  return {
    active: paying.length,
    trialing: count("trialing"),
    past_due: count("past_due"),
    mrr_sar: Math.round(inSar.reduce((sum, s) => sum + monthlyAmount(s), 0) * 100) / 100,
    other_currency: paying.length - inSar.length,
  };
}

export async function fetchRevenue(stripeKey: string): Promise<Revenue & { test_mode: boolean }> {
  const subs: RevenueSubscription[] = [];
  let after: string | undefined;
  do {
    // Without a status filter Stripe returns every subscription that has not been cancelled.
    const query = new URLSearchParams({ limit: "100", "expand[]": "data.discounts" });
    if (after) query.set("starting_after", after);
    const res = await fetch(`https://api.stripe.com/v1/subscriptions?${query}`, {
      headers: { Authorization: `Bearer ${stripeKey}`, "Stripe-Version": "2025-08-27.basil" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Stripe ${res.status}`);
    const page = await res.json() as { data: RevenueSubscription[]; has_more: boolean };
    subs.push(...page.data);
    after = page.has_more ? page.data.at(-1)?.id : undefined;
  } while (after);
  return { ...summarize(subs), test_mode: !stripeKey.includes("_live_") };
}
