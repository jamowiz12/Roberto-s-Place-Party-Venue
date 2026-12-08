-- Phase 4 shared authorization foundation.
-- Additive and compatibility-preserving. Existing role values and records stay unchanged.

create or replace function public.normalize_canonical_role(p_role text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_role
    when 'admin' then 'administrator'
    when 'administrator' then 'administrator'
    when 'customer' then 'client'
    when 'client' then 'client'
    when 'manager' then 'manager'
    when 'inventory' then 'inventory'
    else null
  end;
$$;

revoke all on function public.normalize_canonical_role(text) from public, anon, authenticated;

grant execute on function public.normalize_canonical_role(text) to authenticated;

create or replace function public.is_administrator()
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

create or replace function public.is_manager()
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
      and public.normalize_canonical_role(role) = 'manager'
  );
$$;

create or replace function public.is_inventory()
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
      and public.normalize_canonical_role(role) = 'inventory'
  );
$$;

create or replace function public.is_client()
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
      and public.normalize_canonical_role(role) = 'client'
  );
$$;

revoke all on function public.is_administrator() from public, anon, authenticated;
revoke all on function public.is_manager() from public, anon, authenticated;
revoke all on function public.is_inventory() from public, anon, authenticated;
revoke all on function public.is_client() from public, anon, authenticated;
grant execute on function public.is_administrator() to authenticated;
grant execute on function public.is_manager() to authenticated;
grant execute on function public.is_inventory() to authenticated;
grant execute on function public.is_client() to authenticated;

