-- Phase 7 workflow completion and integrity hardening.

create or replace function public.inventory_update_category(p_category_id bigint,p_name text,p_description text,p_active boolean)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.is_inventory() then raise exception 'Inventory authorization required'; end if;
  if p_name is null or length(btrim(p_name))<2 or length(p_name)>100 then raise exception 'Enter a valid category name'; end if;
  if p_description is not null and length(p_description)>500 then raise exception 'Category description is too long'; end if;
  update public.inventory_categories set name=btrim(p_name),description=nullif(btrim(coalesce(p_description,'')),''),active=p_active,updated_at=now() where id=p_category_id;
  if not found then raise exception 'Category not found'; end if;
end; $$;
revoke all on function public.inventory_update_category(bigint,text,text,boolean) from public,anon,authenticated;
grant execute on function public.inventory_update_category(bigint,text,text,boolean) to authenticated;

create or replace function public.inventory_update_item(p_item_id bigint,p_category_id bigint,p_name text,p_description text,p_unit text,p_low_stock_threshold numeric,p_active boolean)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.is_inventory() then raise exception 'Inventory authorization required'; end if;
  if p_name is null or length(btrim(p_name))<2 or length(p_name)>100 then raise exception 'Enter a valid item name'; end if;
  if p_unit is null or length(btrim(p_unit))<1 or length(p_unit)>30 then raise exception 'Unit of measurement is required'; end if;
  if p_description is not null and length(p_description)>1000 then raise exception 'Description is too long'; end if;
  if p_low_stock_threshold is not null and p_low_stock_threshold<0 then raise exception 'Low-stock threshold cannot be negative'; end if;
  update public.inventory_items set category_id=p_category_id,name=btrim(p_name),description=nullif(btrim(coalesce(p_description,'')),''),unit=btrim(p_unit),low_stock_threshold=p_low_stock_threshold,active=p_active,updated_at=now() where id=p_item_id;
  if not found then raise exception 'Inventory item not found'; end if;
end; $$;
revoke all on function public.inventory_update_item(bigint,bigint,text,text,text,numeric,boolean) from public,anon,authenticated;
grant execute on function public.inventory_update_item(bigint,bigint,text,text,text,numeric,boolean) to authenticated;

create or replace function public.inventory_adjust_stock(p_item_id bigint,p_movement_type text,p_quantity numeric,p_reason text,p_reservation_id bigint default null,p_request_key uuid default null)
returns bigint language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_previous numeric(14,3); v_result numeric(14,3); v_movement_id bigint; v_existing_type text;
begin
  if v_actor is null or not public.is_inventory() then raise exception 'Inventory authorization required'; end if;
  if p_movement_type not in ('incoming','outgoing','adjustment') then raise exception 'Invalid stock movement type'; end if;
  if p_quantity is null or p_quantity<=0 then raise exception 'Movement quantity must be positive'; end if;
  if p_reason is null or length(btrim(p_reason))<3 or length(p_reason)>500 then raise exception 'A stock movement reason is required'; end if;
  if p_request_key is null then raise exception 'Stock movement request key is required'; end if;

  select id,movement_type into v_movement_id,v_existing_type from public.inventory_movements where reference_id=p_request_key::text;
  if found then
    if v_existing_type<>p_movement_type then raise exception 'Request key was already used for a different movement'; end if;
    return v_movement_id;
  end if;

  select stock_quantity into v_previous from public.inventory_items where id=p_item_id for update;
  if not found then raise exception 'Inventory item not found'; end if;
  if p_movement_type='incoming' then v_result:=v_previous+p_quantity;
  elsif p_movement_type='outgoing' then v_result:=v_previous-p_quantity;
  else v_result:=p_quantity; end if;
  if v_result<0 then raise exception 'Stock cannot become negative'; end if;

  update public.inventory_items set stock_quantity=v_result,updated_at=now() where id=p_item_id;
  insert into public.inventory_movements(item_id,movement_type,quantity,previous_quantity,resulting_quantity,reason,reservation_id,actor_id,reference_id)
  values(p_item_id,p_movement_type,p_quantity,v_previous,v_result,btrim(p_reason),p_reservation_id,v_actor,p_request_key::text)
  returning id into v_movement_id;
  return v_movement_id;
end; $$;
revoke all on function public.inventory_adjust_stock(bigint,text,numeric,text,bigint,uuid) from public,anon,authenticated;
grant execute on function public.inventory_adjust_stock(bigint,text,numeric,text,bigint,uuid) to authenticated;

