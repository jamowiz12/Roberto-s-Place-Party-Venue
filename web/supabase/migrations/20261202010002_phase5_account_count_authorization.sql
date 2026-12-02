-- Add independent Administrator authorization to the account-count aggregate.
create or replace function public.get_administrator_account_count(
  p_search text default '',
  p_role text default 'all'
)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_administrator() then
    raise exception 'Administrator authorization required';
  end if;

  if p_role not in ('all','administrator','manager','inventory','client') then
    raise exception 'Invalid account role filter';
  end if;

  return (
    select count(*)
    from public.profiles p
    where (
      p_role='all' or public.normalize_canonical_role(p.role)=p_role
    )
    and (
      btrim(coalesce(p_search,''))=''
      or p.full_name ilike '%' || btrim(p_search) || '%'
      or p.phone ilike '%' || btrim(p_search) || '%'
      or p.id::text ilike '%' || btrim(p_search) || '%'
    )
  );
end;
$$;

revoke all on function public.get_administrator_account_count(text,text) from public, anon, authenticated;
grant execute on function public.get_administrator_account_count(text,text) to authenticated;
