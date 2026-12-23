import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Wallet, TrendingUp, ChevronRight } from 'lucide-react';
import { useFinancialData } from '@/hooks/useDatabase';
import { useLanguage } from '@/hooks/useLanguage';
import { cn } from '@/lib/utils';

// PARKED: finance is off for the release (see src/lib/featureScope.ts).
// This card is only rendered when FINANCE_ENABLED is true, so its data hook never runs while parked.

// Share of this month's income already spent; arc caps at a full ring, label shows the real %.
const SpendRing: React.FC<{ ratio: number; label: string }> = ({ ratio, label }) => {
  const reduceMotion = useReducedMotion();
  const size = 64;
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.round(ratio * 100);
  const over = ratio > 1;
  const offset = c * (1 - Math.min(Math.max(ratio, 0), 1));

  return (
    <div className="relative flex-shrink-0" role="img" aria-label={`${label} ${pct}%`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted-foreground/15" />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: reduceMotion ? offset : c }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: reduceMotion ? 0 : 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.3 }}
          className={over ? 'stroke-destructive' : 'stroke-jood-gold-500'}
        />
      </svg>
      <span className={cn(
        'absolute inset-0 flex items-center justify-center text-xs font-bold font-mono',
        over ? 'text-destructive' : 'text-foreground',
      )}>
        {pct}%
      </span>
    </div>
  );
};


interface WalletCardProps {
  onNavigate: (tab: string) => void;
}

export const WalletCard: React.FC<WalletCardProps> = ({ onNavigate }) => {
  const { t } = useLanguage();
  const { financialData, loading: finLoading } = useFinancialData();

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

  const fmt = (n: number) =>
    new Intl.NumberFormat('en', { style: 'currency', currency: 'SAR', maximumFractionDigits: 0 }).format(n);


  return (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.4 }}
        >
          <Card className="jood-card h-full">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold font-arabic flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-jood-gold-500" />
                  {t('home.wallet.title')}
                </h3>
                <Button
                  variant="ghost" size="sm"
                  onClick={() => onNavigate('financial')}
                  className="h-7 text-[11px] font-arabic text-muted-foreground hover:text-foreground"
                >
                  {t('home.wallet.details')} <ChevronRight className="w-3 h-3 mr-0.5 rotate-180" />
                </Button>
              </div>

              {finLoading ? (
                <div className="space-y-2 animate-pulse">
                  <div className="h-4 bg-muted/40 rounded w-1/2" />
                  <div className="h-8 bg-muted/40 rounded w-2/3" />
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/30">
                    <div className="h-6 bg-muted/30 rounded" />
                    <div className="h-6 bg-muted/30 rounded" />
                  </div>
                </div>
              ) : (
              <>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] text-muted-foreground font-arabic">{t('home.wallet.balance')}</p>
                  <p className={cn(
                    'text-2xl font-bold font-mono mt-0.5',
                    walletSummary.balance >= 0 ? 'text-jood-ok' : 'text-destructive',
                  )}>
                    <bdi dir="ltr">{fmt(walletSummary.balance)}</bdi>
                  </p>
                </div>
                {walletSummary.income > 0 && (
                  <SpendRing
                    ratio={walletSummary.expenses / walletSummary.income}
                    label={t('home.wallet.expenses')}
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/30">
                <div>
                  <p className="text-[10px] text-muted-foreground font-arabic">{t('home.wallet.income')}</p>
                  <p className="text-sm font-bold font-mono text-jood-teal-500"><bdi dir="ltr">{fmt(walletSummary.income)}</bdi></p>
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground font-arabic">{t('home.wallet.expenses')}</p>
                  <p className="text-sm font-bold font-mono text-jood-gold-500"><bdi dir="ltr">{fmt(walletSummary.expenses)}</bdi></p>
                </div>
              </div>

              {walletSummary.recent && (
                <div className="p-2 rounded-xl bg-muted/30 flex items-center gap-2">
                  <TrendingUp className="w-3.5 h-3.5 text-muted-foreground" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] text-muted-foreground font-arabic">{t('home.wallet.last')}</p>
                    <p className="text-xs font-arabic truncate">{walletSummary.recent.label} · <bdi dir="ltr">{fmt(walletSummary.recent.amount)}</bdi></p>
                  </div>
                </div>
              )}
              </>
              )}
            </CardContent>
          </Card>
        </motion.div>
  );
};

export default WalletCard;
