import React, { useEffect, useState, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card, CardContent } from '@/components/ui/card';

const MoodTracker = lazy(() => import('@/components/Mood/MoodTracker'));
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Sparkles, TrendingUp, Heart, Target, Moon, X, Check,
  ChevronRight, Brain, Loader2, RefreshCcw, SmilePlus,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/hooks/useLanguage';
import { useProfile } from '@/hooks/useProfile';
import { recommendationLanguage } from '@/lib/recommendationLanguage';
import { cn } from '@/lib/utils';
import { JoodOrb } from '@/components/Voice/JoodOrb';
import { Stagger, staggerItem, TONE, type Tone } from '@/components/ui/glass';
import { FINANCE_ENABLED, isFinanceKind } from '@/lib/featureScope';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Recommendation {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string | null;
  cta_label: string | null;
  cta_target: string | null;
  confidence: number | null;
  priority: number;
  dismissed_at: string | null;
  acted_at: string | null;
  created_at: string;
  signals: unknown;
}

// ─── Kind config ──────────────────────────────────────────────────────────────
const KINDS = [
  { value: 'all',       label: 'الكل',      icon: Sparkles,   tone: 'brand' as Tone },
  { value: 'finance',   label: 'مالية',     icon: TrendingUp, tone: 'positive' as Tone },
  { value: 'health',    label: 'صحة',       icon: Heart,      tone: 'negative' as Tone },
  { value: 'planning',  label: 'تخطيط',     icon: Target,     tone: 'brand' as Tone },
  { value: 'spiritual', label: 'روحية',     icon: Moon,       tone: 'positive' as Tone },
  { value: 'mood',      label: 'المزاج',    icon: SmilePlus,  tone: 'warning' as Tone },
] as const;

const VISIBLE_KINDS = KINDS.filter(k => FINANCE_ENABLED || k.value !== 'finance');

const kindConfig = (v: string) => KINDS.find(k => k.value === v) ?? KINDS[0];

// ─── Props ────────────────────────────────────────────────────────────────────
interface AIRecommendationsProps {
  onNavigate?: (tab: string) => void;
}

