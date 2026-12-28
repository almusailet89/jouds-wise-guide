import React, { useState, lazy, Suspense, useEffect } from 'react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSubscription } from '@/hooks/useSubscription';
import { useEventReminders } from '@/hooks/useEventReminders';
import { useRoles } from '@/hooks/useRoles';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { Button } from '@/components/ui/button';
import { HomeOverview } from '@/components/Home/HomeOverview';
import { JoodOrb } from '@/components/Voice/JoodOrb';
import { useNavigate } from 'react-router-dom';

// Heavy tab components — loaded only when the user first visits that tab
const FinancialDashboard  = lazy(() => import('@/components/Dashboard/FinancialDashboard').then(m => ({ default: m.FinancialDashboard })));
const MoodTracker         = lazy(() => import('@/components/Mood/MoodTracker'));
const ExportPanel         = lazy(() => import('@/components/Export/ExportPanel').then(m => ({ default: m.ExportPanel })));
const PlanningHub         = lazy(() => import('@/components/Planning/PlanningHub'));
const SettingsHub         = lazy(() => import('@/components/Settings/SettingsHub'));
const JoodCommandCenter   = lazy(() => import('@/components/Command/JoodCommandCenter'));
const AIRecommendations   = lazy(() => import('@/components/Recommendations/AIRecommendations').then(m => ({ default: m.AIRecommendations })));

// Chat tab — react-markdown + react-syntax-highlighter are heavy; load on demand
const ChatInterface  = lazy(() => import('@/components/Chat/ChatInterface').then(m => ({ default: m.ChatInterface })));

// Overlay / on-demand components — loaded only when actually opened
// ElevenLabs Conversational AI Agent — replaces old pipeline for real-time voice
const MajlisMode   = lazy(() => import('@/components/Voice/MajlisModeAgent'));
const Onboarding   = lazy(() => import('@/components/Onboarding/Onboarding'));
const ProfileDialog = lazy(() => import('@/components/Profile/ProfileDialog'));
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  MessageSquare, TrendingUp, Heart, Home,
  LogOut, Download, Sparkles, CalendarCheck, Settings, Bell, Moon, Sun, ShieldCheck, Brain, Radar,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { cn } from '@/lib/utils';
import { FINANCE_ENABLED, FINANCE_TAB } from '@/lib/featureScope';

// ─── Saudi Signal Strip ───────────────────────────────────────────────────────
const SIGNAL_PRAYER_KEYS: Record<string, string> = {
  Fajr: 'home.prayer.fajr', Dhuhr: 'home.prayer.dhuhr',
  Asr: 'home.prayer.asr', Maghrib: 'home.prayer.maghrib', Isha: 'home.prayer.isha',
};

const useSaudiSignal = () => {
  const [prayer, setPrayer] = React.useState<{ key: string; time: string } | null>(null);
  const [sarUsd, setSarUsd] = React.useState<string | null>(null);

  React.useEffect(() => {
    // Prayer times
    fetch('https://api.aladhan.com/v1/timingsByCity?city=Riyadh&country=SA&method=4')
      .then(r => r.json())
      .then(d => {
        const timings = d?.data?.timings;
        if (!timings) return;
        const entries: [string, string][] = [
          ['Fajr', timings.Fajr], ['Dhuhr', timings.Dhuhr], ['Asr', timings.Asr],
          ['Maghrib', timings.Maghrib], ['Isha', timings.Isha],
        ];
        const now = new Date();
        const nowMin = now.getHours() * 60 + now.getMinutes();
        const next = entries.find(([, time]) => {
          const [h2, m2] = time.split(':').map(Number);
          return h2 * 60 + m2 > nowMin;
        });
        if (next) setPrayer({ key: SIGNAL_PRAYER_KEYS[next[0]] ?? 'home.prayer.fajr', time: next[1] });
      }).catch(() => {});

    // SAR/USD live rate (free API, no key required) — finance is parked, so skip the call
    if (FINANCE_ENABLED) fetch('https://open.er-api.com/v6/latest/USD')
      .then(r => r.json())
      .then(d => {
        const rate = d?.rates?.SAR;
        if (rate) setSarUsd(Number(rate).toFixed(2));
      })
      .catch(() => setSarUsd('3.75')); // fallback to peg
  }, []);

  return { prayer, sarUsd };
};

