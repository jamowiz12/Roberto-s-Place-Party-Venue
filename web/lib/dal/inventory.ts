import 'server-only'

import { requireAuthenticatedUser, requireInventory } from '@/lib/auth/authorization'

export type InventoryCategoryDTO = { id: number; name: string; description: string | null; active: boolean }
export type InventoryItemDTO = { id: number; categoryId: number | null; categoryName: string | null; name: string; description: string | null; itemType: 'consumable'|'equipment'; unit: string; stockQuantity: number; lowStockThreshold: number | null; active: boolean }
export type InventoryReservationDTO = { reservation_id: number; event_type: string | null; event_date: string; event_time: string | null; expected_end_time: string | null; guest_count: number; selected_items: unknown; equipment: unknown; package_name: string | null }

export async function getInventoryDashboard() {
  const auth=await requireAuthenticatedUser(); if(!auth)return null
  try{requireInventory(auth)}catch{return null}
  const {data,error}=await auth.supabase.rpc('inventory_get_dashboard')
  if(error||!data)return null
  const [{count:movementCount,error:movementError},{count:usageCount,error:usageError}]=await Promise.all([
    auth.supabase.from('inventory_movements').select('id',{count:'exact',head:true}),
    auth.supabase.from('reservation_inventory_usage').select('id',{count:'exact',head:true}),
  ])
  if(movementError||usageError)return null
  return {
    totalItems:Number(data.totalItems||0),activeItems:Number(data.activeItems||0),
    lowStock:Number(data.configuredLowStock||0),allocations:Number(data.activeAllocations||0),
    outstandingEquipment:Number(data.outstandingEquipment||0),damagedEquipment:Number(data.damagedEquipment||0),
    lostEquipment:Number(data.lostEquipment||0),upcomingReservations:Number(data.upcomingApprovedReservations||0),movements:movementCount||0,usage:usageCount||0,
  }
}

export async function getInventoryCategories() {
  const auth=await requireAuthenticatedUser(); if(!auth)return null
  try{requireInventory(auth)}catch{return null}
  const {data,error}=await auth.supabase.from('inventory_categories').select('id,name,description,active').order('name')
  if(error)return null
  return (data||[]) as InventoryCategoryDTO[]
}

export async function getInventoryCategoryHistory() {
  return getInventoryCategories()
}

export async function getInventoryItems(search='',itemType='all',page=1,pageSize=25) {
  const auth=await requireAuthenticatedUser(); if(!auth)return null
  try{requireInventory(auth)}catch{return null}
  const safePage=Number.isSafeInteger(page)&&page>0?page:1
  const safePageSize=Number.isSafeInteger(pageSize)&&pageSize>=1&&pageSize<=100?pageSize:25
  let query=auth.supabase.from('inventory_items').select('id,category_id,name,description,item_type,unit,stock_quantity,low_stock_threshold,active,inventory_categories(name)',{count:'exact'}).order('name').range((safePage-1)*safePageSize,safePage*safePageSize-1)
  if(itemType==='consumable'||itemType==='equipment')query=query.eq('item_type',itemType)
  const safeSearch=search.trim().slice(0,100)
  if(safeSearch)query=query.ilike('name',`%${safeSearch}%`)
  const {data,count,error}=await query
  if(error)return null
  type ItemRow={id:number;category_id:number|null;name:string;description:string|null;item_type:'consumable'|'equipment';unit:string;stock_quantity:number|string;low_stock_threshold:number|string|null;active:boolean;inventory_categories:{name:string}|{name:string}[]|null}
  const rows=((data||[]) as unknown as ItemRow[]).map(row=>({id:row.id,categoryId:row.category_id,categoryName:Array.isArray(row.inventory_categories)?row.inventory_categories[0]?.name||null:row.inventory_categories?.name||null,name:row.name,description:row.description,itemType:row.item_type,unit:row.unit,stockQuantity:Number(row.stock_quantity),lowStockThreshold:row.low_stock_threshold===null?null:Number(row.low_stock_threshold),active:row.active})) as InventoryItemDTO[]
  return {items:rows,total:count||0,page:safePage,pageSize:safePageSize}
}