// ═══════════════════════════════════════════════════════════════════════════════
export const AIRecommendations: React.FC<AIRecommendationsProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t, tg, lang, dir } = useLanguage();
  const { loading: profileLoading } = useProfile();
  const attemptedLang = useRef<string | null>(null);

  const [items, setItems] = useState<Recommendation[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [showDismissed, setShowDismissed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  // ── Load ─────────────────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await (supabase as any)
      .from('ai_recommendations')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .order('priority', { ascending: false })
      .limit(100);
    // Finance is parked: never show finance suggestions (src/lib/featureScope.ts)
    if (!error && data) setItems((data as Recommendation[]).filter(r => !isFinanceKind(r.kind)));
    setLoading(false);
  }, [user]);

  useEffect(() => { load(); }, [load]);

  // ── Filtered list ────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const active = items.filter(item => !item.dismissed_at && recommendationLanguage(item) === lang);
    const newest = active[0]?.created_at ? new Date(active[0].created_at).getTime() : 0;
    const batchStart = newest - 10 * 60 * 1000;
    const currentBatch = active
      .filter(item => new Date(item.created_at).getTime() >= batchStart)
      .sort((a, b) => b.priority - a.priority)
      .slice(0, 9);
    const visible = showDismissed
      ? [...currentBatch, ...items.filter(item => item.dismissed_at)]
      : currentBatch;

    return visible.filter(r => {
      if (!showDismissed && r.dismissed_at) return false;
      if (filter !== 'all' && r.kind !== filter) return false;
      return true;
    });
  }, [items, filter, showDismissed, lang]);

  // ── Counts per kind ──────────────────────────────────────────────────────────
  const counts = useMemo(() => {
    const activeItems = items.filter(item => !item.dismissed_at && recommendationLanguage(item) === lang);
    const newest = activeItems[0]?.created_at ? new Date(activeItems[0].created_at).getTime() : 0;
    const active = activeItems
      .filter(item => new Date(item.created_at).getTime() >= newest - 10 * 60 * 1000)
      .slice(0, 9);
    return {
      all: active.length,
      finance: active.filter(i => i.kind === 'finance').length,
      health: active.filter(i => i.kind === 'health').length,
      planning: active.filter(i => i.kind === 'planning').length,
      spiritual: active.filter(i => i.kind === 'spiritual').length,
      mood: active.filter(i => i.kind === 'mood').length,
    };
  }, [items, lang]);

  // ── Dismiss / Act ────────────────────────────────────────────────────────────
  const dismiss = async (id: string) => {
    setItems(prev => prev.map(r => r.id === id ? { ...r, dismissed_at: new Date().toISOString() } : r));
    await (supabase as any).from('ai_recommendations')
      .update({ dismissed_at: new Date().toISOString() }).eq('id', id);
  };

  const act = async (rec: Recommendation) => {
    await (supabase as any).from('ai_recommendations')
      .update({ acted_at: new Date().toISOString() }).eq('id', rec.id);
    setItems(prev => prev.map(r => r.id === rec.id ? { ...r, acted_at: new Date().toISOString() } : r));
    if (rec.cta_target && onNavigate) onNavigate(rec.cta_target);
    toast({ title: t('rec.toast.acting'), description: rec.title });
  };

  const restore = async (id: string) => {
    setItems(prev => prev.map(r => r.id === id ? { ...r, dismissed_at: null } : r));
    await (supabase as any).from('ai_recommendations')
      .update({ dismissed_at: null }).eq('id', id);
  };

  // ── Generate via dedicated edge function ────────────────────────────────────
  const generate = async (silent = false) => {
    if (!user) return;
    setGenerating(true);
    try {
      const { error } = await supabase.functions.invoke('generate-recommendations', { body: { language: lang } });
      if (error) throw error;
      await load();
      if (!silent) toast({ title: t('rec.toast.generated'), description: tg('rec.toast.generated.desc') });
    } catch (err) {
      if (!silent) toast({ title: t('rec.toast.failed'), description: String(err), variant: 'destructive' });
    } finally {
      setGenerating(false);
    }
  };

  // ── Auto-refresh: on first load, when the newest batch is > 7 days old, or in another
  //    language than the app. One try per language, so a failure never loops. ──
  useEffect(() => {
    if (!user || loading || profileLoading || generating || attemptedLang.current === lang) return;
    const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
    const latest = items.find(item => !item.dismissed_at) ?? items[0];
    const newest = latest ? new Date(latest.created_at).getTime() : 0;
    if (Date.now() - newest > WEEK_MS || !latest || recommendationLanguage(latest) !== lang) {
      attemptedLang.current = lang;
      generate(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, profileLoading, generating, user, lang]);

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">
      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Brain className="w-5 h-5 text-teal-600 dark:text-teal-300" />
            <h2 className="text-xl font-bold font-arabic">{t('rec.title')}</h2>
          </div>
          <p className="text-xs text-muted-foreground font-arabic" style={{ direction: dir }}>
            {t('rec.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline" size="sm"
            onClick={() => setShowDismissed(v => !v)}
            className="font-arabic text-xs"
          >
            {t(showDismissed ? 'rec.hide.dismissed' : 'rec.show.dismissed')}
          </Button>
          <Button
            onClick={() => generate()} disabled={generating} size="sm"
            className="gap-1.5 font-arabic"
          >
            {generating
              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
              : <RefreshCcw className="w-3.5 h-3.5" />
            }
            {t('rec.generate')}
          </Button>
        </div>
      </div>

      {/* ── Filter tabs ─────────────────────────────────────────────────────── */}
      <Tabs value={filter} onValueChange={setFilter}>
        <TabsList className="p-1 gap-0.5 h-auto flex-wrap">
          {VISIBLE_KINDS.map(k => {
            const Icon = k.icon;
            const n = counts[k.value as keyof typeof counts] ?? 0;
            return (
              <TabsTrigger
                key={k.value}
                value={k.value}
                className="gap-1.5 px-3 py-1.5 rounded-lg text-xs font-arabic data-[state=active]:bg-teal-500/15 data-[state=active]:text-teal-700 dark:data-[state=active]:text-teal-200 data-[state=active]:shadow-[0_0_20px_-6px_rgb(45_212_191/0.6)]"
              >
                <Icon className="w-3.5 h-3.5" />
                {t('rec.cat.' + k.value)}
                {n > 0 && (
                  <Badge variant="secondary" className="h-4 px-1 text-[9px] ms-0.5">
                    {n}
                  </Badge>
                )}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      {/* ── List ────────────────────────────────────────────────────────────── */}
      {filter === 'mood' ? (
        <Suspense fallback={
          <div className="text-center py-12 text-muted-foreground text-xs font-arabic">
            <Loader2 className="w-6 h-6 mx-auto mb-2 animate-spin opacity-40" />
          </div>
        }>
          <MoodTracker />
        </Suspense>
      ) : loading || (generating && filtered.length === 0) ? (
        <div className="text-center py-12 text-muted-foreground text-xs font-arabic">
          <Loader2 className="w-6 h-6 mx-auto mb-2 animate-spin opacity-40" />
          {t('rec.loading')}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Sparkles className="w-10 h-10 mx-auto mb-3 text-muted-foreground/40" />
            <p className="text-sm font-arabic text-muted-foreground mb-3">{t('rec.empty')}</p>
            <Button onClick={() => generate()} size="sm" variant="outline" className="font-arabic">
              <RefreshCcw className="w-3.5 h-3.5 me-1" /> {t('rec.empty.btn')}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Stagger className="mx-auto w-full max-w-2xl space-y-5">
          <AnimatePresence>
            {filtered.map((r) => {
              const K = kindConfig(r.kind);
              const Icon = K.icon;
              const tone = TONE[K.tone];
              const dismissed = !!r.dismissed_at;
              const acted = !!r.acted_at;
              const conf = r.confidence != null ? Math.round(r.confidence * 100) : null;

              return (
                <motion.div
                  key={r.id}
                  layout
                  variants={staggerItem}
                  exit={{ opacity: 0, scale: 0.96 }}
                  className={cn('space-y-2', dismissed && 'opacity-50')}
                >
                  {/* Jood's message: avatar + bubble with a small tail on the avatar side */}
                  <div className="flex items-end gap-2.5">
                    <span className="mb-1 h-9 w-9 shrink-0 overflow-hidden rounded-full border border-foreground/10 bg-foreground/5 shadow-[0_0_18px_-4px_rgb(45_212_191/0.6)]">
                      <JoodOrb mode="idle" size={36} withRings={false} />
                    </span>
                    <motion.div
                      whileHover={{ y: -3 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                      className={cn(
                        'glass-card glass-card-hover relative max-w-[88%] rounded-es-md p-4',
                        acted && 'glow-emerald',
                      )}
                    >
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium font-arabic', tone.bg, tone.border, tone.text)}>
                            <Icon className="h-3 w-3" />
                            {t(('rec.cat.' + K.value) as string)}
                          </span>
                          {conf != null && (
                            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold tabular',
                              conf >= 85 ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : conf >= 65 ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                : 'bg-foreground/5 text-muted-foreground')}>
                              {conf}%
                            </span>
                          )}
                        </div>
                        {!dismissed && (
                          <button
                            onClick={() => dismiss(r.id)}
                            aria-label={t('home.tips.dismiss')}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <h3 style={{ direction: recommendationLanguage(r) === 'ar' ? 'rtl' : 'ltr' }} className="mb-1 text-sm font-bold font-arabic text-foreground">{r.title}</h3>
                      {r.body && <p style={{ direction: recommendationLanguage(r) === 'ar' ? 'rtl' : 'ltr' }} className="text-[13px] leading-relaxed text-foreground/75 font-arabic">{r.body}</p>}
                    </motion.div>
                  </div>

                  {/* Reply chips sit under the bubble, like suggested replies */}
                  {(r.cta_label || dismissed) && !acted && (
                    <div className="flex flex-wrap items-center gap-2 ps-12">
                      {r.cta_label && (
                        <Button onClick={() => act(r)} size="sm" className="h-8 gap-1 rounded-full px-4 text-xs font-arabic">
                          {r.cta_label}
                          <ChevronRight className="h-3 w-3 rtl:rotate-180" />
                        </Button>
                      )}
                      {dismissed && (
                        <Button variant="ghost" size="sm" onClick={() => restore(r.id)} className="h-8 rounded-full text-[11px] font-arabic text-teal-700 dark:text-teal-300">
                          {t('rec.restore')}
                        </Button>
                      )}
                    </div>
                  )}

                  {/* The user's "reply" once they acted on it */}
                  {acted && (
                    <div className="flex justify-end">
                      <span className="inline-flex items-center gap-1.5 rounded-2xl rounded-ee-md border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 font-arabic shadow-[0_0_20px_-6px_rgb(16_185_129/0.6)]">
                        <Check className="h-3.5 w-3.5" /> {t('rec.acted')}
                      </span>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </Stagger>
      )}
    </div>
  );
};

export default AIRecommendations;