create or replace function public.inventory_allocate_reservation(p_reservation_id bigint,p_item_id bigint,p_quantity numeric,p_request_key uuid)
returns bigint language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_item public.inventory_items%rowtype; v_reserved numeric(14,3); v_existing bigint; v_allocation_id bigint;
begin
  if v_actor is null or not public.is_inventory() then raise exception 'Inventory authorization required'; end if;
  if p_quantity is null or p_quantity<=0 then raise exception 'Allocation quantity must be positive'; end if;
  if p_request_key is null then raise exception 'Allocation request key is required'; end if;
  select id into v_existing from public.reservation_inventory_allocations where request_key=p_request_key;
  if found then return v_existing; end if;
  if not exists(select 1 from public.reservations where id=p_reservation_id and status='approved') then raise exception 'Only approved reservations can be allocated'; end if;
  select * into v_item from public.inventory_items where id=p_item_id for update;
  if not found or not v_item.active then raise exception 'Inventory item not found or inactive'; end if;
  if v_item.item_type<>'consumable' then raise exception 'Reusable equipment uses the equipment allocation workflow'; end if;
  select coalesce(sum(quantity),0) into v_reserved from public.reservation_inventory_allocations where item_id=p_item_id and status in ('planned','active');
  if v_item.stock_quantity-v_reserved-p_quantity<0 then raise exception 'Allocation exceeds available stock'; end if;
  insert into public.reservation_inventory_allocations(reservation_id,item_id,quantity,status,request_key,actor_id)
  values(p_reservation_id,p_item_id,p_quantity,'planned',p_request_key,v_actor) returning id into v_allocation_id;
  insert into public.inventory_allocation_history(allocation_id,actor_id,previous_status,new_status,reason)
  values(v_allocation_id,v_actor,null,'planned','Inventory planning allocation created');
  return v_allocation_id;
end; $$;
revoke all on function public.inventory_allocate_reservation(bigint,bigint,numeric,uuid) from public,anon,authenticated;
grant execute on function public.inventory_allocate_reservation(bigint,bigint,numeric,uuid) to authenticated;

create or replace function public.inventory_record_usage(p_reservation_id bigint,p_item_id bigint,p_allocation_id bigint,p_quantity numeric,p_returned_quantity numeric,p_request_key uuid,p_reason text)
returns bigint language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_previous numeric(14,3); v_result numeric(14,3); v_usage_id bigint; v_allocation public.reservation_inventory_allocations%rowtype; v_used numeric(14,3); v_item_type text;
begin
  if v_actor is null or not public.is_inventory() then raise exception 'Inventory authorization required'; end if;
  if p_quantity is null or p_quantity<=0 then raise exception 'Usage quantity must be positive'; end if;
  if p_returned_quantity is null or p_returned_quantity<0 then raise exception 'Returned quantity cannot be negative'; end if;
  if p_request_key is null then raise exception 'Usage request key is required'; end if;
  if not exists(select 1 from public.reservations where id=p_reservation_id and status='approved') then raise exception 'Usage can only be recorded for an approved reservation'; end if;
  select id into v_usage_id from public.reservation_inventory_usage where request_key=p_request_key;
  if found then return v_usage_id; end if;
  if p_allocation_id is null then raise exception 'An approved inventory allocation is required'; end if;

  select stock_quantity,item_type into v_previous,v_item_type from public.inventory_items where id=p_item_id for update;
  if not found or v_item_type<>'consumable' then raise exception 'Consumable item not found'; end if;
  select * into v_allocation from public.reservation_inventory_allocations where id=p_allocation_id for update;
  if not found or v_allocation.reservation_id<>p_reservation_id or v_allocation.item_id<>p_item_id or v_allocation.status not in ('planned','active') then raise exception 'Matching active allocation not found'; end if;
  select coalesce(sum(quantity+returned_quantity),0) into v_used from public.reservation_inventory_usage where allocation_id=p_allocation_id;
  if v_used+p_quantity+p_returned_quantity>v_allocation.quantity then raise exception 'Usage and unused return exceed allocated quantity'; end if;
  v_result:=v_previous-p_quantity;
  if v_result<0 then raise exception 'Actual consumption exceeds available stock'; end if;

  update public.inventory_items set stock_quantity=v_result,updated_at=now() where id=p_item_id;
  insert into public.reservation_inventory_usage(reservation_id,item_id,allocation_id,quantity,returned_quantity,request_key,actor_id,reason)
  values(p_reservation_id,p_item_id,p_allocation_id,p_quantity,p_returned_quantity,p_request_key,v_actor,nullif(btrim(coalesce(p_reason,'')),'')) returning id into v_usage_id;
  insert into public.inventory_movements(item_id,movement_type,quantity,previous_quantity,resulting_quantity,reason,reservation_id,reference_id,actor_id)
  values(p_item_id,'consumption',p_quantity,v_previous,v_result,nullif(btrim(coalesce(p_reason,'')),'Consumed at event'),p_reservation_id,p_request_key::text,v_actor);
  update public.reservation_inventory_allocations set status='completed',updated_at=now() where id=p_allocation_id;
  insert into public.inventory_allocation_history(allocation_id,actor_id,previous_status,new_status,reason)
  values(p_allocation_id,v_actor,v_allocation.status,'completed','Actual usage recorded');
  return v_usage_id;
