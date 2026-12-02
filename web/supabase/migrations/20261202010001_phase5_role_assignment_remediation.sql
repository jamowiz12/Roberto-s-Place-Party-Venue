-- Remove the legacy two-argument staff-role RPC; retain only the audited
-- three-argument Administrator function with reason and role-history recording.
drop function if exists public.assign_staff_role(uuid, text);
