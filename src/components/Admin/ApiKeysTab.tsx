import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { keyResult, type CheckState } from '@/lib/providerStatus';

type Provider = 'openai' | 'gemini';
type Status = Record<Provider, { last4: string } | null>;

const PROVIDERS: { id: Provider; title: string; hint: string }[] = [
  { id: 'openai', title: 'Chat (OpenAI)', hint: 'Used by Jood chat.' },
  { id: 'gemini', title: 'Voice (Google Gemini)', hint: 'Used by the Majlis voice call.' },
];

const call = async <T,>(body: Record<string, string>): Promise<T> => {
  const { data, error } = await supabase.functions.invoke('admin-keys', { body });
  if (error) {
    const res = (error as { context?: Response }).context;
    const code = await res?.json?.().then(j => j.error).catch(() => undefined);
    throw new Error(code ?? 'unreachable');
  }
  return data as T;
};

export const ApiKeysTab = () => {
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);
  const [drafts, setDrafts] = useState<Record<Provider, string>>({ openai: '', gemini: '' });
  const [busy, setBusy] = useState<Provider | null>(null);

  const refresh = useCallback(async () => {
    try { setStatus((await call<{ status: Status }>({ action: 'status' })).status); setFailed(false); }
    catch { setFailed(true); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const run = async (provider: Provider, action: 'save' | 'test') => {
    setBusy(provider);
    try {
      const { state } = await call<{ state: CheckState }>(action === 'save'
        ? { action, provider, key: drafts[provider] }
        : { action, provider });
      const { tone, text } = keyResult(state, action === 'save');
      toast[tone](text);
      if (action === 'save') { setDrafts(d => ({ ...d, [provider]: '' })); await refresh(); }
    } catch (err) {
      const code = (err as Error).message;
      toast.error(code === 'rejected_by_provider' ? 'The provider rejected this key. Nothing was saved.'
        : code === 'provider_unreachable' ? 'The provider did not answer, so nothing was saved. Please try again.'
        : code === 'invalid_key' ? 'That does not look like an API key'
        : 'Something went wrong. Please try again.');
    } finally { setBusy(null); }
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <p className="text-white/50 text-sm">
        Keys are checked with the provider, stored encrypted on the server, and never shown again.
      </p>
      {failed && <p className="text-amber-400 text-sm">The key service could not be reached.</p>}
      {PROVIDERS.map(({ id, title, hint }) => (
        <div key={id} className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-white font-semibold text-sm">{title}</h3>
              <p className="text-white/40 text-xs">{hint}</p>
            </div>
            <span className="text-xs text-white/60">
              {status === null ? (failed ? 'Unknown' : 'Checking…') : status[id] ? `Set, ends in ${status[id]!.last4}` : 'Not set'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input className="w-full sm:w-auto sm:flex-1"
              type="password" autoComplete="off" aria-label={`${title} API key`} placeholder="Paste a new key"
              value={drafts[id]} onChange={e => setDrafts(d => ({ ...d, [id]: e.target.value }))}
            />
            <Button className="flex-1 sm:flex-none" disabled={!drafts[id].trim() || busy !== null} onClick={() => run(id, 'save')}>Save</Button>
            <Button className="flex-1 sm:flex-none" variant="outline" disabled={!status?.[id] || busy !== null} onClick={() => run(id, 'test')}>Test</Button>
          </div>
        </div>
      ))}
    </div>
  );
};
