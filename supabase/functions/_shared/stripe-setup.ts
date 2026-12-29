// What Stripe is really set up to do, for the Payments section of the admin page.
// No remote imports, so the parsing can be unit tested.

interface MethodConfig {
  is_default?: boolean;
  active?: boolean;
  [method: string]: unknown;
}
export interface StripeSetup {
  test_mode: boolean;
  /** null = this key may not read it, which is not the same as "none". */
  methods: { key: string; enabled: boolean }[] | null;
  portal: boolean | null;
  currency: string | null;
}

/** Every payment method in the default configuration, switched on ones first. */
export function readMethods(configs: MethodConfig[]): { key: string; enabled: boolean }[] {
  const config = configs.find((c) => c.is_default && c.active !== false) ?? configs[0] ?? {};
  return Object.entries(config)
    .filter(([, v]) => typeof v === "object" && v !== null && "display_preference" in v)
    .map(([key, v]) => ({
      key,
      enabled: (v as { display_preference?: { value?: string } }).display_preference?.value === "on",
    }))
    .sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.key.localeCompare(b.key));
}

export async function fetchStripeSetup(stripeKey: string, priceId: string): Promise<StripeSetup> {
  // deno-lint-ignore no-explicit-any
  const get = async (path: string): Promise<any | null> => {
    try {
      const res = await fetch(`https://api.stripe.com/v1/${path}`, {
        headers: { Authorization: `Bearer ${stripeKey}`, "Stripe-Version": "2025-08-27.basil" },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) console.error(`stripe setup: ${path} returned ${res.status}`);
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };
  const [configs, portals, price] = await Promise.all([
    get("payment_method_configurations?limit=100"),
    get("billing_portal/configurations?active=true&limit=1"),
    get(`prices/${priceId}`),
  ]);
  return {
    test_mode: !stripeKey.includes("_live_"),
    methods: configs ? readMethods(configs.data) : null,
    portal: portals ? portals.data.length > 0 : null,
    currency: price?.currency?.toUpperCase() ?? null,
  };
}
