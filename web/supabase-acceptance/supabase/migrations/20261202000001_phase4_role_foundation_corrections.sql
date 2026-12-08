-- Phase 4 corrective additive migration.
-- Removes lint-only unused variables and restores legacy function compatibility checks.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and public.normalize_canonical_role(role) = 'administrator'
  );
$$;

revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;

create or replace function public.manage_reservation_status(
  p_reservation_id bigint,
  p_status text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_manager() then
    raise exception 'Manager authorization required';
  end if;

  if p_status not in ('pending', 'approved', 'rejected') then
    raise exception 'Invalid reservation status';
  end if;

  if p_status = 'rejected' and length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'A rejection reason of at least 3 characters is required';
  end if;

  if not exists (
    select 1 from public.reservations
    where id = p_reservation_id
  ) then
    raise exception 'Reservation not found';
  end if;

  update public.reservations
  set status = p_status
  where id = p_reservation_id;
end;
$$;

revoke all on function public.manage_reservation_status(bigint, text, text) from public, anon, authenticated;
grant execute on function public.manage_reservation_status(bigint, text, text) to authenticated;

create or replace function public.set_reservation_receipt(
  p_reservation_id bigint,
  p_receipt_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select public.normalize_canonical_role(role)
  into v_role
  from public.profiles
  where id = v_user_id;

  if v_role is distinct from 'client' then
    raise exception 'Client authorization required';
  end if;

  if not exists (
    select 1 from public.reservations
    where id = p_reservation_id
      and user_id = v_user_id
  ) then
    raise exception 'Reservation not found';
  end if;

  if exists (
    select 1 from public.reservation_payments
    where reservation_id = p_reservation_id
  ) then
    raise exception 'Use the payment ledger for this reservation';
  end if;

  if exists (
    select 1 from public.reservations
    where id = p_reservation_id
      and user_id = v_user_id
      and payment_status = 'paid'
  ) then
    raise exception 'Reservation is already marked paid';
  end if;

  if p_receipt_path is null
     or p_receipt_path not like v_user_id::text || '/%'
     or p_receipt_path !~* '\.(jpe?g|png|webp|pdf)$' then
    raise exception 'Invalid receipt path';
  end if;

  if not exists (
    select 1 from storage.objects
    where bucket_id = 'payment-receipts' and name = p_receipt_path
  ) then
    raise exception 'Receipt object not found in private storage';
  end if;

  update public.reservations
  set receipt_url = p_receipt_path,
      payment_status = 'pending_verification'
  where id = p_reservation_id and user_id = v_user_id;
end;
$$;

revoke all on function public.set_reservation_receipt(bigint, text)
  from public, anon, authenticated;
grant execute on function public.set_reservation_receipt(bigint, text)
  to authenticated;