end; $$;
revoke all on function public.inventory_record_usage(bigint,bigint,bigint,numeric,numeric,uuid,text) from public,anon,authenticated;
grant execute on function public.inventory_record_usage(bigint,bigint,bigint,numeric,numeric,uuid,text) to authenticated;

create or replace function public.inventory_record_equipment(p_reservation_id bigint,p_item_id bigint,p_allocated_quantity numeric,p_returned_quantity numeric,p_damaged_quantity numeric,p_lost_quantity numeric,p_request_key uuid,p_notes text)
returns bigint language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_item public.inventory_items%rowtype; v_existing bigint; v_assignment_id bigint; v_outstanding numeric(14,3);
begin
  if v_actor is null or not public.is_inventory() then raise exception 'Inventory authorization required'; end if;
  if p_allocated_quantity is null or p_allocated_quantity<=0 then raise exception 'Allocated quantity must be positive'; end if;
  if p_returned_quantity<>0 or p_damaged_quantity<>0 or p_lost_quantity<>0 then raise exception 'Initial checkout cannot include returns, damage, or loss'; end if;
  if p_request_key is null then raise exception 'Equipment request key is required'; end if;
  select id into v_existing from public.equipment_assignments where request_key=p_request_key;
  if found then return v_existing; end if;
  if not exists(select 1 from public.reservations where id=p_reservation_id and status='approved') then raise exception 'Only approved reservations can receive equipment'; end if;
  select * into v_item from public.inventory_items where id=p_item_id for update;
  if not found or not v_item.active or v_item.item_type<>'equipment' then raise exception 'Reusable equipment item not found'; end if;
  select coalesce(sum(allocated_quantity-returned_quantity-damaged_quantity-lost_quantity),0) into v_outstanding from public.equipment_assignments where item_id=p_item_id and status in ('planned','checked_out','partially_returned');
  if v_item.stock_quantity-v_outstanding-p_allocated_quantity<0 then raise exception 'Equipment allocation exceeds available quantity'; end if;
  insert into public.equipment_assignments(reservation_id,item_id,allocated_quantity,returned_quantity,damaged_quantity,lost_quantity,status,checked_out_at,request_key,actor_id,notes)
  values(p_reservation_id,p_item_id,p_allocated_quantity,0,0,0,'checked_out',now(),p_request_key,v_actor,nullif(btrim(coalesce(p_notes,'')),'')) returning id into v_assignment_id;
  return v_assignment_id;
end; $$;
revoke all on function public.inventory_record_equipment(bigint,bigint,numeric,numeric,numeric,numeric,uuid,text) from public,anon,authenticated;
grant execute on function public.inventory_record_equipment(bigint,bigint,numeric,numeric,numeric,numeric,uuid,text) to authenticated;

