interface Revenue {
  active: number; trialing: number; past_due: number;
  mrr_sar: number; other_currency: number; test_mode: boolean;
}

/** Small print under the subscription and MRR cards. undefined = loading, null = Stripe unreachable. */
export function revenueNotes(revenue: Revenue | null | undefined): { subscriptions?: string; mrr?: string } {
  if (revenue === undefined) return {};
  if (revenue === null) return { subscriptions: 'Could not reach Stripe', mrr: 'Could not reach Stripe' };
  const { trialing, past_due, other_currency, test_mode } = revenue;
  const join = (...parts: (string | false)[]) => parts.filter(Boolean).join(' · ') || undefined;
  return {
    subscriptions: join(trialing > 0 && `${trialing} on trial`, past_due > 0 && `${past_due} payment overdue`, test_mode && 'Stripe test mode'),
    mrr: join(other_currency > 0 && `${other_currency} in another currency not included`, test_mode && 'Stripe test mode'),
  };
}
