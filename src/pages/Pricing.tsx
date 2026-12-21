import { useNavigate } from 'react-router-dom';
import { ArrowRight, Sparkles, Users, BellRing } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { JoodOrb } from '@/components/Voice/JoodOrb';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { Stagger, StaggerItem, GlassCard } from '@/components/ui/glass';
import { cn } from '@/lib/utils';

export default function Pricing() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lang, dir } = useLanguage();
  const ar = lang === 'ar';
  const benefits = ar
    ? ['الوصول المبكر للمزايا الجاهزة', 'فرصة للتأثير على تطوير جود', 'إشعار واضح قبل إطلاق أي اشتراك مدفوع']
    : ['Early access to ready features', 'A chance to shape Jood’s development', 'Clear notice before any paid plan launches'];

  return (
    <div className="min-h-screen jood-ambient text-foreground" dir={dir}>
      <header className="glass border-x-0 border-t-0">
        <div className="container mx-auto px-4 h-14 flex items-center justify-between">
          <button onClick={() => navigate('/')} className="font-tajawal font-bold text-lg tracking-wide text-jood-teal-900 dark:text-jood-cream">
            JOOD<span className="mx-0.5 text-jood-gold-500">·</span>AI
          </button>
          <Button variant="ghost" size="sm" onClick={() => navigate(user ? '/dashboard' : '/auth')} className="gap-1.5">
            {user ? (ar ? 'لوحتي' : 'Dashboard') : (ar ? 'تسجيل الدخول' : 'Sign In')}
            <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-14">
        <div className="max-w-2xl mx-auto text-center">
          <div className="flex justify-center mb-5"><JoodOrb mode="idle" size={88} withRings={false} /></div>
          <p className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-arabic text-amber-700 dark:text-amber-300">{ar ? 'نسخة تجريبية خاصة' : 'Private beta'}</p>
          <h1 className="font-display text-3xl md:text-4xl font-semibold mb-3">
            {ar ? 'جود حالياً في نسخة تجريبية محدودة' : 'Jood is currently in private beta'}
          </h1>
          <p className="font-arabic text-muted-foreground leading-7 mb-8">
            {ar
              ? 'نختبر المحادثة والتخطيط والتذكيرات والخصوصية مع مجموعة صغيرة من المستخدمين قبل تفعيل الاشتراكات المدفوعة.'
              : 'We are testing chat, planning, reminders, and privacy with a small group before enabling paid subscriptions.'}
          </p>

        </div>

        {/* Beta perks as gradient-bordered glass cards (the middle one is the featured card) */}
        <Stagger className="mx-auto mb-10 mt-2 grid max-w-4xl gap-5 md:grid-cols-3">
          {benefits.map((item, i) => {
            const Icon = [Sparkles, Users, BellRing][i] ?? Sparkles;
            const featured = i === 1;
            return (
              <StaggerItem key={item} className={cn(featured && 'md:-mt-3 md:mb-3')}>
                <GlassCard
                  tone={featured ? 'brand' : 'neutral'}
                  glow={featured}
                  className={cn('gradient-border h-full p-6 text-start', featured && 'bg-white/[0.07]')}
                >
                  <span className={cn(
                    'mb-4 flex h-11 w-11 items-center justify-center rounded-2xl border',
                    featured
                      ? 'border-teal-400/40 bg-teal-500/15 text-teal-600 dark:text-teal-200 shadow-[0_0_28px_-6px_rgb(45_212_191/0.7)]'
                      : 'border-foreground/10 bg-foreground/5 text-foreground/80',
                  )}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <p className="font-arabic text-sm font-semibold leading-7 text-foreground">{item}</p>
                </GlassCard>
              </StaggerItem>
            );
          })}
        </Stagger>

        <div className="max-w-2xl mx-auto text-center">
          <Button size="lg" onClick={() => navigate(user ? '/dashboard' : '/auth')} className="jood-btn-primary px-8">
            {user ? (ar ? 'افتح جود' : 'Open Jood') : (ar ? 'انضم للنسخة التجريبية' : 'Join the beta')}
          </Button>
          <p className="text-xs text-muted-foreground mt-5">
            {ar ? 'لا توجد رسوم أو اشتراكات مفعّلة من هذه الصفحة.' : 'No fees or subscriptions are activated from this page.'}
          </p>
        </div>
      </main>
    </div>
  );
}