// ─── Nav items (6 tabs) — built at render time so labels are translated ───────
const buildNav = (t: (k: string) => string) => [
  { value: 'home',      label: t('nav.home'),      icon: Home },
  { value: 'command',   label: t('nav.command'),   icon: Radar },
  { value: 'chat',      label: t('nav.chat'),      icon: MessageSquare },
  { value: 'financial', label: t('nav.financial'), icon: TrendingUp },
  { value: 'planning',  label: t('nav.planning'),  icon: CalendarCheck },
  { value: 'recommendations', label: t('nav.recommendations') || 'توصيات', icon: Brain },
  { value: 'settings',        label: t('nav.settings'),  icon: Settings },
].filter(item => FINANCE_ENABLED || item.value !== FINANCE_TAB);

// ─── Lazy tab skeleton ────────────────────────────────────────────────────────
const TabSkeleton: React.FC = () => (
  <div className="space-y-3 animate-pulse">
    <div className="h-8 bg-muted/50 rounded-xl w-1/3" />
    <div className="h-32 bg-muted/30 rounded-2xl" />
    <div className="h-24 bg-muted/20 rounded-2xl" />
  </div>
);

// ─── Chat tab ─────────────────────────────────────────────────────────────────
const ChatVoiceTab: React.FC<{ onMajlis: () => void }> = () => {
  return (
    <div className="flex flex-col h-[calc(100vh-180px)] sm:h-[calc(100vh-160px)]">
      <div className="flex-1 min-h-0">
        <Suspense fallback={<TabSkeleton />}>
          <ChatInterface />
        </Suspense>
      </div>
    </div>
  );
};

// ─── Page-level fade wrapper ──────────────────────────────────────────────────
const Fade: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.3 }}
  >
    {children}
  </motion.div>
);

