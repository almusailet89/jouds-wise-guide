// Release scope: FINANCE is parked for a post-release update.
//
// Wallet, income/expenses, ledger, savings goals, portfolio, Zakat and budget code is
// all still here, but every server entry point to it refuses to run unless the
// FINANCE_ENABLED secret is "true".
//
// To bring finance back: `supabase secrets set FINANCE_ENABLED=true`, redeploy the
// functions listed in docs/FINANCE_PARKED.md, and flip FINANCE_ENABLED in
// src/lib/featureScope.ts on the app side.

export const FINANCE_ENABLED = Deno.env.get("FINANCE_ENABLED") === "true";

/** Assistant tools (voice + agent webhook) that read or write finance data. */
export const FINANCE_TOOL_NAMES = new Set([
  "get_financial_summary",
  "add_financial_entry",
  "update_financial_entry",
  "delete_financial_entry",
  "get_goals",
]);

/** 403 for the finance-only edge functions while finance is parked. */
export function financeDisabledResponse(corsHeaders: Record<string, string>): Response {
  return new Response(
    JSON.stringify({ error: "finance_disabled", message: "This feature isn't available in the current version." }),
    { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
}
