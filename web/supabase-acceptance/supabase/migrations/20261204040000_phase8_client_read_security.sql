
-- Phase 8 Client workspace additions.
-- Preserve existing records and RPC signatures.

alter table public.inquiries
  add column if not exists manager_response text;

-- Only anonymous visitors and authenticated Clients may submit inquiries.
create or replace function public.submit_inquiry(
  p_full_name text,
  p_email text,
  p_contact_number text,
  p_event_type text,
  p_message text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_id bigint;
begin
  if v_user_id is not null then
    select public.normalize_canonical_role(role)
    into v_role
    from public.profiles
    where id = v_user_id;

    if v_role is distinct from 'client' then
      raise exception 'Only Clients or public submissions may create inquiries';
    end if;
  end if;

  if p_full_name is null or length(btrim(p_full_name)) < 2 or length(p_full_name) > 100 then
    raise exception 'Enter a valid full name';
  end if;

  if p_email is null or length(btrim(p_email)) > 254
     or btrim(p_email) !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address';
  end if;

  if p_contact_number is not null and length(p_contact_number) > 30 then
    raise exception 'Contact number is too long';
  end if;

  if p_event_type is not null and length(p_event_type) > 100 then
    raise exception 'Event type is too long';
  end if;

  if p_message is null or length(btrim(p_message)) < 10 or length(p_message) > 3000 then
    raise exception 'Enter an inquiry message between 10 and 3000 characters';
  end if;

  insert into public.inquiries (
    submitter_user_id, full_name, email, contact_number, event_type, message, status
  ) values (
    v_user_id,
    btrim(p_full_name),
    lower(btrim(p_email)),
    nullif(btrim(coalesce(p_contact_number, '')), ''),
    nullif(btrim(coalesce(p_event_type, '')), ''),
    btrim(p_message),
    'New'
  )
  returning id into v_id;

  insert into public.inquiry_status_history (
    inquiry_id, actor_id, previous_status, new_status, reason
  ) values (
    v_id, v_user_id, null, 'New', 'Inquiry submitted'
  );

  return v_id;
end;
$$;

revoke all on function public.submit_inquiry(text, text, text, text, text)
  from public, anon, authenticated;

grant execute on function public.submit_inquiry(text, text, text, text, text)
  to anon, authenticated;


-- Store the official Manager response separately from private internal notes.
create or replace function public.manager_reply_inquiry(
  p_inquiry_id bigint,
  p_status text,
  p_response text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_previous text;
begin
  if v_actor is null or not public.is_manager() then
    raise exception 'Manager authorization required';
  end if;

  if p_status not in ('New', 'In Progress', 'Responded', 'Closed') then
    raise exception 'Invalid inquiry status';
  end if;

  if p_response is not null and length(p_response) > 3000 then
    raise exception 'Manager response is too long';
  end if;

  select status
  into v_previous
  from public.inquiries
  where id = p_inquiry_id
  for update;

  if not found then
    raise exception 'Inquiry not found';
  end if;

  update public.inquiries
  set status = p_status,
      manager_response = nullif(btrim(coalesce(p_response, '')), ''),
      updated_at = now()
  where id = p_inquiry_id;

  if v_previous is distinct from p_status then
    insert into public.inquiry_status_history (
      inquiry_id, actor_id, previous_status, new_status, reason
    ) values (
      p_inquiry_id,
      v_actor,
      v_previous,
      p_status,
      nullif(btrim(coalesce(p_reason, '')), '')
    );
  end if;
end;
$$;

revoke all on function public.manager_reply_inquiry(bigint, text, text, text)
  from public, anon, authenticated;

grant execute on function public.manager_reply_inquiry(bigint, text, text, text)
  to authenticated;


-- Clients can read their own payment audit records.
-- Administrators retain audit oversight; Managers retain operational access.
drop policy if exists "payment audit readable by administrator or manager"
  on public.reservation_payment_audit;

drop policy if exists "payment audit readable by owner administrator or manager"
  on public.reservation_payment_audit;

drop policy if exists "payment audit readable by owner or manager"
  on public.reservation_payment_audit;

create policy "payment audit readable by owner administrator or manager"
on public.reservation_payment_audit
for select
to authenticated
using (
  public.is_administrator()
  or public.is_manager()
  or exists (
    select 1
    from public.reservations r
    where r.id = reservation_payment_audit.reservation_id
      and r.user_id = auth.uid()
  )
);
