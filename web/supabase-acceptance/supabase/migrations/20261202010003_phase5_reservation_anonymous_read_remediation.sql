-- Remediate anonymous reservation reads confirmed by authenticated-session testing.
-- Anonymous SELECT is denied; authenticated owner/Manager/Administrator remain allowed.
drop policy if exists "reservations readable by owner or operational staff" on public.reservations;
create policy "reservations readable by owner or operational staff"
on public.reservations for select to authenticated
using (
  auth.uid() is not null
  and (
    auth.uid() = user_id
    or public.is_manager()
    or public.is_administrator()
  )
);