export async function getInventoryMovements(itemId:number|null=null,page=1,pageSize=25) {
  const auth=await requireAuthenticatedUser(); if(!auth)return null
  try{requireInventory(auth)}catch{return null}
  const safePage=Number.isSafeInteger(page)&&page>0?page:1
  const safePageSize=Number.isSafeInteger(pageSize)&&pageSize>=1&&pageSize<=100?pageSize:25
  let query=auth.supabase.from('inventory_movements').select('id,item_id,movement_type,quantity,previous_quantity,resulting_quantity,reason,reservation_id,reference_id,actor_id,created_at',{count:'exact'}).order('created_at',{ascending:false}).range((safePage-1)*safePageSize,safePage*safePageSize-1)
  if(itemId!==null)query=query.eq('item_id',itemId)
  const {data,count,error}=await query
  if(error)return null
  return {movements:data||[],total:count||0,page:safePage,pageSize:safePageSize}
}

export async function getInventoryAllocations(status='all',page=1,pageSize=25) {
  const auth=await requireAuthenticatedUser(); if(!auth)return null
  try{requireInventory(auth)}catch{return null}
  const safePage=Number.isSafeInteger(page)&&page>0?page:1
  const safePageSize=Number.isSafeInteger(pageSize)&&pageSize>=1&&pageSize<=100?pageSize:25
  let query=auth.supabase.from('reservation_inventory_allocations').select('id,reservation_id,item_id,quantity,status,request_key,actor_id,created_at,updated_at',{count:'exact'}).order('created_at',{ascending:false}).range((safePage-1)*safePageSize,safePage*safePageSize-1)
  if(status!=='all')query=query.eq('status',status)
  const {data,count,error}=await query
  if(error)return null
  return {allocations:data||[],total:count||0,page:safePage,pageSize:safePageSize}
}

export async function getInventoryAllocationHistory(allocationId:number) {
  const auth=await requireAuthenticatedUser();if(!auth)return null
  try{requireInventory(auth)}catch{return null}
  const {data,error}=await auth.supabase.from('inventory_allocation_history').select('id,allocation_id,actor_id,previous_status,new_status,reason,created_at').eq('allocation_id',allocationId).order('created_at',{ascending:false}).limit(100)
  if(error)return null
  return data||[]
}

export async function getInventoryUsage(page=1,pageSize=25) {
  const auth=await requireAuthenticatedUser(); if(!auth)return null
  try{requireInventory(auth)}catch{return null}
  const safePage=Number.isSafeInteger(page)&&page>0?page:1
  const safePageSize=Number.isSafeInteger(pageSize)&&pageSize>=1&&pageSize<=100?pageSize:25
  const {data,count,error}=await auth.supabase.from('reservation_inventory_usage').select('id,reservation_id,item_id,allocation_id,quantity,returned_quantity,request_key,actor_id,reason,created_at',{count:'exact'}).order('created_at',{ascending:false}).range((safePage-1)*safePageSize,safePage*safePageSize-1)
  if(error)return null
  return {usage:data||[],total:count||0,page:safePage,pageSize:safePageSize}
}

export async function getEquipmentAssignments(status='all',page=1,pageSize=25) {
  const auth=await requireAuthenticatedUser(); if(!auth)return null
  try{requireInventory(auth)}catch{return null}
  const safePage=Number.isSafeInteger(page)&&page>0?page:1
  const safePageSize=Number.isSafeInteger(pageSize)&&pageSize>=1&&pageSize<=100?pageSize:25
  let query=auth.supabase.from('equipment_assignments').select('id,reservation_id,item_id,allocated_quantity,returned_quantity,damaged_quantity,lost_quantity,status,checked_out_at,returned_at,request_key,actor_id,notes,created_at',{count:'exact'}).order('created_at',{ascending:false}).range((safePage-1)*safePageSize,safePage*safePageSize-1)
  if(status!=='all')query=query.eq('status',status)
  const {data,count,error}=await query
  if(error)return null
  return {equipment:data||[],total:count||0,page:safePage,pageSize:safePageSize}
}

export async function getUpcomingInventoryReservations(page=1,pageSize=50):Promise<InventoryReservationDTO[]|null> {
  const auth=await requireAuthenticatedUser();if(!auth)return null
  try{requireInventory(auth)}catch{return null}
  const safePage=Number.isSafeInteger(page)&&page>0?page:1
  const safePageSize=Number.isSafeInteger(pageSize)&&pageSize>=1&&pageSize<=100?pageSize:50
  const {data,error}=await auth.supabase.rpc('inventory_get_upcoming_reservations',{p_limit:safePageSize,p_offset:(safePage-1)*safePageSize})
  if(error)return null
  return (data||[]) as InventoryReservationDTO[]
}

export async function getUpcomingInventoryReservationsForManagerPreparation(page=1,pageSize=50) {
  return getUpcomingInventoryReservations(page,pageSize)
}
