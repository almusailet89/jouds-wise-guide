import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Stagger, staggerItem } from '@/components/ui/glass';
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PortfolioHolding } from '@/hooks/useFinancialDashboard';
import { Trash2, TrendingUp, TrendingDown } from 'lucide-react';
import { useLanguage } from '@/hooks/useLanguage';

interface PortfolioTableProps {
  holdings: PortfolioHolding[];
  onDelete: (id: string) => Promise<void>;
}

export const PortfolioTable: React.FC<PortfolioTableProps> = ({ holdings, onDelete }) => {
  const { t, tg, lang, dir } = useLanguage();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (id: string) => {
    if (confirm(t('port.delete.confirm'))) {
      setDeletingId(id);
      try {
        await onDelete(id);
      } catch (error) {
        console.error('Error deleting holding:', error);
      } finally {
        setDeletingId(null);
      }
    }
  };

  const getAssetIcon = (assetType: string) => {
    switch (assetType) {
      case 'stock':       return '📈';
      case 'crypto':      return '₿';
      case 'real_estate': return '🏠';
      default:            return '📊';
    }
  };

  const getAssetTypeLabel = (assetType: string) => {
    const key = `port.type.${assetType}`;
    const translated = t(key);
    // Fallback: humanise the raw value if key not found
    return translated !== key ? translated : assetType.replace('_', ' ');
  };

  const formatCurrency = (amount: number, currency: string) => {
    return `${amount.toLocaleString('en')} ${currency}`;
  };

  const calculatePnL = (holding: PortfolioHolding) => {
    const currentPrice = holding.current_price || holding.avg_price || 0;
    const buyPrice = holding.avg_price || 0;
    const quantity = holding.quantity || 1;
    const pnl = (currentPrice - buyPrice) * quantity;
    const pnlPercent = buyPrice > 0 ? ((currentPrice - buyPrice) / buyPrice) * 100 : 0;
    return { pnl, pnlPercent };
  };

  const dtLocale = lang === 'ar' ? 'ar-SA' : 'en-US';

  const COLS = 'md:grid-cols-[1.5fr_0.8fr_0.7fr_1fr_1.1fr_1.2fr_auto]';

  if (holdings.length === 0) {
    return (
      <div className="glass-card flex flex-col items-center gap-2 py-10 text-muted-foreground" dir={dir}>
        <TrendingUp className="h-12 w-12 opacity-50" />
        <p className="font-medium font-arabic">{t('port.empty.title')}</p>
        <p className="text-sm font-arabic">{tg('port.empty.hint')}</p>
      </div>
    );
  }

  return (
    <div dir={dir} className="space-y-2">
      {/* Column labels (desktop) */}
      <div className={`hidden md:grid ${COLS} gap-3 px-4 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground font-arabic`}>
        <span>{t('port.col.asset')}</span>
        <span>{t('port.col.type')}</span>
        <span>{t('port.col.qty')}</span>
        <span>{t('port.col.buy')}</span>
        <span>{t('port.col.current')}</span>
        <span>{t('port.col.pl')}</span>
        <span className="w-9" />
      </div>

      <Stagger className="space-y-2">
        {holdings.map((holding) => {
          const { pnl, pnlPercent } = calculatePnL(holding);
          const isPositive = pnl >= 0;
          const moved = !!holding.current_price && holding.current_price !== holding.avg_price;
          const pnlTone = isPositive
            ? 'text-emerald-600 dark:text-emerald-300'
            : 'text-rose-600 dark:text-rose-300';

          return (
            <motion.div
              key={holding.id}
              variants={staggerItem}
              whileHover={{ y: -3 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              className={`glass-row relative grid grid-cols-2 ${COLS} items-center gap-x-3 gap-y-2 px-4 py-3.5 overflow-hidden`}
            >
              {/* P&L accent edge */}
              <span
                aria-hidden
                className={`absolute inset-y-2 start-0 w-[3px] rounded-full ${isPositive ? 'bg-emerald-400 shadow-[0_0_12px_rgb(52_211_153)]' : 'bg-rose-400 shadow-[0_0_12px_rgb(251_113_133)]'}`}
              />

              <div className="col-span-2 md:col-span-1 flex items-center gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-foreground/10 bg-foreground/5 text-base">
                  {getAssetIcon(holding.asset_type)}
                </span>
                <div className="min-w-0">
                  <div className="truncate font-semibold text-foreground">{holding.symbol || holding.address || 'Unknown'}</div>
                  {holding.property_type && (
                    <div className="truncate text-xs text-muted-foreground font-arabic">{holding.property_type}</div>
                  )}
                </div>
              </div>

              <div>
                <Badge variant="outline" className="font-arabic capitalize">{getAssetTypeLabel(holding.asset_type)}</Badge>
              </div>

              <div className="text-sm tabular text-foreground/90">
                <span className="md:hidden text-[10px] text-muted-foreground block">{t('port.col.qty')}</span>
                {holding.asset_type === 'real_estate' ? t('port.property') : (holding.quantity || 0).toLocaleString('en')}
              </div>

              <div className="text-sm tabular text-foreground/90">
                <span className="md:hidden text-[10px] text-muted-foreground block">{t('port.col.buy')}</span>
                <bdi dir="ltr">{formatCurrency(holding.avg_price || 0, holding.currency)}</bdi>
              </div>

              <div className="text-sm tabular text-foreground flex items-center gap-1.5">
                <div>
                  <span className="md:hidden text-[10px] text-muted-foreground block">{t('port.col.current')}</span>
                  <bdi dir="ltr">{formatCurrency(holding.current_price || holding.avg_price || 0, holding.currency)}</bdi>
                </div>
                {moved && (isPositive
                  ? <TrendingUp className={`w-3.5 h-3.5 ${pnlTone}`} />
                  : <TrendingDown className={`w-3.5 h-3.5 ${pnlTone}`} />)}
              </div>

              <div className="flex items-center gap-2">
                <div>
                  <span className="md:hidden text-[10px] text-muted-foreground block">{t('port.col.pl')}</span>
                  <div className={`text-sm font-semibold tabular ${pnlTone}`}>
                    <bdi dir="ltr">{isPositive ? '+' : ''}{formatCurrency(Math.round(pnl), holding.currency)}</bdi>
                  </div>
                </div>
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular ${isPositive ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'}`}>
                  <bdi dir="ltr">{isPositive ? '+' : ''}{pnlPercent.toFixed(1)}%</bdi>
                </span>
              </div>

              <div className="justify-self-end">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDelete(holding.id)}
                  disabled={deletingId === holding.id}
                  aria-label={t('port.col.actions')}
                  className="h-9 w-9 p-0 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </motion.div>
          );
        })}
      </Stagger>
    </div>
  );
};