// ─── Desktop sidebar — slim vertical glass rail (icon + label) ────────────────
const DesktopSidebar: React.FC<{
  activeTab: string;
  onTabChange: (t: string) => void;
  flags: Record<string, boolean>;
}> = ({ activeTab, onTabChange, flags }) => {
  const { t } = useLanguage();
  const NAV = buildNav(t).filter(item => flags[item.value] !== false);
  return (
    <aside className="hidden sm:flex sticky top-0 h-screen w-[88px] shrink-0 flex-col items-center glass rounded-none border-y-0 border-s-0 py-4">
      <div className="mb-3 flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl border border-foreground/10 bg-foreground/5 shadow-[0_0_28px_-6px_rgb(45_212_191/0.5)]">
        <JoodOrb mode="idle" size={40} withRings={false} />
      </div>
      <nav className="flex w-full flex-1 flex-col items-center gap-1.5 px-2" aria-label="Main">
        {NAV.map(({ value, label, icon: Icon }) => {
          const active = activeTab === value;
          return (
            <button
              key={value}
              onClick={() => onTabChange(value)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'group relative flex w-full flex-col items-center gap-1 rounded-2xl px-1 py-2.5 transition-colors',
                active ? 'text-teal-700 dark:text-teal-200' : 'text-muted-foreground hover:text-foreground hover:bg-foreground/5',
              )}
            >
              {active && (
                <motion.span
                  layoutId="sidebar-active"
                  className="absolute inset-0 rounded-2xl border border-teal-500/30 bg-teal-500/10 shadow-[0_0_28px_-6px_rgb(45_212_191/0.7),inset_0_1px_0_rgb(255_255_255/0.08)]"
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                />
              )}
              {active && (
                <motion.span
                  layoutId="sidebar-bar"
                  className="absolute inset-y-3 -start-2 w-[3px] rounded-full bg-teal-400 shadow-[0_0_12px_rgb(45_212_191)]"
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                />
              )}
              <Icon className="relative h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
              <span className="relative max-w-full truncate text-[10px] font-arabic font-medium leading-none">{label}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
};

// ─── Mobile bottom nav bar ─────────────────────────────────────────────────────
const MobileBottomNav: React.FC<{ activeTab: string; onTabChange: (t: string) => void; flags: Record<string, boolean> }> = ({ activeTab, onTabChange, flags }) => {
  const { t } = useLanguage();
  const NAV = buildNav(t).filter(item => flags[item.value] !== false);
  return (
  <nav className="sm:hidden fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] z-40 glass rounded-[26px]">
    <div className="flex items-center justify-around px-1 py-2">
      {NAV.map(({ value, label, icon: Icon }) => {
        const active = activeTab === value;
        return (
          <button
            key={value}
            onClick={() => onTabChange(value)}
            className={cn(
              'relative flex flex-col items-center gap-1 px-2 py-1 rounded-xl transition-all duration-200 min-w-[52px]',
              active ? 'text-jood-teal-700 dark:text-teal-200' : 'text-muted-foreground',
            )}
          >
            <span className={cn(
              'flex items-center justify-center w-9 h-7 rounded-full transition-all duration-200',
              active && 'bg-jood-gold-500/12 ring-1 ring-jood-gold-500/25 shadow-[0_0_10px_rgba(184,146,74,0.15)] dark:bg-teal-400/15 dark:ring-teal-400/30 dark:shadow-[0_0_16px_-2px_rgba(45,212,191,0.6)]',
            )}>
              <Icon className={cn('w-[18px] h-[18px] transition-transform duration-200', active && 'scale-105')} strokeWidth={active ? 2.2 : 1.8} />
            </span>
            <span className={cn(
              'text-[9px] font-arabic leading-none transition-colors',
              active ? 'font-bold' : 'text-muted-foreground',
            )}>
              {label}
            </span>
          </button>
        );
      })}
    </div>
  </nav>
  );
};

// ─── Dashboard ────────────────────────────────────────────────────────────────
const Dashboard = () => {
  const { user, signOut } = useAuth();
  const { profile } = useProfile();
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const { t, lang, dir } = useLanguage();
  const { hasPaymentIssue, openCustomerPortal } = useSubscription();
  const { isAdmin } = useRoles();
  const navigate = useNavigate();
  useEventReminders(); // fires event reminders (browser notification + toast) while app is open
  const { flags } = useFeatureFlags();
  const NAV = buildNav(t).filter(item => flags[item.value] !== false);
  const [activeTab, setActiveTab] = useState('home');
  const [profileOpen, setProfileOpen] = useState(false);
  const { prayer, sarUsd } = useSaudiSignal();
  // Check localStorage first (fast), then sync from DB profile once loaded
  const [showOnboarding, setShowOnboarding] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('jood.onboarding.done') !== '1';
  });
  // Once profile loads, respect DB flag too (cross-device support)
  React.useEffect(() => {
    if (!profile) return;
    if ((profile as any).onboarding_done === true) {
      localStorage.setItem('jood.onboarding.done', '1');
      setShowOnboarding(false);
    }
  }, [(profile as any)?.onboarding_done]);
  const [majlisOpen, setMajlisOpen] = useState(false);

  // If an admin disables the tab the user is currently looking at, fall back to home.
  React.useEffect(() => {
    if (!FINANCE_ENABLED && activeTab === FINANCE_TAB) {
      setActiveTab('home');
      return;
    }
    if (activeTab !== 'home' && activeTab !== 'settings' && flags[activeTab] === false) {
      setActiveTab('home');
    }
  }, [activeTab, flags]);

  // Phase 4: Listen for Jood navigation commands from chat
  React.useEffect(() => {
    const handler = (e: Event) => {
      const tab = (e as CustomEvent).detail?.tab;
      if (tab && ['home','chat','financial','planning','recommendations','settings'].includes(tab) && (FINANCE_ENABLED || tab !== FINANCE_TAB)) {
        setActiveTab(tab);
      }
    };
    window.addEventListener('jood:navigate', handler);
    return () => window.removeEventListener('jood:navigate', handler);
  }, []);

  return (
    <div className="min-h-screen jood-ambient flex" dir={dir}>

      <DesktopSidebar activeTab={activeTab} onTabChange={setActiveTab} flags={flags} />

      <div className="flex-1 min-w-0 flex flex-col">

      {showOnboarding && (
        <Suspense fallback={null}>
          <Onboarding onComplete={() => setShowOnboarding(false)} />
        </Suspense>
      )}

      <Suspense fallback={null}>
        <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
      </Suspense>

      {/* Payment issue banner — shown when Stripe subscription is past_due */}
      {hasPaymentIssue && (
        <div className="bg-destructive/10 border-b border-destructive/20 px-4 py-2 flex items-center justify-between gap-3">
          <p className="text-xs font-arabic text-destructive">
            {t('pay.issue')}
          </p>
          <button
            onClick={() => openCustomerPortal().catch(() => {})}
            className="text-xs font-arabic font-semibold text-destructive underline underline-offset-2 flex-shrink-0"
          >
            {t('pay.update')}
          </button>
        </div>
      )}

      {/* Gender nudge — shown once if user hasn't set gender yet */}
      {!profile?.gender && profile !== null && (
        <div className="bg-jood-gold-500/10 border-b border-jood-gold-500/20 px-4 py-2 flex items-center justify-between gap-3">
          <p className="text-xs font-arabic text-jood-gold-700 dark:text-jood-gold-300">
            {t('nudge.gender')}
          </p>
          <button
            onClick={() => setProfileOpen(true)}
            className="text-xs font-arabic font-semibold text-jood-gold-700 dark:text-jood-gold-300 underline underline-offset-2 flex-shrink-0"
          >
            {t('nudge.complete')}
          </button>
        </div>
      )}

      {/* ── Top bar ─────────────────────────────────────────────────────────── */}
      <header className="glass border-x-0 border-t-0 sticky top-0 z-40">
        <div className="mx-auto px-3 py-2 max-w-screen-2xl flex items-center gap-3">

          {/* Brand — living orb mark */}
          <div className="flex items-center gap-2.5 flex-shrink-0 sm:hidden">
            <div className="w-9 h-9 rounded-full overflow-hidden flex items-center justify-center shadow-elegant">
              <JoodOrb mode="idle" size={36} withRings={false} />
            </div>
            <div className="hidden min-[430px]:block sm:block">
              <h1 className="text-sm font-bold text-foreground font-arabic leading-none">جود AI</h1>
              <p className="hidden sm:block text-[10px] text-muted-foreground leading-none mt-0.5">{t('header.tagline')}</p>
            </div>
          </div>

          {/* Saudi Signal Strip */}
          <div className="hidden md:flex items-center gap-3 mx-auto">
            {prayer && (
              <span className="signal-chip font-arabic text-[11px]">🕌 {t(prayer.key)} {prayer.time}</span>
            )}
            {FINANCE_ENABLED && sarUsd && (
              <span className="signal-chip text-[11px] font-mono">SAR/USD {sarUsd}</span>
            )}
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-1 sm:gap-2 mr-auto">
            {/* Admin control centre — visible to admins only */}
            {isAdmin() && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('/admin')}
                className="h-8 gap-1.5 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 border border-amber-500/30 rounded-full ltr:pl-2 ltr:pr-3 rtl:pr-2 rtl:pl-3"
                title="Admin Control Centre"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline text-xs font-semibold">Admin</span>
              </Button>
            )}

            {/* Dark mode toggle */}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              title={isDark ? t('header.lightMode') : t('header.darkMode')}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </Button>

            {/* Notification bell */}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setActiveTab('settings')}
              className="h-8 w-8 relative text-muted-foreground hover:text-foreground"
            >
              <Bell className="w-4 h-4" />
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setMajlisOpen(true)}
              className="h-8 gap-1.5 text-teal-700 dark:text-teal-200 hover:bg-teal-500/10 border border-teal-500/30 dark:shadow-[0_0_20px_-6px_rgb(45_212_191/0.6)] rounded-full ltr:pl-1 ltr:pr-3 rtl:pr-1 rtl:pl-3"
            >
              <span className="w-6 h-6 rounded-full overflow-hidden flex items-center justify-center">
                <JoodOrb mode="idle" size={24} withRings={false} />
              </span>
              <span className="hidden sm:inline text-xs font-arabic font-bold">{t('header.majlis')}</span>
            </Button>

            <Dialog>
              <DialogTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 text-muted-foreground hover:text-foreground gap-1.5">
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline text-xs font-arabic">{t('header.export')}</span>
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="font-arabic">{t('export.title')}</DialogTitle>
                </DialogHeader>
                <Suspense fallback={<TabSkeleton />}>
                  <ExportPanel />
                </Suspense>
              </DialogContent>
            </Dialog>

            <button
              onClick={() => setProfileOpen(true)}
              className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded-lg hover:bg-muted/40"
              title="الملف الشخصي"
            >
              <span className="text-base leading-none">{profile?.avatar_emoji || '👤'}</span>
              <span className="text-xs hidden sm:inline font-arabic">
                {profile?.display_name || user?.email?.split('@')[0]}
              </span>
            </button>

            <Button
              variant="ghost"
              size="sm"
              onClick={signOut}
              className="h-8 text-muted-foreground hover:text-destructive gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline text-xs font-arabic">{t('header.logout')}</span>
            </Button>
          </div>
        </div>
      </header>

      {/* ── Main ─────────────────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col max-w-screen-xl mx-auto w-full pb-28 sm:pb-6">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col">

          {/* ── Home ──────────────────────────────────────────────────────── */}
          <TabsContent value="home" className="p-4 mt-0">
            <ErrorBoundary fallbackLabel={t('error.load.home')} lang={lang}>
              <Fade><HomeOverview onNavigate={setActiveTab} /></Fade>
            </ErrorBoundary>
          </TabsContent>

          {/* ── Command Center (Jarvis-style brief + voice) ───────────────── */}
          {flags.command !== false && (
            <TabsContent value="command" className="p-4 mt-0">
              <ErrorBoundary fallbackLabel={t('error.load.command')} lang={lang}>
                <Suspense fallback={<TabSkeleton />}>
                  <Fade><JoodCommandCenter onOpenMajlis={() => setMajlisOpen(true)} onNavigate={setActiveTab} /></Fade>
                </Suspense>
              </ErrorBoundary>
            </TabsContent>
          )}

          {/* ── Chat + Voice ──────────────────────────────────────────────── */}
          {flags.chat !== false && (
            <TabsContent value="chat" className="flex-1 p-4 mt-0">
              <ErrorBoundary fallbackLabel={t('error.load.chat')} lang={lang}>
                <ChatVoiceTab onMajlis={() => setMajlisOpen(true)} />
              </ErrorBoundary>
            </TabsContent>
          )}

          {/* ── Finance ──────────────────────────────────────────────────── */}
          {FINANCE_ENABLED && flags.financial !== false && (
            <TabsContent value="financial" className="p-4 mt-0">
              <ErrorBoundary fallbackLabel={t('error.load.finance')} lang={lang}>
                <Suspense fallback={<TabSkeleton />}>
                  <Fade><FinancialDashboard /></Fade>
                </Suspense>
              </ErrorBoundary>
            </TabsContent>
          )}

          {/* ── Planning (Calendar + Tasks + Habits) ─────────────────────── */}
          {flags.planning !== false && (
            <TabsContent value="planning" className="p-4 mt-0">
              <ErrorBoundary fallbackLabel={t('error.load.planning')} lang={lang}>
                <Suspense fallback={<TabSkeleton />}>
                  <Fade>
                    <h2 className="text-xl font-bold font-arabic mb-4 text-foreground">{t('tab.planning')}</h2>
                    <PlanningHub />
                  </Fade>
                </Suspense>
              </ErrorBoundary>
            </TabsContent>
          )}

          {/* ── Recommendations (mood tracker lives inside المزاج filter) ── */}
          {flags.recommendations !== false && (
            <TabsContent value="recommendations" className="p-4 mt-0">
              <ErrorBoundary fallbackLabel={t('error.load.mood')} lang={lang}>
                <Suspense fallback={<TabSkeleton />}>
                  <Fade>
                    <AIRecommendations onNavigate={setActiveTab} />
                  </Fade>
                </Suspense>
              </ErrorBoundary>
            </TabsContent>
          )}

          {/* ── Settings (Insights + Memory + Security) ───────────────────── */}
          <TabsContent value="settings" className="p-4 mt-0">
            <ErrorBoundary fallbackLabel={t('error.load.settings')} lang={lang}>
              <Suspense fallback={<TabSkeleton />}>
                <Fade>
                  <h2 className="text-xl font-bold font-arabic mb-4 text-foreground">{t('tab.settings')}</h2>
                  <SettingsHub onNavigate={setActiveTab} onOpenProfile={() => setProfileOpen(true)} />
                </Fade>
              </Suspense>
            </ErrorBoundary>
          </TabsContent>
        </Tabs>
      </div>
      </div>{/* /column */}

      {/* ── Mobile bottom nav ────────────────────────────────────────────────────── */}
      <MobileBottomNav activeTab={activeTab} onTabChange={setActiveTab} flags={flags} />

      {/* ── Majlis overlay ───────────────────────────────────────────────────── */}
      <AnimatePresence>
        {majlisOpen && (
          <Suspense fallback={null}>
            <MajlisMode onClose={() => setMajlisOpen(false)} />
          </Suspense>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Dashboard;
