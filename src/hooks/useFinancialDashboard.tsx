import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { bi } from '@/lib/i18n';

export interface FinancialEntry {
  id: string;
  type: 'income' | 'expense' | 'savings' | 'investment';
  amount: number;
  currency: string;
  category: string;
  label?: string | null;
  description?: string;
  date: string;
  created_at: string;
}

export interface PortfolioHolding {
  id: string;
  asset_type: 'stock' | 'crypto' | 'real_estate';
  symbol?: string;
  quantity?: number;
  avg_price?: number;
  current_price?: number;
  currency: string;
  created_at: string;
  last_updated?: string;
  address?: string;
  property_type?: string;
  sqft?: number;
  purchase_price?: number;
}

export interface Insight {
  type: 'performance' | 'drawdown' | 'allocation' | 'savings';
  symbol: string;
  message: string;
  value: number;
  timeframe: string;
}

interface RefreshPricesResult {
  success: boolean;
  updated_count: number;
  skipped_count: number;
  updated: { id: string; symbol: string; price: number; currency: string }[];
  skipped: { id: string; symbol: string; reason: string }[];
}

export interface SavingsTarget {
  monthly_savings_target: number;
  savings_target_date: string;
}

const AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

const summarizePortfolio = (holdings: PortfolioHolding[]) => {
  const totals: Record<string, number> = {};
  let totalValue = 0;

  for (const holding of holdings) {
    const value = Number(holding.quantity ?? 1) * Number(holding.current_price ?? holding.avg_price ?? 0);
    const kind = holding.asset_type || 'other';
    totals[kind] = (totals[kind] ?? 0) + value;
    totalValue += value;
  }

  const assetAllocation = Object.fromEntries(
    Object.entries(totals).map(([kind, value]) => [kind, totalValue > 0 ? (value / totalValue) * 100 : 0]),
  );

  return { total_value: totalValue, asset_allocation: assetAllocation, holdings_count: holdings.length };
};

