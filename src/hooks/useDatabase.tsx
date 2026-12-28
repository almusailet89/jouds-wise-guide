import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { useToast } from './use-toast';
import { bi } from '@/lib/i18n';
import { FINANCE_ENABLED } from '@/lib/featureScope';

// Database types based on our schema
export interface Profile {
  id: string;
  user_id: string;
  display_name: string | null;
  gender: 'male' | 'female' | null;
  interests: string[] | null;
  income: number;
  base_currency: string;
  risk_profile: string;
  created_at: string;
  updated_at: string;
}

export interface FinancialData {
  id: string;
  user_id: string;
  type: 'income' | 'expense' | 'investment' | 'savings';
  amount: number;
  currency: string;
  label: string;
  note: string | null;
  category: string | null;
  created_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  priority: 'low' | 'medium' | 'high';
  category: string;
  due_date: string | null;
  completed_at: string | null;
  parent_task_id: string | null;
  estimated_hours: number | null;
  depends_on: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventRow {
  id: string; user_id: string; title: string; description: string | null;
  // Wave-3 columns (nullable — legacy table already had start_at/end_at)
  starts_at: string | null; ends_at: string | null;
  // Legacy columns (now nullable after migration)
  start_at: string | null; end_at: string | null;
  all_day: boolean | null;
  category: string | null; color: string | null; location: string | null;
  recurrence: string | null; hijri_anchor: boolean;
  reminder_min: number | null; prayer_linked: string | null;
  source: string | null; completed_at: string | null; created_at: string;
}

export interface MoodLog {
  id: string;
  user_id: string;
  mood_score: number;
  mood_label: string | null;
  note: string | null;
  created_at: string;
}

export interface PortfolioHolding {
  id: string;
  user_id: string;
  symbol: string;
  market: string;
  quantity: number;
  avg_price: number;
  currency: string;
  is_crypto: boolean;
  created_at: string;
  updated_at: string;
}

export const useProfile = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user) {
      fetchProfile();
    }
  }, [user]);

  const fetchProfile = async () => {
    if (!user) return;
    
    setLoading(true);
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', user.id)
      .single();

    if (error && error.code !== 'PGRST116') {
      toast({
        title: bi('تعذّر تحميل ملفك الشخصي', 'Couldn\'t load your profile'),
        description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'),
        variant: "destructive",
      });
    }
    
    setProfile(data);
    setLoading(false);
  };

  const updateProfile = async (updates: Partial<Profile>) => {
    if (!user) return;

    const { error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('user_id', user.id);

    if (error) {
      toast({
        title: bi('تعذّر حفظ ملفك الشخصي', 'Couldn\'t save your profile'),
        description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'),
        variant: "destructive",
      });
    } else {
      fetchProfile();
      toast({
        title: bi('تم حفظ ملفك الشخصي', 'Profile saved'),
        description: bi('تم تحديث بياناتك.', 'Your details are up to date.'),
      });
    }
  };

  return { profile, loading, updateProfile, refetch: fetchProfile };
};

