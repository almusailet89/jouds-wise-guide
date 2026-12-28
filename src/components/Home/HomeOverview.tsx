import React, { useEffect, useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Sun, CloudSun, Cloud, Wallet, Sparkles, TrendingUp,
  CheckCircle2, Clock, Mic, Flame, ChevronRight, Moon,
  Target, Brain, Circle, Calendar, ListChecks, AlertTriangle, TrendingDown,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useProfile, useTasks, useFinancialData } from '@/hooks/useDatabase';
import { useLanguage } from '@/hooks/useLanguage';
import { recommendationLanguage } from '@/lib/recommendationLanguage';
import { useTimezone } from '@/hooks/useTimezone';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { MorningBrief } from './MorningBrief';
import { FINANCE_ENABLED, FINANCE_TAB, isFinanceKind } from '@/lib/featureScope';
import {
  GlassCard, Stagger, StaggerItem, StatTile, WaveChart, PriorityRow, ProgressRing, type Tone,
} from '@/components/ui/glass';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Recommendation {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  cta_label: string | null;
  cta_target: string | null;
  confidence: number | null;
  dismissed_at: string | null;
  created_at: string;
  signals: unknown;
}

// Prayer key lookup — maps API key to i18n key
const PRAYER_KEYS: Record<string, string> = {
  Fajr: 'home.prayer.fajr', Dhuhr: 'home.prayer.dhuhr',
  Asr: 'home.prayer.asr', Maghrib: 'home.prayer.maghrib', Isha: 'home.prayer.isha',
};

interface HomeOverviewProps {
  onNavigate: (tab: string) => void;
}

