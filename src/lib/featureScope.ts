/**
 * Release scope switches.
 *
 * FINANCE — wallet, income/expenses, ledger, savings goals, portfolio, Zakat, budget,
 * SAR/USD rate — is parked for a post-release update. The code is all still in the repo
 * but unreachable: no tab, no card, no shortcut, no chat chip, no export, no notification.
 *
 * To bring finance back, set FINANCE_ENABLED to true (and switch the "Financial" flag
 * back on in Admin → Features). The server-side switch and the full list of gated places
 * are in docs/FINANCE_PARKED.md.
 */
export const FINANCE_ENABLED = false;

/** Tab id used by the dashboard for the finance screen. */
export const FINANCE_TAB = 'financial';

/** True for recommendation / highlight kinds that belong to finance. */
export const isFinanceKind = (kind?: string | null): boolean =>
  !FINANCE_ENABLED && (kind === 'finance' || kind === 'financial');
