-- 1) seed_default_memories: a signed-in user could seed rows into another user's memories. Add owner check + fixed search_path.
CREATE OR REPLACE FUNCTION public.seed_default_memories(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_category TEXT;
  v_categories TEXT[] := ARRAY['identity','work','family','financial','health','religion','routine','goals','interests','relationships','preferences','pain_points'];
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'NOT_OWNER' USING ERRCODE = 'P0001';
  END IF;
  FOREACH v_category IN ARRAY v_categories LOOP
    INSERT INTO user_memories (user_id, kind, category, content, importance, confidence, is_template, active)
    SELECT p_user_id, 'fact', v_category, '(لم تُملأ بعد)', 0.0, 0.0, true, true
    WHERE NOT EXISTS (
      SELECT 1 FROM user_memories
      WHERE user_id = p_user_id AND category = v_category AND is_template = true
    );
  END LOOP;
END;
$function$;

-- 2) trigger_price_alerts: a signed-in user could create alert rows for another user. Add owner check.
CREATE OR REPLACE FUNCTION public.trigger_price_alerts(_user_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  cnt int := 0;
  r record;
begin
  if auth.uid() is not null and auth.uid() <> _user_id then
    raise exception 'NOT_OWNER' using errcode = 'P0001';
  end if;
  for r in
    select pa.id as alert_id, ph.id as holding_id, pa.user_id, pa.symbol, pa.threshold, pa.direction, ph.current_price
    from public.price_alerts pa
    left join public.portfolio_holdings ph on ph.user_id = pa.user_id and ph.symbol = pa.symbol
    where pa.active = true and pa.user_id = _user_id
  loop
    if (case when r.direction = 'above' then r.current_price >= r.threshold else r.current_price <= r.threshold end) then
      insert into public.alerts(user_id, holding_id, symbol, price, direction)
      values (r.user_id, r.holding_id, r.symbol, coalesce(r.current_price, r.threshold), r.direction);
      cnt := cnt + 1;
    end if;
  end loop;
  return cnt;
end;
$function$;

-- 3) Trigger-only functions should not be callable through the API (triggers still fire).
REVOKE EXECUTE ON FUNCTION public.check_max_holdings() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user_role() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_profiles_seed_memories() FROM PUBLIC, anon, authenticated;

-- 4) Fix mutable search_path on the remaining functions.
ALTER FUNCTION public.record_savings_contribution(uuid, numeric, uuid, text) SET search_path = public;
ALTER FUNCTION public.reset_dev_data() SET search_path = public;
ALTER FUNCTION public.reset_dev_data_seed(numeric) SET search_path = public;
ALTER FUNCTION public.find_event_conflicts(uuid, timestamptz, timestamptz) SET search_path = public;
ALTER FUNCTION public.tg_user_memories_updated_at() SET search_path = public;
ALTER FUNCTION public.trg_profiles_seed_memories() SET search_path = public;
ALTER FUNCTION public.tg_goals_updated_at() SET search_path = public;
ALTER FUNCTION public.get_db_size_mb() SET search_path = public;
ALTER FUNCTION public.touch_updated_at() SET search_path = public;

-- 5) Dev reset functions wipe every user's data; make sure no API role can ever call them.
REVOKE EXECUTE ON FUNCTION public.reset_dev_data() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reset_dev_data_seed(numeric) FROM PUBLIC, anon, authenticated;
