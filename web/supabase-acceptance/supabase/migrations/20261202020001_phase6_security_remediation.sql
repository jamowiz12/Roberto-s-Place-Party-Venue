-- Phase 6 security remediation.
-- Adds role checks, row locks, date-level approval serialization, and inquiry isolation.

-- Restrict inquiry reads to owner or Manager; Administrator has no Manager inquiry operations.
drop policy if exists "inquiries submitter manager or administrator read" on public.inquiries;
create policy "inquiries submitter or manager read"
on public.inquiries for select to authenticated
using (
  submitter_user_id = auth.uid()
  or public.is_manager()
);

drop policy if exists "inquiry history manager administrator or owner read" on public.inquiry_status_history;
create policy "inquiry history manager or owner read"
on public.inquiry_status_history for select to authenticated
using (
  public.is_manager()
  or exists (
    select 1 from public.inquiries i
    where i.id = inquiry_status_history.inquiry_id
      and i.submitter_user_id = auth.uid()
  )
);

-- Conflict review is Manager-only.
create or replace function public.manager_reservation_conflicts(p_reservation_id bigint)
returns table(reservation_id bigint, event_date date, event_time text, expected_end_time text)
language sql
stable
security definer
set search_path = ''
as $$
  select r2.id,r2.event_date,r2.event_time,r2.expected_end_time
  from public.reservations r1
  join public.reservations r2
    on r2.event_date=r1.event_date
   and r2.status='approved'
   and r2.id<>r1.id
  where public.is_manager()
    and r1.id=p_reservation_id
    and r1.event_time is not null
    and r1.expected_end_time is not null
    and r2.event_time is not null
    and r2.expected_end_time is not null
    and r1.event_time < r2.expected_end_time
    and r2.event_time < r1.expected_end_time;
$$;

revoke all on function public.manager_reservation_conflicts(bigint) from public, anon, authenticated;
grant execute on function public.manager_reservation_conflicts(bigint) to authenticated;

-- Manager-only atomic scheduling and conflict protection.
drop function if exists public.manage_reservation_status(bigint,text,text,text);
create or replace function public.manage_reservation_status(
  p_reservation_id bigint,
  p_status text,
  p_reason text,
  p_expected_end_time text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_previous text;
  v_event_date date;
  v_start text;
  v_end text;
  v_conflict_count integer;
begin
  if v_actor is null or not public.is_manager() then
    raise exception 'Manager authorization required';
  end if;
  if p_status not in ('pending','approved','rejected') then
    raise exception 'Invalid reservation status';
  end if;

  select status,event_date,event_time
  into v_previous,v_event_date,v_start
  from public.reservations
  where id=p_reservation_id
  for update;

  if not found then
    raise exception 'Reservation not found';
  end if;

  -- Only pending requests may enter approval/rejection workflows.
  if v_previous <> 'pending' then
    raise exception 'Reservation has already been reviewed';
  end if;

  if p_status='rejected' then
    if length(btrim(coalesce(p_reason,'')))<3 then
      raise exception 'A rejection reason is required';
    end if;

    update public.reservations
    set status='rejected'
    where id=p_reservation_id;
  elsif p_status='approved' then
    if v_event_date is null then
      raise exception 'Event date is required';
    end if;

    -- Serialize all approval decisions for the same date in this transaction.
    perform pg_advisory_xact_lock(hashtextextended(v_event_date::text,0));

    v_end := p_expected_end_time;
    if v_end is null or v_end !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'A valid expected end time is required';
    end if;
    if v_start is null or v_end <= v_start then
      raise exception 'Expected end time must be after start time';
    end if;

    select count(*) into v_conflict_count
    from public.reservations r
    where r.event_date=v_event_date
      and r.status='approved'
      and r.id<>p_reservation_id
      and r.expected_end_time is not null
      and r.event_time is not null
      and v_start < r.expected_end_time
      and r.event_time < v_end;

    if v_conflict_count>0 then
      raise exception 'Scheduling conflict: approved event overlap requires Manager review';
    end if;

    update public.reservations
    set status='approved',
        expected_end_time=v_end,
        scheduling_confirmed_at=now(),
        scheduling_confirmed_by=v_actor
    where id=p_reservation_id
      and status='pending';

    if not found then
      raise exception 'Reservation status changed concurrently';
    end if;
  else
    raise exception 'Pending status cannot be selected as a decision';
  end if;

  insert into public.reservation_status_history
    (reservation_id,actor_id,previous_status,new_status,reason)
  values
    (p_reservation_id,v_actor,v_previous,p_status,nullif(btrim(coalesce(p_reason,'')),''));
end;
$$;

revoke all on function public.manage_reservation_status(bigint,text,text,text) from public, anon, authenticated;
grant execute on function public.manage_reservation_status(bigint,text,text,text) to authenticated;