export const HomeOverview: React.FC<HomeOverviewProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const { profile } = useProfile();
  const { tasks, loading: tasksLoading } = useTasks();
  const { financialData, loading: finLoading } = useFinancialData();

  const { t, lang } = useLanguage();
  const { formatTime, todayStr: tzTodayStr, currentHour } = useTimezone();
  const [weather, setWeather] = useState<{ temp: number; descKey: string; icon: React.ComponentType<any> } | null>(null);
  const [prayer, setPrayer] = useState<{ key: string; time: string; minutesTo: number } | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [todayEvents, setTodayEvents] = useState<any[]>([]);
  const [todayEventCount, setTodayEventCount] = useState(0);
  const [todayHabits, setTodayHabits] = useState<any[]>([]);
  const [completedHabitIds, setCompletedHabitIds] = useState<Set<string>>(new Set());

  const displayName = profile?.display_name?.split(' ')[0]
    ?? user?.email?.split('@')[0]
    ?? t('home.greeting.default');

  // ── Weather (Riyadh) ─────────────────────────────────────────────────────
  useEffect(() => {
    fetch('https://api.open-meteo.com/v1/forecast?latitude=24.71&longitude=46.68&current=temperature_2m,weather_code&timezone=Asia/Riyadh')
      .then(r => r.json())
      .then(d => {
        const c = d?.current;
        if (!c) return;
        const code = c.weather_code;
        const icon = code < 3 ? Sun : code < 60 ? CloudSun : Cloud;
        const descKey = code < 3 ? 'home.weather.clear' : code < 60 ? 'home.weather.partly_cloudy' : 'home.weather.rainy';
        setWeather({ temp: Math.round(c.temperature_2m), descKey, icon });
      }).catch(() => {});
  }, []);

  // ── Next prayer ──────────────────────────────────────────────────────────
  useEffect(() => {
    fetch('https://api.aladhan.com/v1/timingsByCity?city=Riyadh&country=SA&method=4')
      .then(r => r.json())
      .then(d => {
        const t = d?.data?.timings;
        if (!t) return;
        const prayers: [string, string][] = [
          ['Fajr', t.Fajr], ['Dhuhr', t.Dhuhr], ['Asr', t.Asr],
          ['Maghrib', t.Maghrib], ['Isha', t.Isha],
        ];
        const nowMin = currentHour * 60 + new Date().getMinutes();
        const next = prayers.find(([, time]) => {
          const [h, m] = time.split(':').map(Number);
          return h * 60 + m > nowMin;
        }) ?? prayers[0];
        const [h, m] = next[1].split(':').map(Number);
        const diff = (h * 60 + m) - nowMin;
        setPrayer({ key: PRAYER_KEYS[next[0]] ?? 'home.prayer.fajr', time: next[1], minutesTo: diff > 0 ? diff : 1440 + diff });
      }).catch(() => {});
  }, []);

  // ── AI recommendations ──────────────────────────────────────────────────
  useEffect(() => {
    if (!user?.id) return;
    let query = (supabase as any).from('ai_recommendations')
      .select('*')
      .eq('user_id', user.id)
      .is('dismissed_at', null);
    // Finance is parked for the release: never surface finance tips.
    if (!FINANCE_ENABLED) query = query.not('kind', 'in', '(finance,financial)');
    query
      .order('created_at', { ascending: false })
      .limit(3)
      .then(({ data }: { data: Recommendation[] | null }) => {
        setRecommendations((data ?? []).filter(r => !isFinanceKind(r.kind) && recommendationLanguage(r) === lang));
      });
  }, [user?.id, lang]);

  // ── Today stats ─────────────────────────────────────────────────────────
  const today = new Date();
  const todayStr = tzTodayStr; // YYYY-MM-DD in user's timezone (default: Asia/Riyadh)
  const todayDayOfWeek = today.getDay(); // 0=Sun

  // ── Fetch today's events + habits ───────────────────────────────────────
  const fetchTodayData = async () => {
    if (!user?.id) return;

    // Fetch events for today
    const { data: evts } = await (supabase as any)
      .from('events')
      .select('id, title, starts_at, start_at, ends_at, end_at')
      .eq('user_id', user.id)
      .or(`starts_at.gte.${todayStr}T00:00:00,start_at.gte.${todayStr}T00:00:00`)
      .order('starts_at', { ascending: true })
      .limit(50);

    const todayEvts = (evts || []).filter((e: any) => {
      const d = (e.starts_at || e.start_at || '').split('T')[0];
      return d === todayStr;
    });
    setTodayEventCount(todayEvts.length);
    setTodayEvents(todayEvts.slice(0, 3));

    // Fetch active habits that occur today
    const { data: habits } = await (supabase as any)
      .from('habits')
      .select('id, name, time_of_day, target_days')
      .eq('user_id', user.id)
      .neq('is_active', false);

    const todayH = (habits || []).filter((h: any) => {
      if (!h.target_days || h.target_days.length === 0) return true; // daily
      return h.target_days.includes(todayDayOfWeek);
    });
    setTodayHabits(todayH.slice(0, 4));

    // Check which habits are completed today
    if (todayH.length > 0) {
      const { data: logs } = await (supabase as any)
        .from('habit_logs')
        .select('habit_id')
        .eq('user_id', user.id)
        .or(`date.eq.${todayStr},completed_date.eq.${todayStr}`);
      setCompletedHabitIds(new Set((logs || []).map((l: any) => l.habit_id)));
    }
  };

  useEffect(() => {
    fetchTodayData();
  }, [user?.id]);

  // ── Realtime: events + habit_logs ────────────────────────────────────────
  useEffect(() => {
    if (!user?.id) return;
    const channel = (supabase as any)
      .channel(`today-glance-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `user_id=eq.${user.id}` }, fetchTodayData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'habit_logs', filter: `user_id=eq.${user.id}` }, fetchTodayData)
      .subscribe();
    return () => { (supabase as any).removeChannel(channel); };
  }, [user?.id]);

  // ── Toggle habit completion ──────────────────────────────────────────────
  const toggleHabit = async (habitId: string) => {
    if (!user?.id) return;
    const isCompleted = completedHabitIds.has(habitId);
    if (isCompleted) {
      await (supabase as any).from('habit_logs')
        .delete()
        .eq('user_id', user.id)
        .eq('habit_id', habitId)
        .or(`date.eq.${todayStr},completed_date.eq.${todayStr}`);
      setCompletedHabitIds(prev => { const n = new Set(prev); n.delete(habitId); return n; });
    } else {
      await (supabase as any).from('habit_logs')
        .insert({ user_id: user.id, habit_id: habitId, date: todayStr, completed_date: todayStr });
      setCompletedHabitIds(prev => new Set([...prev, habitId]));
    }
  };

  const todayTasks = useMemo(
    () => tasks
      .filter(t => t.status === 'pending')
      .sort((a, b) => {
        const ad = a.due_date ? new Date(a.due_date).getTime() : Infinity;
        const bd = b.due_date ? new Date(b.due_date).getTime() : Infinity;
        return ad - bd;
      })
      .slice(0, 3),
    [tasks],
  );

  const walletSummary = useMemo(() => {
    const now = new Date();
    const thisMonth = financialData.filter(f => new Date(f.created_at).getMonth() === now.getMonth());
    const income = thisMonth.filter(f => f.type === 'income').reduce((s, f) => s + f.amount, 0);
    const expenses = thisMonth.filter(f => f.type === 'expense').reduce((s, f) => s + f.amount, 0);
    const balance = income - expenses;
    const recent = financialData
      .filter(f => f.type === 'expense')
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
    return { balance, income, expenses, recent };
  }, [financialData]);

  const dismissRecommendation = async (id: string) => {
    await (supabase as any).from('ai_recommendations')
      .update({ dismissed_at: new Date().toISOString() })
      .eq('id', id);
    setRecommendations(r => r.filter(x => x.id !== id));
  };

  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);

  // Last six calendar months of income vs expenses for the wave chart
  const flow = useMemo(() => {
    const now = new Date();
    const buckets = Array.from({ length: 6 }, (_, k) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - k), 1);
      return {
        y: d.getFullYear(), m: d.getMonth(), income: 0, expense: 0,
        label: d.toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-US', { month: 'short' }),
      };
    });
    financialData.forEach(f => {
      const d = new Date(f.created_at);
      const b = buckets.find(x => x.y === d.getFullYear() && x.m === d.getMonth());
      if (!b) return;
      if (f.type === 'income') b.income += f.amount;
      else if (f.type === 'expense') b.expense += f.amount;
    });
    return buckets;
  }, [financialData, lang]);

  const incomeDelta = useMemo(() => {
    const cur = flow[5].income, prev = flow[4].income;
    return prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;
  }, [flow]);

  const taskStats = useMemo(() => {
    const open = tasks.filter(x => x.status !== 'completed' && x.status !== 'cancelled');
    const done = tasks.filter(x => x.status === 'completed').length;
    const overdue = open.filter(x => x.due_date && x.due_date.slice(0, 10) < todayStr).length;
    return { open, done, overdue, ratio: open.length + done > 0 ? done / (open.length + done) : 0 };
  }, [tasks, todayStr]);

  // Priority list: overdue first, then nearest due date, then priority
  const priorityTasks = useMemo(() => {
    const w: Record<string, number> = { high: 0, medium: 1, low: 2 };
    return [...taskStats.open]
      .sort((a, b) => {
        const ao = a.due_date && a.due_date.slice(0, 10) < todayStr ? 0 : 1;
        const bo = b.due_date && b.due_date.slice(0, 10) < todayStr ? 0 : 1;
        if (ao !== bo) return ao - bo;
        const ad = a.due_date ? new Date(a.due_date).getTime() : Infinity;
        const bd = b.due_date ? new Date(b.due_date).getTime() : Infinity;
        if (ad !== bd) return ad - bd;
        return (w[a.priority ?? 'low'] ?? 2) - (w[b.priority ?? 'low'] ?? 2);
      })
      .slice(0, 5);
  }, [taskStats.open, todayStr]);

  const spendRatio = walletSummary.income > 0 ? walletSummary.expenses / walletSummary.income : 0;
  const balanceTone: Tone = walletSummary.balance < 0 ? 'negative' : spendRatio > 0.85 ? 'warning' : 'positive';

  const fmt = (n: number) =>
    new Intl.NumberFormat('en', { style: 'currency', currency: 'SAR', maximumFractionDigits: 0 }).format(n);

  const WeatherIcon = weather?.icon ?? Sun;

  return (
    <div className="space-y-5 max-w-5xl mx-auto">

      {/* ── Morning Brief (memory-driven hero) ────────────────────────────── */}
      <MorningBrief onActionClick={(kind) => {
        const tab = kind === 'finance' ? 'financial'
          : kind === 'event' || kind === 'prayer' ? 'planning'
          : kind === 'memory' ? 'settings'
          : 'chat';
        onNavigate(tab);
      }} />

      {/* ── Greeting + live signals ────────────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-wrap items-end justify-between gap-3 px-1"
      >
        <div>
          <p className="text-xs text-teal-700 dark:text-teal-300 font-arabic mb-0.5">
            {currentHour < 5 || currentHour >= 20 ? t('home.greeting.evening') : currentHour < 12 ? t('home.greeting.morning') : currentHour < 17 ? t('home.greeting.afternoon') : t('home.greeting.evening')}
          </p>
          <h2 className="text-2xl md:text-3xl font-bold font-arabic leading-tight">{t('home.greeting')} {displayName}!</h2>
          <p className="text-sm text-muted-foreground font-arabic mt-1">{t('home.daily.summary')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="signal-chip font-arabic text-[11px]">
            <WeatherIcon className="w-3.5 h-3.5" />
            {weather ? `${weather.temp}°C · ${t(weather.descKey)}` : t('home.weather.loading')}
          </span>
          <span className="signal-chip font-arabic text-[11px]">
            <Moon className="w-3.5 h-3.5" />
            {prayer ? `${t(prayer.key)} ${prayer.time} · ${t('home.prayer.in')} ${Math.floor(prayer.minutesTo / 60)}${t('home.prayer.h')} ${prayer.minutesTo % 60}${t('home.prayer.m')}` : t('home.prayer.next')}
          </span>
        </div>
      </motion.div>

      {/* ── Stat tiles: count-up numbers + progress rings ──────────────────── */}
      {finLoading || tasksLoading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map(i => <div key={i} className="glass-card h-[122px] animate-pulse" />)}
        </div>
      ) : (
        <Stagger className={cn('grid grid-cols-2 gap-4', FINANCE_ENABLED ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
          {/* Balance + income tiles: finance is parked (src/lib/featureScope.ts) */}
          {FINANCE_ENABLED && (
          <>
          <StaggerItem>
            <StatTile
              label={t('home.wallet.balance')}
              value={walletSummary.balance}
              format={fmt}
              tone={balanceTone}
              icon={<Wallet className="w-3.5 h-3.5" />}
              ring={walletSummary.income > 0 ? Math.min(spendRatio, 1) : undefined}
              ringLabel={`${Math.round(spendRatio * 100)}%`}
              delta={walletSummary.income > 0 ? `${t('home.wallet.expenses')} ${Math.round(spendRatio * 100)}%` : undefined}
              onClick={() => onNavigate('financial')}
            />
          </StaggerItem>
          <StaggerItem>
            <StatTile
              label={t('home.wallet.income')}
              value={walletSummary.income}
              format={fmt}
              tone="brand"
              icon={<TrendingUp className="w-3.5 h-3.5" />}
              delta={incomeDelta === null ? undefined : `${incomeDelta >= 0 ? '▲' : '▼'} ${Math.abs(incomeDelta)}% ${tx('عن الشهر الماضي', 'vs last month')}`}
              deltaTone={incomeDelta !== null && incomeDelta < 0 ? 'warning' : 'positive'}
              onClick={() => onNavigate('financial')}
            />
          </StaggerItem>
          </>
          )}
          {!FINANCE_ENABLED && (
          <StaggerItem className="col-span-2 lg:col-span-1">
            <StatTile
              label={t('home.events.label')}
              value={todayEventCount}
              tone="brand"
              icon={<Calendar className="w-3.5 h-3.5" />}
              delta={tx('مواعيد اليوم', "today's events")}
              onClick={() => onNavigate('planning')}
            />
          </StaggerItem>
          )}
          <StaggerItem>
            <StatTile
              label={t('home.tasks.title')}
              value={taskStats.open.length}
              tone={taskStats.overdue > 0 ? 'warning' : 'positive'}
              icon={<ListChecks className="w-3.5 h-3.5" />}
              ring={taskStats.ratio}
              delta={taskStats.overdue > 0 ? `${taskStats.overdue} ${tx('متأخرة', 'overdue')}` : t('home.tasks.pending')}
              onClick={() => onNavigate('planning')}
            />
          </StaggerItem>
          <StaggerItem>
            <StatTile
              label={t('home.habits.label')}
              value={todayHabits.filter(h => completedHabitIds.has(h.id)).length}
              tone="positive"
              icon={<Flame className="w-3.5 h-3.5" />}
              ring={todayHabits.length ? todayHabits.filter(h => completedHabitIds.has(h.id)).length / todayHabits.length : undefined}
              ringLabel={`${todayHabits.filter(h => completedHabitIds.has(h.id)).length}/${todayHabits.length}`}
              delta={tx('عادات اليوم', "today's habits")}
              onClick={() => onNavigate('planning')}
            />
          </StaggerItem>
        </Stagger>
      )}

      {/* ── Cash-flow wave + priority list ─────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {FINANCE_ENABLED && (
        <GlassCard className="lg:col-span-3 p-5" lift={false}>
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold font-arabic flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-teal-600 dark:text-teal-300" />
                {tx('التدفق النقدي', 'Cash flow')}
              </h3>
              <p className="text-xs text-muted-foreground font-arabic mt-0.5">{tx('آخر ٦ أشهر', 'Last 6 months')}</p>
            </div>
            <div className="text-end">
              <p className="text-[10px] text-muted-foreground font-arabic">{t('home.wallet.balance')}</p>
              <p className={cn('text-sm font-semibold tabular', walletSummary.balance >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300')}>
                <bdi dir="ltr">{fmt(walletSummary.balance)}</bdi>
              </p>
            </div>
          </div>
          <WaveChart
            height={190}
            labels={flow.map(b => b.label)}
            empty={tx('أضف دخلاً أو مصروفاً لتظهر الحركة هنا', 'Add income or expenses to see the flow')}
            series={[
              { key: 'income', label: t('home.wallet.income'), tone: 'positive', data: flow.map(b => b.income) },
              { key: 'expense', label: t('home.wallet.expenses'), tone: 'warning', data: flow.map(b => b.expense) },
            ]}
          />
          <button onClick={() => onNavigate('financial')} className="mt-3 text-[11px] font-arabic text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
            {t('home.wallet.details')} <ChevronRight className="w-3 h-3 rtl:rotate-180" />
          </button>
        </GlassCard>
        )}

        <GlassCard className={cn('p-5', FINANCE_ENABLED ? 'lg:col-span-2' : 'lg:col-span-5')} lift={false}>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold font-arabic flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-300" />
              {tx('الأولويات', 'Priorities')}
            </h3>
            <button onClick={() => onNavigate('planning')} className="text-[11px] font-arabic text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
              {t('home.tasks.view.all')} <ChevronRight className="w-3 h-3 rtl:rotate-180" />
            </button>
          </div>
          {priorityTasks.length === 0 ? (
            <p className="text-xs text-muted-foreground font-arabic text-center py-8">{t('home.tasks.empty')}</p>
          ) : (
            <Stagger className="space-y-2">
              {priorityTasks.map(task => {
                const overdue = !!task.due_date && task.due_date.slice(0, 10) < todayStr;
                const tone: Tone = overdue || task.priority === 'high' ? 'negative' : task.priority === 'medium' ? 'warning' : 'brand';
                const pLabel = overdue ? tx('متأخرة', 'Overdue')
                  : task.priority === 'high' ? tx('عالية', 'High')
                  : task.priority === 'medium' ? tx('متوسطة', 'Medium') : tx('منخفضة', 'Low');
                return (
                  <PriorityRow
                    key={task.id}
                    title={task.title}
                    subtitle={task.due_date ? new Date(task.due_date).toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-US', { weekday: 'short', day: 'numeric', month: 'short' }) : undefined}
                    badge={pLabel}
                    tone={tone}
                    leading={overdue ? <AlertTriangle className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                    onClick={() => onNavigate('planning')}
                  />
                );
              })}
            </Stagger>
          )}
        </GlassCard>
      </div>

      {/* ── Today at a glance: events + habits ─────────────────────────────── */}
      {(todayEvents.length > 0 || todayHabits.length > 0) && (
        <GlassCard className="p-5" lift={false}>
          <h3 className="text-sm font-bold font-arabic flex items-center gap-2 mb-3">
            <Flame className="w-4 h-4 text-amber-600 dark:text-amber-300" />
            {t('home.today.title')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {todayEvents.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] text-muted-foreground font-arabic">{t('home.events.label')}</p>
                <Stagger className="space-y-2">
                  {todayEvents.map(ev => {
                    const raw = ev.starts_at || ev.start_at || '';
                    return (
                      <PriorityRow
                        key={ev.id}
                        title={ev.title}
                        tone="brand"
                        leading={<Calendar className="w-4 h-4" />}
                        trailing={raw ? <span className="text-[11px] text-muted-foreground tabular">{formatTime(raw)}</span> : undefined}
                      />
                    );
                  })}
                </Stagger>
              </div>
            )}
            {todayHabits.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] text-muted-foreground font-arabic">{t('home.habits.label')}</p>
                <Stagger className="space-y-2">
                  {todayHabits.map(h => {
                    const done = completedHabitIds.has(h.id);
                    return (
                      <PriorityRow
                        key={h.id}
                        title={h.name}
                        subtitle={h.time_of_day ?? undefined}
                        tone={done ? 'positive' : 'neutral'}
                        leading={done ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                        onClick={() => toggleHabit(h.id)}
                        className={done ? 'opacity-70' : undefined}
                      />
                    );
                  })}
                </Stagger>
              </div>
            )}
          </div>
        </GlassCard>
      )}

      {/* ── AI recommendations ──────────────────────────────────────────────── */}
      {recommendations.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold font-arabic flex items-center gap-2 px-1">
            <Brain className="w-4 h-4 text-teal-600 dark:text-teal-300" />
            {t('home.tips.title')}
          </h3>
          <Stagger className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {recommendations.map(rec => (
              <StaggerItem key={rec.id} className="h-full">
                <GlassCard className="h-full p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="w-8 h-8 rounded-lg bg-teal-500/10 border border-teal-500/25 flex items-center justify-center">
                      <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-300" />
                    </span>
                    {rec.confidence != null && (
                      <Badge variant="outline" className="text-[9px] h-5 tabular">{Math.round(rec.confidence * 100)}%</Badge>
                    )}
                  </div>
                  <div>
                    <p style={{ direction: lang === 'ar' ? 'rtl' : 'ltr' }} className="text-sm font-bold font-arabic leading-snug">{rec.title}</p>
                    {rec.body && <p style={{ direction: lang === 'ar' ? 'rtl' : 'ltr' }} className="text-xs text-muted-foreground font-arabic mt-1 leading-relaxed line-clamp-2">{rec.body}</p>}
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" className="h-7 text-[11px] flex-1" onClick={() => onNavigate(rec.cta_target ?? 'chat')}>
                      {rec.cta_label ?? t('home.tips.action')}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 text-[11px] font-arabic" onClick={() => dismissRecommendation(rec.id)}>
                      {t('home.tips.dismiss')}
                    </Button>
                  </div>
                </GlassCard>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      )}

      {/* ── Quick actions ───────────────────────────────────────────────────── */}
      <div>
        <h3 className="text-sm font-bold font-arabic mb-2 px-1">{t('home.shortcuts.title')}</h3>
        <Stagger className={cn('grid grid-cols-2 gap-3', FINANCE_ENABLED ? 'md:grid-cols-4' : 'md:grid-cols-3')}>
          {[
            { icon: Mic,      labelKey: 'home.shortcut.voice.label',  hintKey: 'home.shortcut.voice.hint',  tab: 'chat',      tone: 'brand' as Tone },
            { icon: Flame,    labelKey: 'home.shortcut.habit.label',  hintKey: 'home.shortcut.habit.hint',  tab: 'planning',  tone: 'positive' as Tone },
            { icon: Target,   labelKey: 'home.shortcut.budget.label', hintKey: 'home.shortcut.budget.hint', tab: 'financial', tone: 'warning' as Tone },
            { icon: Sparkles, labelKey: 'home.shortcut.chat.label',   hintKey: 'home.shortcut.chat.hint',   tab: 'chat',      tone: 'brand' as Tone },
          ].filter(sc => FINANCE_ENABLED || sc.tab !== FINANCE_TAB).map(({ icon: Icon, labelKey, hintKey, tab, tone }, i) => (
            <StaggerItem key={i}>
              <GlassCard tone={tone} onClick={() => onNavigate(tab)} className="p-4 text-start cursor-pointer group">
                <span className={cn(
                  'w-9 h-9 rounded-xl border flex items-center justify-center mb-2',
                  tone === 'warning' ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-300'
                    : tone === 'positive' ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-300'
                    : 'bg-teal-500/10 border-teal-500/25 text-teal-600 dark:text-teal-300',
                )}>
                  <Icon className="w-4 h-4" />
                </span>
                <p className="text-sm font-bold font-arabic">{t(labelKey as any)}</p>
                <p className="text-[10px] text-muted-foreground font-arabic">{t(hintKey as any)}</p>
              </GlassCard>
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </div>
  );
};
