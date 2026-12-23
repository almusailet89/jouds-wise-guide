-- AI provider keys entered from the admin screen. Stored encrypted in Supabase Vault.
-- Only the service role (edge functions) can read or write them; no browser ever can.
create or replace function public.set_provider_key(p_provider text, p_key text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_name text := 'provider_key_' || p_provider; v_id uuid;
begin
  if p_provider not in ('openai', 'gemini') then raise exception 'unknown provider'; end if;
  select id into v_id from vault.secrets where name = v_name;
  if v_id is null then perform vault.create_secret(p_key, v_name);
  else perform vault.update_secret(v_id, p_key);
  end if;
end $$;

create or replace function public.get_provider_key(p_provider text)
returns text language sql security definer set search_path = '' stable as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'provider_key_' || p_provider
$$;

revoke all on function public.set_provider_key(text, text) from public, anon, authenticated;
revoke all on function public.get_provider_key(text) from public, anon, authenticated;
grant execute on function public.set_provider_key(text, text) to service_role;
grant execute on function public.get_provider_key(text) to service_role;
