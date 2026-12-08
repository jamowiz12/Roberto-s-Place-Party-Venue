-- Install the reviewed legacy paid RPC and leave existing data unchanged.
create or replace function public.mark_legacy_reservation_paid(
  p_reservation_id bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_reservation public.reservations%rowtype;
begin
  if v_actor_id is null or not public.is_manager() then
    raise exception 'Manager authorization required';
  end if;

  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'A payment reason of at least 3 characters is required';
  end if;

  select * into v_reservation
  from public.reservations
  where id = p_reservation_id
  for update;

  if not found then
    raise exception 'Reservation not found';
  end if;

  if exists (
    select 1 from public.reservation_payments
    where reservation_id = p_reservation_id
  ) then
    raise exception 'Use the payment ledger for this reservation';
  end if;

  update public.reservations
  set payment_status = 'paid'
  where id = p_reservation_id;

  insert into public.reservation_payment_audit (
    payment_id, reservation_id, actor_id, action,
    previous_value, new_value, reason
  ) values (
    null,
    p_reservation_id,
    v_actor_id,
    'legacy_payment_marked_paid',
    jsonb_build_object('payment_status', v_reservation.payment_status, 'receipt_type', 'legacy'),
    jsonb_build_object('payment_status', 'paid', 'receipt_type', 'legacy'),
    btrim(p_reason)
  );
end;
$$;

revoke all on function public.mark_legacy_reservation_paid(bigint, text) from public, anon, authenticated;
grant execute on function public.mark_legacy_reservation_paid(bigint, text) to authenticated;
