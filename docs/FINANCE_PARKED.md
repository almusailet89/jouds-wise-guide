# Finance is parked (post-release feature)

Finance — wallet, income and expenses, ledger, savings goals, portfolio, Zakat, budget,
SAR/USD — is **switched off for the release but kept in the code**, so it can be turned
back on later without rebuilding anything.

## Bring it back

1. **App:** set `FINANCE_ENABLED = true` in `src/lib/featureScope.ts`.
2. **Database flag:** in Admin → Features, switch **Financial** back on
   (`app_feature_flags.key = 'financial'`). While finance is parked this flag is `false`.
3. **Server:** `supabase secrets set FINANCE_ENABLED=true`, then redeploy the functions below.
4. **Live chat:** `ai-chat` has its own pilot-scope block (PR #8, `PILOT_BLOCKED`).
   Remove the finance entries from it when you re-enable.

Steps 1–3 are independent: the app can ship with finance back on while a function is still
refusing, and the other way round. Do them together.

## What is switched off

| Where | What changes while parked |
|---|---|
| Dashboard | No **Finance** tab or nav item, no SAR/USD chip (and no rate request); a stale `financial` tab id falls back to Home |
| Home | No wallet card (it lives in `components/Home/WalletCard.tsx`, never rendered, so its data hook never runs); no "budget" shortcut; no finance tips |
| Morning brief | Finance highlight chips are dropped |
| Recommendations | No **Finance** tab; finance items are filtered out |
| Chat | No finance quick-reply or suggestion chips (zakat, portfolio, expenses) |
| Planning | No finance task category suggestions; no **Finance** calendar category |
| Onboarding | No income field, no risk-profile step; money goals (save / invest / debt) hidden; income and risk profile are not written to the profile |
| Profile | No preferred-currency picker |
| Notifications | No financial-alert or portfolio-update toggles |
| Export | No financial export; the "everything" export omits finance |
| Memory | No **Financial** category chip |
| Landing page | "Money Organizer" card replaced by "Daily Brief"; money wording and the SAR/USD and Tadawul chips removed |
| `useFinancialData` | Does not fetch or subscribe |
| Voice (Majlis) and agent webhook | Finance tools are not offered to the model and refuse if called |
| Edge functions | `manage-finance`, `manage-portfolio`, `get-financial-insights`, `get-financial-news`, `zakat-calc`, `refresh-prices` return `403 finance_disabled` |
| `daily-brief`, `generate-recommendations` | Do not read finance data and are told not to mention it |

Server functions to redeploy when you change the secret:
`manage-finance`, `manage-portfolio`, `get-financial-insights`, `get-financial-news`,
`zakat-calc`, `refresh-prices`, `daily-brief`, `generate-recommendations`,
`gemini-live-token`, `gemini-live-tools`, `jood-agent-tools`.

## What is deliberately kept

- All finance **code** (`components/Dashboard/*`, `hooks/useFinancialDashboard.tsx`, `lib/financeCategories.ts`, the finance edge functions) and every **translation string**.
- All finance **data and tables** in the database. Nothing is deleted.
- **Account export** (`export-account-data`) still includes any finance data a user already has, and **delete-account** still removes it: both are about the user's own data.
- **Privacy policy / Terms** wording, and the Admin screens (subscription revenue is a business metric, not the user's finances).

## Known gaps

- The ElevenLabs voice agent's prompt and tool list are configured in ElevenLabs, not here. The webhook refuses finance tools, but the agent may still try to call them until its tool list is edited there.
- A Supabase function only changes when it is deployed.

## Live server state (checked 23 Dec 2026): do not bulk-deploy

The live functions are **ahead of this repo**. On 22 Dec 2026 a pilot change replaced several with "feature_off" stubs (HTTP 503) straight on Supabase.

- **Finance:** `manage-finance`, `manage-portfolio`, `get-financial-insights`, `get-financial-news`, `zakat-calc`, `refresh-prices` and `finance-actions` are stubs. To bring finance back, deploy the repo versions as well as setting the secret.
- **Voice:** `gemini-live-token`, `gemini-live-tools` and `jood-agent-tools` are stubs. **Deploying the repo versions turns voice back on.**
- **`daily-brief`:** the live version has a rate limit, a Riyadh-time fix and text-only wording that this repo lacks. Port those before deploying it.
- **`generate-recommendations`:** live matches this repo (version 8).
