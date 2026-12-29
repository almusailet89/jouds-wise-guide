-- 1. Tickets and discount codes could never be saved: both keys pointed at profiles.id,
--    but the app writes the auth user id. Deleting an account now removes its tickets.
alter table public.support_tickets drop constraint if exists support_tickets_user_id_fkey;
alter table public.support_tickets add constraint support_tickets_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.discount_codes drop constraint if exists discount_codes_created_by_fkey;
alter table public.discount_codes add constraint discount_codes_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;

-- 2. The live tables were missing the limits written in 20260919000000.
alter table public.support_tickets drop constraint if exists support_tickets_subject_check;
alter table public.support_tickets add constraint support_tickets_subject_check
  check (length(trim(subject)) between 1 and 250);
alter table public.support_messages drop constraint if exists support_messages_content_check;
alter table public.support_messages add constraint support_messages_content_check
  check (length(trim(content)) between 1 and 10000);
alter table public.discount_codes drop constraint if exists discount_codes_check;
alter table public.discount_codes add constraint discount_codes_check
  check (value > 0 and (type <> 'percent' or value <= 100));

create index if not exists support_tickets_user on public.support_tickets(user_id);
create index if not exists support_messages_ticket on public.support_messages(ticket_id, created_at);

-- 3. A user could write a message marked as an admin reply. Admins keep their own policy.
drop policy if exists "Users can create own tickets" on public.support_tickets;
drop policy if exists tickets_create on public.support_tickets;
create policy tickets_create on public.support_tickets for insert to authenticated
  with check (user_id = auth.uid() and status = 'open');

drop policy if exists "Users can insert messages on own tickets" on public.support_messages;
drop policy if exists messages_create on public.support_messages;
create policy messages_create on public.support_messages for insert to authenticated
  with check (
    (sender_role = 'user' and exists (select 1 from public.support_tickets t
      where t.id = ticket_id and t.user_id = auth.uid()))
    or (sender_role = 'admin' and public.has_role(auth.uid(), 'admin'))
  );

-- 4. Save the ticket and its first message together, so a ticket is never left empty.
create or replace function public.create_support_ticket(p_subject text, p_message text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.support_tickets (user_id, subject)
    values (auth.uid(), trim(p_subject)) returning id into v_id;
  insert into public.support_messages (ticket_id, sender_role, content)
    values (v_id, 'user', trim(p_message));
  return v_id;
end $$;
revoke all on function public.create_support_ticket(text, text) from public, anon;
grant execute on function public.create_support_ticket(text, text) to authenticated;

-- 5. A new message moves its ticket to the top, and a user reply reopens a resolved one.
create or replace function public.touch_ticket_on_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.support_tickets
    set updated_at = now(),
        status = case when new.sender_role = 'user' and status = 'resolved' then 'open' else status end
    where id = new.ticket_id;
  return new;
end $$;
revoke all on function public.touch_ticket_on_message() from public, anon, authenticated;
drop trigger if exists support_messages_touch_ticket on public.support_messages;
create trigger support_messages_touch_ticket after insert on public.support_messages
  for each row execute function public.touch_ticket_on_message();

-- 6. Conversations for the admin page: chats that hold at least one message.
create or replace function public.count_conversations()
returns bigint language sql stable security definer set search_path = '' as $$
  select count(distinct session_id) from public.chat_messages
$$;
revoke all on function public.count_conversations() from public, anon, authenticated;
grant execute on function public.count_conversations() to service_role;