export const useFinancialDashboard = () => {
  const { user, session } = useAuth();
  const { lang } = useLanguage();
  const [financialEntries, setFinancialEntries] = useState<FinancialEntry[]>([]);
  const [portfolioHoldings, setPortfolioHoldings] = useState<PortfolioHolding[]>([]);
  const [insights, setInsights] = useState<Insight[]>([]);
  const [news, setNews] = useState<Record<string, any[]>>({});
  const [loading, setLoading] = useState(false);
  const [portfolioSummary, setPortfolioSummary] = useState<any>(null);
  const [savingsTarget, setSavingsTarget] = useState<SavingsTarget | null>(null);
  const [monthlyBudget, setMonthlyBudget] = useState<number>(0);

  // Fetch financial entries
  const fetchFinancialEntries = useCallback(async (range?: string) => {
    if (!user) return;

    try {
      let query = supabase
        .from('financial_data')
        .select('*')
        .eq('user_id', user.id)
        .order('date', { ascending: false });

      if (range) {
        const now = new Date();
        const start = range === '7d'
          ? new Date(now.getTime() - 7 * 86400000)
          : range === '30d'
            ? new Date(now.getTime() - 30 * 86400000)
            : range === 'ytd'
              ? new Date(now.getFullYear(), 0, 1)
              : null;
        if (start) query = query.gte('date', start.toISOString());
      }

      const { data, error } = await query;

      if (error) throw error;
      setFinancialEntries((data ?? []) as FinancialEntry[]);
    } catch (error) {
      console.error('Error fetching financial entries:', error);
    }
  }, [user?.id]);

  // Fetch portfolio holdings
  const fetchPortfolioHoldings = useCallback(async () => {
    if (!user) return;

    try {
      const { data, error } = await supabase
        .from('portfolio_holdings')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      const holdings = (data ?? []) as PortfolioHolding[];
      setPortfolioHoldings(holdings);
      setPortfolioSummary(summarizePortfolio(holdings));
    } catch (error) {
      console.error('Error fetching portfolio holdings:', error);
    }
  }, [user?.id]);

  // Fetch portfolio summary
  const fetchPortfolioSummary = useCallback(async () => {
    setPortfolioSummary(summarizePortfolio(portfolioHoldings));
  }, [portfolioHoldings]);

  // Fetch savings target
  const fetchSavingsTarget = useCallback(async () => {
    if (!user) return;

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('monthly_savings_target, savings_target_date')
        .eq('user_id', user.id)
        .single();

      if (error && error.code !== 'PGRST116') throw error;
      
      if (data) {
        setSavingsTarget({
          monthly_savings_target: data.monthly_savings_target || 0,
          savings_target_date: data.savings_target_date || new Date().toISOString()
        });
      }
    } catch (error) {
      console.error('Error fetching savings target:', error);
    }
  }, [user]);

  // Update savings target
  const updateSavingsTarget = useCallback(async (target: number, targetDate?: string) => {
    if (!user) return;

    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          monthly_savings_target: target,
          savings_target_date: targetDate || new Date().toISOString()
        })
        .eq('user_id', user.id);

      if (error) throw error;
      
      await fetchSavingsTarget();
      toast.success(bi('تم تحديث هدف الادخار', 'Savings target updated'));
    } catch (error) {
      console.error('Error updating savings target:', error);
      toast.error(bi('تعذّر تحديث هدف الادخار', 'Couldn\'t update the savings target'));
      throw error;
    }
  }, [user, fetchSavingsTarget]);

  // Fetch insights
  const fetchInsights = useCallback(async () => {
    if (!user || !session) return;

    try {
      const { data, error } = await supabase.functions.invoke('get-financial-insights', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;
      setInsights(data.insights || []);
    } catch (error) {
      console.error('Error fetching insights:', error);
    }
  }, [user, session]);

  // Fetch news
  const fetchNews = useCallback(async (symbols: string[]) => {
    if (!user || symbols.length === 0) return;

    try {
      const { data, error } = await supabase.functions.invoke('get-financial-news', {
        body: { symbols }
      });

      if (error) throw error;
      setNews(data.news || {});
    } catch (error) {
      console.error('Error fetching news:', error);
    }
  }, [user]);

  // Refresh prices — only the signed-in user's crypto holdings get live quotes;
  // holdings without a reliable price source are reported back as skipped.
  const refreshPrices = useCallback(async () => {
    if (!user) return;
    const ar = lang === 'ar';
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke<RefreshPricesResult>('refresh-prices', {
        method: 'POST',
      });

      if (error) {
        // Non-2xx responses carry a JSON body (rate limit, disabled, …) on error.context.
        const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
        if (body?.error === 'rate_limited') {
          toast.error(ar ? 'وصلت لحد تحديث الأسعار لهذه الساعة' : 'Price refresh limit reached for this hour', {
            description: ar ? 'حاول مرة أخرى في الساعة القادمة.' : 'Try again next hour.',
          });
          return;
        }
        if (body?.error === 'refresh_disabled') {
          toast.info(ar ? 'تحديث الأسعار متوقف مؤقتاً' : 'Price refresh is temporarily unavailable');
          return;
        }
        throw error;
      }

      const updatedCount = data?.updated_count ?? 0;
      const skipped = data?.skipped ?? [];
      const skippedSymbols = [...new Set(skipped.map((s) => s.symbol).filter(Boolean))].join(', ');
      const description = skipped.length > 0
        ? (ar ? `لم تُحدَّث (لا يوجد مصدر سعر موثوق): ${skippedSymbols}` : `Not refreshed (no reliable price source): ${skippedSymbols}`)
        : undefined;

      if (updatedCount > 0) {
        toast.success(
          ar ? `تم تحديث ${updatedCount} من الأصول` : `Refreshed ${updatedCount} holding${updatedCount === 1 ? '' : 's'}`,
          { description },
        );
      } else if (skipped.length > 0) {
        toast.info(ar ? 'لم يُحدَّث أي سعر' : 'No prices were refreshed', { description });
      } else {
        toast.info(ar ? 'لا توجد أسهم أو عملات رقمية للتحديث' : 'No stock or crypto holdings to refresh');
      }
      await fetchPortfolioHoldings();
    } catch (error) {
      console.error('Error refreshing prices:', error);
      toast.error(bi('تعذّر تحديث الأسعار', 'Couldn\'t refresh prices'));
    } finally {
      setLoading(false);
    }
  }, [user, lang, fetchPortfolioHoldings]);

  // Add financial entry
  const addFinancialEntry = useCallback(async (entry: Omit<FinancialEntry, 'id' | 'created_at'>) => {
    if (!user || !session) return;

    try {
      const { data, error } = await supabase.functions.invoke('manage-finance', {
        body: { method: 'POST', body: entry },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;
      
      toast.success(bi('تم حفظ المعاملة', 'Entry saved'));
      await fetchFinancialEntries();
      return data.data;
    } catch (error) {
      console.error('Error adding financial entry:', error);
      toast.error(bi('تعذّر حفظ المعاملة', 'Couldn\'t save the entry'));
      throw error;
    }
  }, [user, session, fetchFinancialEntries]);

  // Update financial entry
  const updateFinancialEntry = useCallback(async (id: string, updates: Partial<FinancialEntry>) => {
    if (!user || !session) return;

    try {
      const { data, error } = await supabase.functions.invoke('manage-finance', {
        body: { method: 'PATCH', body: { id, updates } },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;
      
      toast.success(bi('تم تحديث المعاملة', 'Entry updated'));
      await fetchFinancialEntries();
      return data.data;
    } catch (error) {
      console.error('Error updating financial entry:', error);
      toast.error(bi('تعذّر تحديث المعاملة', 'Couldn\'t update the entry'));
      throw error;
    }
  }, [user, session, fetchFinancialEntries]);

  // Delete financial entry
  const deleteFinancialEntry = useCallback(async (id: string) => {
    if (!user || !session) return;

    try {
      const { error } = await supabase.functions.invoke('manage-finance', {
        body: { method: 'DELETE', body: { id } },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;
      
      toast.success(bi('تم حذف المعاملة', 'Entry deleted'));
      await fetchFinancialEntries();
    } catch (error) {
      console.error('Error deleting financial entry:', error);
      toast.error(bi('تعذّر حذف المعاملة', 'Couldn\'t delete the entry'));
      throw error;
    }
  }, [user, session, fetchFinancialEntries]);

  // Add portfolio holding
  const addPortfolioHolding = useCallback(async (holding: Omit<PortfolioHolding, 'id' | 'created_at'>) => {
    if (!user || !session) return;

    try {
      const { data, error } = await supabase.functions.invoke('manage-portfolio', {
        body: { method: 'POST', body: holding },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;
      
      toast.success(bi('تمت إضافة الأصل', 'Holding added'));
      await fetchPortfolioHoldings();
      return data.data;
    } catch (error) {
      console.error('Error adding portfolio holding:', error);
      toast.error(error.message || 'Failed to add holding');
      throw error;
    }
  }, [user, session, fetchPortfolioHoldings]);

  // Update portfolio holding
  const updatePortfolioHolding = useCallback(async (id: string, updates: Partial<PortfolioHolding>) => {
    if (!user || !session) return;

    try {
      const { data, error } = await supabase.functions.invoke('manage-portfolio', {
        body: { method: 'PATCH', body: { id, updates } },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;
      
      toast.success(bi('تم تحديث الأصل', 'Holding updated'));
      await fetchPortfolioHoldings();
      return data.data;
    } catch (error) {
      console.error('Error updating portfolio holding:', error);
      toast.error(bi('تعذّر تحديث الأصل', 'Couldn\'t update the holding'));
      throw error;
    }
  }, [user, session, fetchPortfolioHoldings]);

  // Delete portfolio holding
  const deletePortfolioHolding = useCallback(async (id: string) => {
    if (!user || !session) return;

    try {
      const { error } = await supabase.functions.invoke('manage-portfolio', {
        body: { method: 'DELETE', body: { id } },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;
      
      toast.success(bi('تم حذف الأصل', 'Holding deleted'));
      await fetchPortfolioHoldings();
    } catch (error) {
      console.error('Error deleting portfolio holding:', error);
      toast.error(bi('تعذّر حذف الأصل', 'Couldn\'t delete the holding'));
      throw error;
    }
  }, [user, session, fetchPortfolioHoldings]);

  // Calculate current month savings progress
  const getCurrentMonthSavings = useCallback(() => {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    
    const monthlyEntries = financialEntries.filter(entry => {
      const entryDate = new Date(entry.date);
      return entryDate >= startOfMonth && entryDate <= now;
    });

    const monthlyIncome = monthlyEntries
      .filter(entry => entry.type === 'income')
      .reduce((sum, entry) => sum + entry.amount, 0);

    const monthlyExpenses = monthlyEntries
      .filter(entry => entry.type === 'expense')
      .reduce((sum, entry) => sum + entry.amount, 0);

    const monthlySavings = monthlyEntries
      .filter(entry => entry.type === 'savings')
      .reduce((sum, entry) => sum + entry.amount, 0);

    const netSavings = monthlyIncome - monthlyExpenses + monthlySavings;
    const target = savingsTarget?.monthly_savings_target || 0;
    const progress = target > 0 ? (netSavings / target) * 100 : 0;

    // Calculate days remaining in month
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const daysRemaining = Math.max(0, Math.ceil((endOfMonth.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
    
    // Calculate daily savings needed
    const remaining = Math.max(0, target - netSavings);
    const dailyNeeded = daysRemaining > 0 ? remaining / daysRemaining : 0;

    return {
      current: netSavings,
      target,
      progress: Math.min(100, progress),
      remaining,
      daysRemaining,
      dailyNeeded,
      monthlyIncome,
      monthlyExpenses,
      monthlySavings
    };
  }, [financialEntries, savingsTarget]);

  // ── Monthly budget ────────────────────────────────────────────────────────
  const fetchMonthlyBudget = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await supabase
        .from('profiles')
        .select('monthly_budget')
        .eq('user_id', user.id)
        .single();
      if (data?.monthly_budget != null) setMonthlyBudget(Number(data.monthly_budget));
    } catch { /* non-fatal */ }
  }, [user]);

  const updateMonthlyBudget = useCallback(async (budget: number) => {
    if (!user) return;
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ monthly_budget: budget })
        .eq('user_id', user.id);
      if (error) throw error;
      setMonthlyBudget(budget);
      toast.success('تم تحديث الميزانية');
    } catch {
      toast.error('فشل تحديث الميزانية');
    }
  }, [user]);

  // ── Analytics helpers ─────────────────────────────────────────────────────
  // Category breakdown for a slice of entries
  const getCategoryBreakdown = useCallback((
    entries: FinancialEntry[],
    type: 'expense' | 'income' = 'expense',
  ) => {
    const filtered = entries.filter(e => e.type === type);
    const map: Record<string, number> = {};
    for (const e of filtered) {
      const cat = e.category?.trim() || 'عام';
      map[cat] = (map[cat] || 0) + Number(e.amount);
    }
    const sorted = Object.entries(map).sort(([, a], [, b]) => b - a);
    if (sorted.length <= 7) return sorted.map(([name, value]) => ({ name, value }));
    const top6 = sorted.slice(0, 6);
    const otherSum = sorted.slice(6).reduce((s, [, v]) => s + v, 0);
    return [...top6.map(([name, value]) => ({ name, value })), { name: 'أخرى', value: otherSum }];
  }, []);

  // Last N months income vs expense
  const getMonthlyFlow = useCallback((months = 6) => {
    const now = new Date();
    return Array.from({ length: months }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1);
      const year = d.getFullYear();
      const month = d.getMonth();
      const slice = financialEntries.filter(e => {
        const ed = new Date(e.date);
        return ed.getFullYear() === year && ed.getMonth() === month;
      });
      return {
        month: AR_MONTHS[month],
        income:  slice.filter(e => e.type === 'income').reduce((s, e) => s + Number(e.amount), 0),
        expense: slice.filter(e => e.type === 'expense').reduce((s, e) => s + Number(e.amount), 0),
        savings: slice.filter(e => e.type === 'savings').reduce((s, e) => s + Number(e.amount), 0),
      };
    });
  }, [financialEntries]);

  // Real period-over-period KPI change (current month vs last month)
  const getPeriodChange = useCallback((type: 'income' | 'expense' | 'savings') => {
    const now = new Date();
    const thisMonth = financialEntries.filter(e => {
      const d = new Date(e.date);
      return e.type === type && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }).reduce((s, e) => s + Number(e.amount), 0);

    const lastMonth = financialEntries.filter(e => {
      const d = new Date(e.date);
      const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return e.type === type && d.getMonth() === lm.getMonth() && d.getFullYear() === lm.getFullYear();
    }).reduce((s, e) => s + Number(e.amount), 0);

    if (lastMonth === 0) return null;
    return ((thisMonth - lastMonth) / lastMonth) * 100;
  }, [financialEntries]);

  // Initial data fetch + realtime subscriptions
  useEffect(() => {
    if (!user || !session) return;

    fetchFinancialEntries();
    fetchPortfolioHoldings();
    fetchInsights();
    fetchSavingsTarget();
    fetchMonthlyBudget();

    // Realtime: financial_data changes (chat add/edit/delete) → re-fetch entries
    const entriesChannel = supabase
      .channel(`fin-entries-rt-${user.id}`)
      .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'financial_data', filter: `user_id=eq.${user.id}` }, () => {
        fetchFinancialEntries();
        fetchInsights();
      })
      .subscribe();

    // Realtime: portfolio_holdings changes (chat edit/delete) → re-fetch holdings
    const holdingsChannel = supabase
      .channel(`fin-holdings-rt-${user.id}`)
      .on('postgres_changes' as any, { event: '*', schema: 'public', table: 'portfolio_holdings', filter: `user_id=eq.${user.id}` }, () => {
        fetchPortfolioHoldings();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(entriesChannel);
      supabase.removeChannel(holdingsChannel);
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch news when holdings change
  useEffect(() => {
    const symbols = portfolioHoldings
      .filter(h => h.symbol && h.asset_type !== 'real_estate')
      .map(h => h.symbol!)
      .slice(0, 10); // Limit to prevent API overload

    if (symbols.length > 0) {
      fetchNews(symbols);
    }
  }, [portfolioHoldings, fetchNews]);

  return {
    // Data
    financialEntries,
    portfolioHoldings,
    portfolioSummary,
    insights,
    news,
    loading,
    savingsTarget,
    monthlyBudget,

    // Financial entries CRUD
    addFinancialEntry,
    updateFinancialEntry,
    deleteFinancialEntry,
    fetchFinancialEntries,

    // Portfolio holdings CRUD
    addPortfolioHolding,
    updatePortfolioHolding,
    deletePortfolioHolding,
    fetchPortfolioHoldings,

    // Savings target
    updateSavingsTarget,
    fetchSavingsTarget,
    getCurrentMonthSavings,

    // Budget
    updateMonthlyBudget,
    fetchMonthlyBudget,

    // Analytics
    getCategoryBreakdown,
    getMonthlyFlow,
    getPeriodChange,

    // Utilities
    refreshPrices,
    fetchInsights,
    fetchNews
  };
};