export const useFinancialData = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [financialData, setFinancialData] = useState<FinancialData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Finance is parked (src/lib/featureScope.ts): no fetch, no realtime channel.
    if (!FINANCE_ENABLED || !user) { setLoading(false); return; }
    fetchFinancialData();
    // Realtime: financial_data changes via chat → FinanceExtras + HomeOverview update instantly
    const channel = (supabase as any)
      .channel(`fin-data-rt-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'financial_data', filter: `user_id=eq.${user.id}` }, () => fetchFinancialData())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id]);

  const fetchFinancialData = async () => {
    if (!user) return;
    
    setLoading(true);
    const { data, error } = await supabase
      .from('financial_data')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      toast({
        title: bi('تعذّر تحميل بياناتك المالية', 'Couldn\'t load your financial data'),
        description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'),
        variant: "destructive",
      });
    }
    
    setFinancialData((data || []) as FinancialData[]);
    setLoading(false);
  };

  const addFinancialEntry = async (entry: Omit<FinancialData, 'id' | 'user_id' | 'created_at'>) => {
    if (!user) return;

    const { error } = await supabase
      .from('financial_data')
      .insert({ ...entry, user_id: user.id });

    if (error) {
      toast({
        title: bi('تعذّر حفظ المعاملة', 'Couldn\'t save the entry'),
        description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'),
        variant: "destructive",
      });
    } else {
      fetchFinancialData();
      toast({
        title: bi('تمت إضافة المعاملة', bi('تمت إضافة المعاملة', 'Entry added')),
        description: bi('ستظهر في محفظتك والسجل المالي.', 'It now shows in your wallet and ledger.'),
      });
    }
  };

  return { financialData, loading, addFinancialEntry, refetch: fetchFinancialData };
};

export const useTasks = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    fetchTasks();

    const channel = supabase
      .channel(`tasks-rt-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `user_id=eq.${user.id}` }, () => {
        fetchTasks();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user?.id]);

  const fetchTasks = async () => {
    if (!user) return;
    
    setLoading(true);
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      toast({
        title: bi('تعذّر تحميل المهام', 'Couldn\'t load tasks'),
        description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'),
        variant: "destructive",
      });
    }
    
    setTasks((data || []) as Task[]);
    setLoading(false);
  };

  const addTask = async (task: Omit<Task, 'id' | 'user_id' | 'created_at' | 'updated_at'>) => {
    if (!user) return;

    const { error } = await supabase
      .from('tasks')
      .insert({ ...task, user_id: user.id });

    if (error) {
      toast({
        title: bi('تعذّر إضافة المهمة', 'Couldn\'t add the task'),
        description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'),
        variant: "destructive",
      });
    } else {
      fetchTasks();
      toast({
        title: bi('تمت إضافة المهمة', bi('تمت إضافة المهمة', 'Task added')),
        description: bi('تجدها في تخطيطي.', 'You\'ll find it in Planning.'),
      });
    }
  };

  const updateTask = async (id: string, updates: Partial<Task>): Promise<boolean> => {
    if (!user) return false;

    const { error } = await supabase
      .from('tasks')
      .update(updates)
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) {
      toast({
        title: bi('تعذّر تحديث المهمة', 'Couldn\'t update the task'),
        description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'),
        variant: "destructive",
      });
    } else {
      fetchTasks();
    }
    return !error;
  };

  const deleteTask = async (id: string) => {
    if (!user) return;
    const { error } = await supabase
      .from('tasks')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);
    if (error) {
      toast({ title: bi('تعذّر حذف المهمة', 'Couldn\'t delete the task'), description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'), variant: "destructive" });
    } else {
      fetchTasks();
    }
  };

  return { tasks, loading, addTask, updateTask, deleteTask, refetch: fetchTasks };
};

