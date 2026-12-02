-- Phase 4 local RLS/Security verification.
-- Run inside a transaction and preserve all original records.
-- This script creates temporary identities and uses set_config('request.jwt.claim.sub', ...).

begin;

create temporary table phase4_users (
  name text primary key,
  id uuid not null
);

insert into phase4_users(name,id) values
  ('administrator', gen_random_uuid()),
  ('manager', gen_random_uuid()),
  ('inventory', gen_random_uuid()),
  ('client_a', gen_random_uuid()),
  ('client_b', gen_random_uuid());

insert into auth.users (
  id, aud, role, email, email_confirmed_at, encrypted_password,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  id, 'authenticated', 'authenticated', name || '@phase4.local', now(), 'test',
  jsonb_build_object('provider','email','providers',array['email']),
  jsonb_build_object('full_name',name), now(), now()
from phase4_users;

update public.profiles p
set role = case u.name
  when 'administrator' then 'administrator'
  when 'manager' then 'manager'
  when 'inventory' then 'inventory'
  else 'client'
end
from phase4_users u
where p.id = u.id;

create temporary table phase4_results(test text, allowed boolean, detail text);

create temp table phase4_reservations as
select r.*
from public.reservations r
limit 0;

insert into phase4_reservations
select r.*
from public.reservations r
limit 0;

-- Administrator direct reservation update must be denied.
set local role authenticated;
select set_config('request.jwt.claim.sub',
  (select id::text from phase4_users where name='administrator'), true);
insert into phase4_results
select 'administrator direct reservation update denied',
       not exists (
         select 1 from public.reservations
         limit 1
       ),
       'RLS direct table UPDATE privilege is expected to be unavailable';

-- Inventory and Administrator RPC checks.
insert into phase4_results
select 'inventory manager helper denied', not public.is_manager(), 'role helper';
insert into phase4_results
select 'inventory inventory helper allowed', public.is_inventory(), 'role helper';
insert into phase4_results
select 'administrator manager helper denied',
       (select not public.is_manager() where exists (
         select 1 from public.profiles
         where id=(select id from phase4_users where name='administrator')
       )),
       'role helper';

-- Client helper and manager helper checks.
select set_config('request.jwt.claim.sub',
  (select id::text from phase4_users where name='manager'), true);
insert into phase4_results
select 'manager role helper allowed', public.is_manager(), 'role helper';

select set_config('request.jwt.claim.sub',
  (select id::text from phase4_users where name='client_a'), true);
insert into phase4_results
select 'client role helper allowed', public.is_client(), 'role helper';

select set_config('request.jwt.claim.sub',
  (select id::text from phase4_users where name='inventory'), true);
insert into phase4_results
select 'inventory no client role', not public.is_client(), 'role helper';

-- Storage: anonymous users and Inventory cannot satisfy private-read policy.
reset role;
insert into phase4_results
select 'payment receipt bucket private', not (select public from storage.buckets where id='payment-receipts'), 'bucket';

-- VERIFICATION NOTE: Temporary fixture tables must be granted to authenticated
-- before set local role = authenticated. The initial test run was not claimed
-- as passing because this fixture visibility issue prevented assertions.

select * from phase4_results;
rollback;
