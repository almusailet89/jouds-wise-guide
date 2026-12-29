import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

/** Loads one section of the admin-stats function. The reply is keyed by the action's name. */
export function useAdminAction<T>(action: 'usage_report' | 'payments') {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    setFailed(false);
    const { data: reply, error } = await supabase.functions.invoke('admin-stats', { body: { action } });
    if (error || !reply?.[action]) setFailed(true);
    else setData(reply[action]);
  }, [action]);

  useEffect(() => { reload(); }, [reload]);
  return { data, failed, reload };
}