create or replace function public.inventory_return_equipment(p_assignment_id bigint,p_returned_quantity numeric,p_damaged_quantity numeric,p_lost_quantity numeric,p_request_key uuid,p_notes text)
returns bigint language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_assignment public.equipment_assignments%rowtype; v_event bigint; v_previous numeric(14,3); v_result numeric(14,3);
begin
  if v_actor is null or not public.is_inventory() then raise exception 'Inventory authorization required'; end if;
  if p_request_key is null then raise exception 'Return request key is required'; end if;
  if p_returned_quantity<0 or p_damaged_quantity<0 or p_lost_quantity<0 or p_returned_quantity+p_damaged_quantity+p_lost_quantity<=0 then raise exception 'Return quantities must be positive'; end if;
  select id into v_event from public.equipment_return_history where request_key=p_request_key;
  if found then return v_event; end if;
  select * into v_assignment from public.equipment_assignments where id=p_assignment_id for update;
  if not found then raise exception 'Equipment assignment not found'; end if;
  if p_returned_quantity+p_damaged_quantity+p_lost_quantity>v_assignment.allocated_quantity-v_assignment.returned_quantity-v_assignment.damaged_quantity-v_assignment.lost_quantity then raise exception 'Return quantities exceed outstanding quantity'; end if;
  select stock_quantity into v_previous from public.inventory_items where id=v_assignment.item_id for update;
  if not found then raise exception 'Inventory item not found'; end if;

  insert into public.equipment_return_history(assignment_id,request_key,actor_id,returned_quantity,damaged_quantity,lost_quantity,notes)
  values(p_assignment_id,p_request_key,v_actor,p_returned_quantity,p_damaged_quantity,p_lost_quantity,nullif(btrim(coalesce(p_notes,'')),'')) returning id into v_event;
  update public.equipment_assignments set returned_quantity=returned_quantity+p_returned_quantity,damaged_quantity=damaged_quantity+p_damaged_quantity,lost_quantity=lost_quantity+p_lost_quantity,
    status=case when returned_quantity+p_returned_quantity+damaged_quantity+p_damaged_quantity+lost_quantity+p_lost_quantity>=allocated_quantity then 'returned' else 'partially_returned' end,
    returned_at=now(),updated_at=now(),notes=nullif(btrim(coalesce(p_notes,'')),''),actor_id=v_actor where id=p_assignment_id;

  v_result:=v_previous-p_damaged_quantity-p_lost_quantity;
  if v_result<0 then raise exception 'Damaged/lost equipment exceeds recorded stock'; end if;
  update public.inventory_items set stock_quantity=v_result,updated_at=now() where id=v_assignment.item_id;
  if p_returned_quantity>0 then
    insert into public.inventory_movements(item_id,movement_type,quantity,previous_quantity,resulting_quantity,reason,reservation_id,reference_id,actor_id)
    values(v_assignment.item_id,'return',p_returned_quantity,v_previous,v_previous,'Serviceable equipment returned',v_assignment.reservation_id,p_request_key::text,v_actor);
  end if;
  if p_damaged_quantity>0 then
    insert into public.inventory_movements(item_id,movement_type,quantity,previous_quantity,resulting_quantity,reason,reservation_id,reference_id,actor_id)
    values(v_assignment.item_id,'damage',p_damaged_quantity,v_previous,v_result,'Equipment damaged',v_assignment.reservation_id,p_request_key::text,v_actor);
  end if;
  if p_lost_quantity>0 then
    insert into public.inventory_movements(item_id,movement_type,quantity,previous_quantity,resulting_quantity,reason,reservation_id,reference_id,actor_id)
    values(v_assignment.item_id,'loss',p_lost_quantity,v_previous,v_result,'Equipment lost',v_assignment.reservation_id,p_request_key::text,v_actor);
  end if;
  return v_event;
end; $$;
revoke all on function public.inventory_return_equipment(bigint,numeric,numeric,numeric,uuid,text) from public,anon,authenticated;
grant execute on function public.inventory_return_equipment(bigint,numeric,numeric,numeric,uuid,text) to authenticated;

create or replace function public.inventory_cancel_allocation(p_allocation_id bigint,p_reason text)
returns void language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_allocation public.reservation_inventory_allocations%rowtype;
begin
  if v_actor is null or not public.is_inventory() then raise exception 'Inventory authorization required'; end if;
  if p_reason is null or length(btrim(p_reason))<3 then raise exception 'A cancellation reason is required'; end if;
  select * into v_allocation from public.reservation_inventory_allocations where id=p_allocation_id for update;
  if not found or v_allocation.status not in ('planned','active') then raise exception 'Active allocation not found'; end if;
  update public.reservation_inventory_allocations set status='cancelled',updated_at=now() where id=p_allocation_id;
  insert into public.inventory_allocation_history(allocation_id,actor_id,previous_status,new_status,reason)
  values(p_allocation_id,v_actor,v_allocation.status,'cancelled',btrim(p_reason));
end; $$;
revoke all on function public.inventory_cancel_allocation(bigint,text) from public,anon,authenticated;
grant execute on function public.inventory_cancel_allocation(bigint,text) to authenticated;