export const useEvents = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    fetchEvents();

    const channel = supabase
      .channel(`events-rt-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `user_id=eq.${user.id}` }, () => {
        fetchEvents();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user?.id]);

  const fetchEvents = async () => {
    if (!user) return;

    setLoading(true);
    const { data, error } = await supabase
      .from('events')
      .select('*')
      .eq('user_id', user.id)
      .order('starts_at');

    if (error) {
      toast({
        title: bi('تعذّر تحميل المواعيد', 'Couldn\'t load events'),
        description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'),
        variant: "destructive",
      });
    }

    setEvents((data || []) as EventRow[]);
    setLoading(false);
  };

  const addEvent = async (event: Omit<EventRow, 'id' | 'user_id' | 'created_at'>) => {
    if (!user) return;

    const { error } = await supabase
      .from('events')
      .insert({ ...event, user_id: user.id });

    if (error) {
      toast({
        title: bi('تعذّر إضافة الموعد', 'Couldn\'t add the event'),
        description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'),
        variant: "destructive",
      });
    } else {
      fetchEvents();
    }
  };

  const updateEvent = async (id: string, updates: Partial<EventRow>): Promise<boolean> => {
    if (!user) return false;

    const { error } = await supabase
      .from('events')
      .update(updates)
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) {
      toast({ title: bi('تعذّر تحديث الموعد', 'Couldn\'t update the event'), description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'), variant: "destructive" });
    } else {
      fetchEvents();
    }
    return !error;
  };

  const deleteEvent = async (id: string): Promise<boolean> => {
    if (!user) return false;
    const { error } = await supabase
      .from('events')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);
    if (error) {
      toast({ title: bi('تعذّر حذف الموعد', 'Couldn\'t delete the event'), description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'), variant: "destructive" });
    } else {
      fetchEvents();
    }
    return !error;
  };

  return { events, loading, addEvent, updateEvent, deleteEvent, refetch: fetchEvents };
};

export const useMoodLogs = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [moodLogs, setMoodLogs] = useState<MoodLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user) {
      fetchMoodLogs();
    }
  }, [user]);

  const fetchMoodLogs = async () => {
    if (!user) return;
    
    setLoading(true);
    const { data, error } = await supabase
      .from('mood_logs')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      toast({
        title: bi('تعذّر تحميل سجل المزاج', 'Couldn\'t load mood logs'),
        description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'),
        variant: "destructive",
      });
    }
    
    setMoodLogs(data || []);
    setLoading(false);
  };

  const addMoodLog = async (mood: Omit<MoodLog, 'id' | 'user_id' | 'created_at'>) => {
    if (!user) return;

    const { error } = await supabase
      .from('mood_logs')
      .insert({ ...mood, user_id: user.id });

    if (error) {
      toast({
        title: bi('تعذّر حفظ مزاجك', 'Couldn\'t save your mood'),
        description: bi('حاول مرة أخرى بعد قليل.', 'Please try again in a moment.'),
        variant: "destructive",
      });
    } else {
      fetchMoodLogs();
      toast({
        title: bi('تم تسجيل مزاجك', 'Mood saved'),
        description: bi('شكراً لمشاركتك.', 'Thanks for checking in.'),
      });
    }
  };

  return { moodLogs, loading, addMoodLog, refetch: fetchMoodLogs };
};

// ─── Goals ────────────────────────────────────────────────────────────────────
export interface Goal {
  id: string;
  user_id: string;
  title: string;
  target_amount: number;
  saved_amount: number;
  target_date: string | null;
  status: 'active' | 'completed' | 'cancelled';
  icon: string | null;
  color: string | null;
  created_at: string;
  updated_at: string;
}

export const useGoals = () => {
  const { user } = useAuth();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchGoals = async () => {
    if (!user) return;
    setLoading(true);
    const { data } = await (supabase as any)
      .from('goals')
      .select('*')
      .eq('user_id', user.id)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false });
    setGoals(data ?? []);
    setLoading(false);
  };

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    fetchGoals();

    // Realtime — goals added/updated via chat appear instantly
    const channel = (supabase as any)
      .channel(`goals-rt-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'goals', filter: `user_id=eq.${user.id}` }, () => fetchGoals())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id]);

  const addGoal = async (goal: Pick<Goal, 'title' | 'target_amount' | 'saved_amount' | 'target_date'>) => {
    if (!user) return;
    await (supabase as any).from('goals').insert({ ...goal, user_id: user.id, status: 'active' });
    fetchGoals();
  };

  const updateGoal = async (id: string, updates: Partial<Goal>) => {
    if (!user) return;
    await (supabase as any).from('goals').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id);
    fetchGoals();
  };

  const deleteGoal = async (id: string) => {
    if (!user) return;
    await (supabase as any).from('goals').update({ status: 'cancelled' }).eq('id', id);
    fetchGoals();
  };

  return { goals, loading, addGoal, updateGoal, deleteGoal, refetch: fetchGoals };
};