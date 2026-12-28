/** What the server found when it asked a provider to really serve us. */
export type CheckState =
  | 'ok' | 'no_credits' | 'invalid_key' | 'no_access' | 'busy' | 'not_set' | 'unavailable';

export type Tone = 'good' | 'warn' | 'bad';

const HEALTH: Record<CheckState, { text: string; tone: Tone }> = {
  ok:          { text: 'Working',         tone: 'good' },
  no_credits:  { text: 'No credits',      tone: 'bad' },
  invalid_key: { text: 'Key rejected',    tone: 'bad' },
  no_access:   { text: 'No access',       tone: 'bad' },
  busy:        { text: 'Busy, try later', tone: 'warn' },
  not_set:     { text: 'Not set up',      tone: 'warn' },
  unavailable: { text: 'Not responding',  tone: 'bad' },
};

export const healthLabel = (state: CheckState) => HEALTH[state] ?? HEALTH.unavailable;

/** The message shown after saving or testing a key. */
export function keyResult(state: CheckState, saved: boolean): { tone: 'success' | 'warning' | 'error'; text: string } {
  const lead = saved ? 'Key saved, but' : 'The key is valid, but';
  switch (state) {
    case 'ok': return { tone: 'success', text: saved ? 'Key saved and working' : 'Key works' };
    case 'no_credits': return { tone: 'warning', text: `${lead} the account has no credits. Add credits with the provider.` };
    case 'busy': return { tone: 'warning', text: `${lead} the provider is limiting requests right now. Try again in a minute.` };
    case 'no_access': return { tone: 'error', text: 'This key is not allowed to use the model Jood needs' };
    case 'invalid_key': return { tone: 'error', text: 'The provider rejected this key' };
    case 'not_set': return { tone: 'error', text: 'No key is set' };
    default: return { tone: 'error', text: 'The provider did not answer. Please try again.' };
  }
}
