-- Bounded, role-checked read models for the Inventory workspace.
create or replace function public.inventory_get_dashboard()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not public.is_inventory() then raise exception 'Inventory authorization required'; end if;
  select jsonb_build_object(
    'totalItems',(select count(*) from public.inventory_items),
    'activeItems',(select count(*) from public.inventory_items where active),
    'configuredLowStock',(select count(*) from public.inventory_items where active and low_stock_threshold is not null and stock_quantity<=low_stock_threshold),
    'activeAllocations',(select count(*) from public.reservation_inventory_allocations where status in ('planned','active')),
    'outstandingEquipment',(select count(*) from public.equipment_assignments where status in ('checked_out','partially_returned')),
    'damagedEquipment',(select count(*) from public.equipment_return_history where damaged_quantity>0),
    'lostEquipment',(select count(*) from public.equipment_return_history where lost_quantity>0),
    'upcomingApprovedReservations',(select count(*) from public.reservations where status='approved' and event_date>=current_date)
  ) into v_result;
  return v_result;
end; $$;
revoke all on function public.inventory_get_dashboard() from public,anon,authenticated;
grant execute on function public.inventory_get_dashboard() to authenticated;

create or replace function public.inventory_get_upcoming_reservations(p_limit integer default 50,p_offset integer default 0)
returns table(reservation_id bigint,event_type text,event_date date,event_time text,expected_end_time text,guest_count integer,selected_items jsonb,equipment jsonb,package_name text)
language plpgsql stable security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.is_inventory() then raise exception 'Inventory authorization required'; end if;
  if p_limit is null or p_limit<1 or p_limit>100 then raise exception 'Invalid page size'; end if;
  if p_offset is null or p_offset<0 then raise exception 'Invalid offset'; end if;
  return query
  select r.id,r.event_type,r.event_date,r.event_time,r.expected_end_time,r.guest_count,r.selected_items,r.equipment,p.name
  from public.reservations r
  left join public.packages p on p.id=r.package_id
  where r.status='approved' and r.event_date>=current_date
  order by r.event_date,r.event_time,r.id
  limit p_limit offset p_offset;
end; $$;
revoke all on function public.inventory_get_upcoming_reservations(integer,integer) from public,anon,authenticated;
grant execute on function public.inventory_get_upcoming_reservations(integer,integer) to authenticated;