-- New registrations can never receive a staff role from auth metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, role)
    values (
      new.id,
      coalesce(new.raw_user_meta_data->>'full_name', ''),
      nullif(btrim(coalesce(new.raw_user_meta_data->>'phone', '')), ''),
      'client'
    )
  on conflict (id) do update set
    full_name = coalesce(excluded.full_name, public.profiles.full_name);
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Restricted role assignment function. No browser role value is trusted.
create or replace function public.assign_staff_role(p_target_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_administrator() then
    raise exception 'Administrator authorization required';
  end if;

  if p_target_user_id is null then
    raise exception 'Target account is required';
  end if;

  if p_role not in ('administrator', 'manager', 'inventory', 'client') then
    raise exception 'Invalid canonical role';
  end if;

  if p_target_user_id = auth.uid() and p_role = 'client' then
    raise exception 'An Administrator cannot demote its own account through this action';
  end if;

  update public.profiles
  set role = p_role
  where id = p_target_user_id;

  if not found then
    raise exception 'Profile not found';
  end if;
end;
$$;

revoke all on function public.assign_staff_role(uuid, text) from public, anon, authenticated;
grant execute on function public.assign_staff_role(uuid, text) to authenticated;

-- Replace broad legacy reservation policies with canonical role scopes.
drop policy if exists "reservations readable by owner or admin" on public.reservations;
create policy "reservations readable by owner or operational staff"
on public.reservations for select to authenticated
using (
  auth.uid() = user_id
  or public.is_manager()
  or public.is_administrator()
);

drop policy if exists "admins update reservations" on public.reservations;
create policy "managers update reservation status"
on public.reservations for update to authenticated
using (public.is_manager())
with check (public.is_manager());

-- Manager-only secure reservation decision function.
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
declare
  v_actor_id uuid := auth.uid();
  v_reservation public.reservations%rowtype;
begin
  if v_actor_id is null or not public.is_manager() then
    raise exception 'Manager authorization required';
  end if;

  if p_status not in ('pending', 'approved', 'rejected') then
    raise exception 'Invalid reservation status';
  end if;

  if p_status = 'rejected' and length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'A rejection reason of at least 3 characters is required';
  end if;

  select * into v_reservation
  from public.reservations
  where id = p_reservation_id
  for update;

  if not found then
    raise exception 'Reservation not found';
  end if;

  update public.reservations
  set status = p_status
  where id = p_reservation_id;
end;
$$;

revoke all on function public.manage_reservation_status(bigint, text, text) from public, anon, authenticated;
grant execute on function public.manage_reservation_status(bigint, text, text) to authenticated;

-- Payment data is owner- or Manager-readable. Administrators do not inherit payment operations.
drop policy if exists "reservation payments readable by owner or admin"
  on public.reservation_payments;
create policy "reservation payments readable by owner or manager"
on public.reservation_payments for select to authenticated
using (customer_id = auth.uid() or public.is_manager());

drop policy if exists "payment audit readable by admin"
  on public.reservation_payment_audit;
create policy "payment audit readable by administrator or manager"
on public.reservation_payment_audit for select to authenticated
using (public.is_administrator() or public.is_manager());

-- Manager-only legacy receipt rejection and acknowledgment operations.
create or replace function public.reject_legacy_reservation_receipt(p_reservation_id bigint)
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
    raise exception 'Use payment ledger review for this reservation';
  end if;

  if v_reservation.payment_status <> 'pending_verification'
     or v_reservation.receipt_url is null then
    raise exception 'No pending legacy receipt is available';
  end if;

  update public.reservations
  set payment_status = 'rejected'
  where id = p_reservation_id;

  insert into public.reservation_payment_audit (
    payment_id, reservation_id, actor_id, action,
    previous_value, new_value, reason
  ) values (
    null, p_reservation_id, v_actor_id,
    'legacy_receipt_rejected',
    jsonb_build_object('payment_status', 'pending_verification', 'receipt_type', 'legacy'),
    jsonb_build_object('payment_status', 'rejected', 'receipt_type', 'legacy'),
    'Manager rejected legacy receipt'
  );
end;
$$;

revoke all on function public.reject_legacy_reservation_receipt(bigint) from public, anon, authenticated;
grant execute on function public.reject_legacy_reservation_receipt(bigint) to authenticated;

-- Add canonical role checks to existing payment verification and recording functions.
-- Bodies below preserve all existing locking, idempotency, balance, and audit behavior.
create or replace function public.verify_reservation_payment(
  p_payment_id bigint,
  p_decision text,
  p_reason text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manager_id uuid := auth.uid();
  v_payment public.reservation_payments%rowtype;
  v_reservation public.reservations%rowtype;
  v_verified_total numeric(10, 2);
  v_remaining numeric(10, 2);
  v_reference text;
begin
  if v_manager_id is null or not public.is_manager() then
    raise exception 'Manager authorization required';
  end if;

  if p_decision is null or p_decision not in ('verified', 'rejected') then
    raise exception 'Invalid payment decision';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'A reason of at least 3 characters is required';
  end if;
  if length(btrim(p_reason)) > 500 then
    raise exception 'The audit reason is too long';
  end if;

  select * into v_payment
  from public.reservation_payments
  where id = p_payment_id
  for update;

  if not found then
    raise exception 'Payment not found';
  end if;
  if v_payment.status <> 'pending_verification' then
    raise exception 'Payment is no longer awaiting verification';
  end if;

  select * into v_reservation
  from public.reservations
  where id = v_payment.reservation_id
  for update;

  if not found then
    raise exception 'Reservation not found';
  end if;
  if v_reservation.status = 'rejected' then
    raise exception 'Cannot review payment for a rejected reservation';
  end if;

  if p_decision = 'verified' then
    select coalesce(sum(amount), 0)::numeric(10, 2)
    into v_verified_total
    from public.reservation_payments
    where reservation_id = v_payment.reservation_id
      and status = 'verified';

    v_remaining := v_reservation.total - v_verified_total;
    if v_remaining < v_payment.amount then
      raise exception 'Verifying this payment would exceed the reservation total';
    end if;

    v_reference := 'RP-' ||
      to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDD') ||
      '-' || lpad(v_payment.id::text, 8, '0');

    update public.reservation_payments
    set status = 'verified',
        verified_by = v_manager_id,
        verified_at = now(),
        acknowledgment_reference = v_reference
    where id = p_payment_id;
  else
    update public.reservation_payments
    set status = 'rejected'
    where id = p_payment_id;
  end if;

  insert into public.reservation_payment_audit (
    payment_id, reservation_id, actor_id, action,
    previous_value, new_value, reason
  ) values (
    p_payment_id, v_payment.reservation_id, v_manager_id, p_decision,
    jsonb_build_object('status', v_payment.status),
    jsonb_build_object(
      'status', p_decision,
      'verified_by', case when p_decision = 'verified' then v_manager_id else null end,
      'verified_at', case when p_decision = 'verified' then now() else null end,
      'acknowledgment_reference', v_reference
    ),
    btrim(p_reason)
  );

  perform public.refresh_reservation_ledger_payment_status(v_payment.reservation_id);
  return p_payment_id;
end;
$$;

revoke all on function public.verify_reservation_payment(bigint, text, text) from public, anon, authenticated;
grant execute on function public.verify_reservation_payment(bigint, text, text) to authenticated;

create or replace function public.record_admin_reservation_payment(
  p_reservation_id bigint,
  p_amount numeric,
  p_payment_type text,
  p_payment_method text,
  p_reference_number text,
  p_reason text,
  p_request_key uuid
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manager_id uuid := auth.uid();
  v_reservation public.reservations%rowtype;
  v_amount numeric(10, 2);
  v_verified_total numeric(10, 2);
  v_pending_total numeric(10, 2);
  v_remaining numeric(10, 2);
  v_payment_id bigint;
  v_reference text;
begin
  if v_manager_id is null or not public.is_manager() then
    raise exception 'Manager authorization required';
  end if;

  if p_payment_type not in ('down_payment', 'full_payment', 'balance_payment') then
    raise exception 'Invalid payment type';
  end if;
  if p_payment_method not in ('cash', 'gcash_in_person', 'maya_in_person') then
    raise exception 'Invalid payment method';
  end if;
  if p_request_key is null or length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'A request key and payment reason are required';
  end if;
  if length(coalesce(p_reference_number, '')) > 100 or length(btrim(p_reason)) > 500 then
    raise exception 'Payment reference or audit reason is too long';
  end if;

  select * into v_reservation
  from public.reservations
  where id = p_reservation_id
  for update;

  if not found then
    raise exception 'Reservation not found';
  end if;
  if v_reservation.status = 'rejected' then
    raise exception 'Payment is not available for a rejected reservation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_request_key::text, 0));
  select id into v_payment_id
  from public.reservation_payments
  where request_key = p_request_key;
  if found then
    if not exists (
      select 1 from public.reservation_payments
      where id = v_payment_id and reservation_id = p_reservation_id
    ) then
      raise exception 'Payment request key has already been used';
    end if;
    return v_payment_id;
  end if;

  if p_payment_type = 'down_payment' and exists (
    select 1 from public.reservation_payments
    where reservation_id = p_reservation_id
      and status in ('verified', 'pending_verification')
  ) then
    raise exception 'A down payment has already been submitted or recorded';
  end if;

  select coalesce(sum(amount), 0)::numeric(10, 2)
  into v_verified_total
  from public.reservation_payments
  where reservation_id = p_reservation_id and status = 'verified';

  select coalesce(sum(amount), 0)::numeric(10, 2)
  into v_pending_total
  from public.reservation_payments
  where reservation_id = p_reservation_id and status = 'pending_verification';

  v_remaining := v_reservation.total - v_verified_total - v_pending_total;

  if p_payment_type = 'down_payment' then
    v_amount := round(v_reservation.total * 0.50, 2);
  elsif p_payment_type = 'full_payment' then
    v_amount := v_remaining;
  else
    if p_amount is null or p_amount <= 0 then
      raise exception 'Enter a valid balance payment amount';
    end if;
    v_amount := round(p_amount, 2);
  end if;

  if v_amount <= 0 then
    raise exception 'No positive balance is available to record';
  end if;
  if v_amount > v_remaining then
    raise exception 'Payment exceeds the available reservation balance';
  end if;

  v_payment_id := nextval(pg_get_serial_sequence('public.reservation_payments', 'id'));
  v_reference := 'RP-' ||
    to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDD') ||
    '-' || lpad(v_payment_id::text, 8, '0');

  insert into public.reservation_payments (
    id, reservation_id, customer_id, amount, payment_method, payment_type, status,
    reference_number, acknowledgment_reference, request_key, verified_by, verified_at
  ) values (
    v_payment_id, p_reservation_id, v_reservation.user_id, v_amount,
    p_payment_method, p_payment_type, 'verified',
    nullif(btrim(p_reference_number), ''), v_reference, p_request_key,
    v_manager_id, now()
  );

  insert into public.reservation_payment_audit (
    payment_id, reservation_id, actor_id, action,
    previous_value, new_value, reason
  ) values (
    v_payment_id, p_reservation_id, v_manager_id, 'manager_recorded', null,
    jsonb_build_object(
      'amount', v_amount,
      'payment_method', p_payment_method,
      'payment_type', p_payment_type,
      'status', 'verified',
      'acknowledgment_reference', v_reference
    ),
    btrim(p_reason)
  );

  perform public.refresh_reservation_ledger_payment_status(p_reservation_id);
  return v_payment_id;
end;
$$;

revoke all on function public.record_admin_reservation_payment(bigint, numeric, text, text, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.record_admin_reservation_payment(bigint, numeric, text, text, text, text, uuid)
  to authenticated;

create or replace function public.set_payment_acknowledgment_path(
  p_payment_id bigint,
  p_acknowledgment_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manager_id uuid := auth.uid();
  v_payment public.reservation_payments%rowtype;
begin
  if v_manager_id is null or not public.is_manager() then
    raise exception 'Manager authorization required';
  end if;

  select * into v_payment
  from public.reservation_payments
  where id = p_payment_id
  for update;

  if not found or v_payment.status <> 'verified'
     or v_payment.acknowledgment_reference is null then
    raise exception 'Verified payment not found';
  end if;

  if p_acknowledgment_path is distinct from (
    v_payment.customer_id::text || '/acknowledgments/payment-' ||
    v_payment.id::text || '-' || v_payment.acknowledgment_reference || '.txt'
  ) then
    raise exception 'Invalid acknowledgment location';
  end if;

  if not exists (
    select 1 from storage.objects
    where bucket_id = 'payment-receipts'
      and name = p_acknowledgment_path
  ) then
    raise exception 'Acknowledgment file was not found in private storage';
  end if;

  update public.reservation_payments
  set acknowledgment_path = p_acknowledgment_path
  where id = p_payment_id;

  insert into public.reservation_payment_audit (
    payment_id, reservation_id, actor_id, action,
    previous_value, new_value, reason
  ) values (
    p_payment_id, v_payment.reservation_id, v_manager_id,
    'acknowledgment_stored',
    jsonb_build_object('acknowledgment_path', v_payment.acknowledgment_path),
    jsonb_build_object('acknowledgment_path', p_acknowledgment_path),
    'Generated verified payment acknowledgment.'
  );
end;
$$;

revoke all on function public.set_payment_acknowledgment_path(bigint, text) from public, anon, authenticated;
grant execute on function public.set_payment_acknowledgment_path(bigint, text) to authenticated;

-- Storage: remove broad legacy Administrator read/upload paths and replace with Manager or owner access.
drop policy if exists "admins upload payment acknowledgments" on storage.objects;
create policy "managers upload payment acknowledgments" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'payment-receipts'
  and (storage.foldername(name))[2] = 'acknowledgments'
  and public.is_manager()
);

drop policy if exists "admins update payment acknowledgments" on storage.objects;
create policy "managers update payment acknowledgments" on storage.objects
for update to authenticated
using (
  bucket_id = 'payment-receipts'
  and (storage.foldername(name))[2] = 'acknowledgments'
  and public.is_manager()
)
with check (
  bucket_id = 'payment-receipts'
  and (storage.foldername(name))[2] = 'acknowledgments'
  and public.is_manager()
);

drop policy if exists "receipt read by owner or admin" on storage.objects;
create policy "receipt read by owner or manager"
on storage.objects for select to authenticated
using (
  bucket_id = 'payment-receipts'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_manager()
  )
);

-- Keep the private bucket and its 5 MB proof limit; acknowledgment text remains allowed.
update storage.buckets
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = (
      select array_agg(distinct accepted.mime order by accepted.mime)
      from unnest(
        coalesce(
          allowed_mime_types,
          array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[]
        ) || array['text/plain']::text[]
      ) as accepted(mime)
    )
where id = 'payment-receipts';

-- Existing submission and legacy receipt authorization accept canonical Client or legacy customer compatibility.
create or replace function public.submit_reservation_payment(
  p_reservation_id bigint,
  p_payment_type text,
  p_payment_method text,
  p_requested_amount numeric,
  p_receipt_path text,
  p_reference_number text,
  p_request_key uuid
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := auth.uid();
  v_role text;
  v_reservation public.reservations%rowtype;
  v_amount numeric(10, 2);
  v_verified_total numeric(10, 2);
  v_pending_total numeric(10, 2);
  v_remaining numeric(10, 2);
  v_payment_id bigint;
begin
  if v_customer_id is null then
    raise exception 'Authentication required';
  end if;

  select public.normalize_canonical_role(role)
  into v_role
  from public.profiles
  where id = v_customer_id;

  if v_role is distinct from 'client' then
    raise exception 'Client authorization required';
  end if;

  if p_payment_type not in ('down_payment', 'full_payment', 'balance_payment') then
    raise exception 'Invalid payment type';
  end if;
  if p_payment_method not in ('cash', 'gcash_in_person', 'maya_in_person') then
    raise exception 'Invalid payment method';
  end if;
  if p_request_key is null then
    raise exception 'Payment request key is required';
  end if;
  if length(coalesce(p_reference_number, '')) > 100 then
    raise exception 'Payment reference numbers must be 100 characters or fewer';
  end if;

  select * into v_reservation
  from public.reservations
  where id = p_reservation_id
    and user_id = v_customer_id
  for update;

  if not found then
    raise exception 'Reservation not found';
  end if;
  if v_reservation.status = 'rejected' then
    raise exception 'Payment is not available for a rejected reservation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_request_key::text, 0));
  select id into v_payment_id
  from public.reservation_payments
  where request_key = p_request_key;

  if found then
    if not exists (
      select 1 from public.reservation_payments
      where id = v_payment_id
        and customer_id = v_customer_id
        and reservation_id = p_reservation_id
    ) then
      raise exception 'Payment request key has already been used';
    end if;
    return v_payment_id;
  end if;

  if p_payment_type = 'down_payment' and exists (
    select 1 from public.reservation_payments
    where reservation_id = p_reservation_id
      and status in ('verified', 'pending_verification')
  ) then
    raise exception 'A down payment has already been submitted or recorded';
  end if;

  select coalesce(sum(amount), 0)::numeric(10, 2)
  into v_verified_total
  from public.reservation_payments
  where reservation_id = p_reservation_id
    and status = 'verified';

  select coalesce(sum(amount), 0)::numeric(10, 2)
  into v_pending_total
  from public.reservation_payments
  where reservation_id = p_reservation_id
    and status = 'pending_verification';

  v_remaining := v_reservation.total - v_verified_total - v_pending_total;
  if v_remaining <= 0 then
    raise exception 'Reservation has no remaining balance';
  end if;

  if p_payment_type = 'down_payment' then
    v_amount := round(v_reservation.total * 0.50, 2);
  elsif p_payment_type = 'full_payment' then
    v_amount := v_remaining;
  else
    if p_requested_amount is null or p_requested_amount <= 0 then
      raise exception 'Enter a valid balance payment amount';
    end if;
    v_amount := round(p_requested_amount, 2);
  end if;

  if v_amount <= 0 or v_amount > v_remaining then
    raise exception 'Payment amount exceeds the remaining balance';
  end if;

  if p_receipt_path is not null then
    if p_receipt_path not like v_customer_id::text || '/payments/%' then
      raise exception 'Invalid payment proof location';
    end if;
    if not exists (
      select 1 from storage.objects
      where bucket_id = 'payment-receipts' and name = p_receipt_path
    ) then
      raise exception 'Payment proof was not found in private storage';
    end if;
  end if;

  if p_payment_method in ('gcash_in_person', 'maya_in_person')
     and p_receipt_path is null then
    raise exception 'Payment proof is required for in-person wallet payments';
  end if;

  insert into public.reservation_payments (
    reservation_id, customer_id, amount, payment_method, payment_type,
    status, receipt_path, reference_number, request_key
  ) values (
    p_reservation_id, v_customer_id, v_amount, p_payment_method, p_payment_type,
    'pending_verification', p_receipt_path,
    nullif(btrim(p_reference_number), ''), p_request_key
  ) returning id into v_payment_id;

  insert into public.reservation_payment_audit (
    payment_id, reservation_id, actor_id, action,
    previous_value, new_value, reason
  ) values (
    v_payment_id, p_reservation_id, v_customer_id, 'submitted', null,
    jsonb_build_object(
      'amount', v_amount,
      'payment_method', p_payment_method,
      'payment_type', p_payment_type,
      'status', 'pending_verification',
      'receipt_path', p_receipt_path,
      'reference_number', nullif(btrim(p_reference_number), '')
    ),
    'Customer submitted a payment for review.'
  );

  perform public.refresh_reservation_ledger_payment_status(p_reservation_id);
  return v_payment_id;
end;
$$;

revoke all on function public.submit_reservation_payment(
  bigint, text, text, numeric, text, text, uuid
) from public, anon, authenticated;
grant execute on function public.submit_reservation_payment(
  bigint, text, text, numeric, text, text, uuid
) to authenticated;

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
  v_reservation public.reservations%rowtype;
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

  select * into v_reservation
  from public.reservations
  where id = p_reservation_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Reservation not found';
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
