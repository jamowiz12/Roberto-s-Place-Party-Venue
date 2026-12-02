'use server'

import { revalidatePath } from 'next/cache'
import { requireAuthenticatedUser, requireInventory } from '@/lib/auth/authorization'

export type InventoryActionResult={success:true}|{error:string}
const validRequestKey=(value:string)=>/^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(value)

export async function inventoryCreateCategory(input:{name:string;description:string}):Promise<InventoryActionResult>{
 const auth=await requireAuthenticatedUser();if(!auth)return{error:'Please log in.'};try{requireInventory(auth)}catch{return{error:'Inventory authorization required.'}}
 if(input.name.trim().length<2||input.name.trim().length>100)return{error:'Enter a valid category name.'}
 if(input.description.length>500)return{error:'Category description is too long.'}
 const {error}=await auth.supabase.rpc('inventory_create_category',{p_name:input.name.trim(),p_description:input.description.trim()||null})
 if(error)return{error:error.message||'Category could not be created.'}
 revalidatePath('/inventory/categories');revalidatePath('/inventory/items');return{success:true}
}

export async function inventoryUpdateCategory(input:{categoryId:number;name:string;description:string;active:boolean}):Promise<InventoryActionResult>{
 const auth=await requireAuthenticatedUser();if(!auth)return{error:'Please log in.'};try{requireInventory(auth)}catch{return{error:'Inventory authorization required.'}}
 if(!Number.isSafeInteger(input.categoryId)||input.categoryId<1)return{error:'Invalid category.'}
 if(input.name.trim().length<2||input.name.trim().length>100)return{error:'Enter a valid category name.'}
 if(input.description.length>500)return{error:'Category description is too long.'}
 const {error}=await auth.supabase.rpc('inventory_update_category',{p_category_id:input.categoryId,p_name:input.name.trim(),p_description:input.description.trim()||null,p_active:input.active})
 if(error)return{error:error.message||'Category could not be updated.'}
 revalidatePath('/inventory/categories');revalidatePath('/inventory/items');return{success:true}
}

export async function inventoryCreateItem(input:{categoryId:number|null;name:string;description:string;itemType:'consumable'|'equipment';unit:string;lowStockThreshold:number|null}):Promise<InventoryActionResult>{
 const auth=await requireAuthenticatedUser();if(!auth)return{error:'Please log in.'};try{requireInventory(auth)}catch{return{error:'Inventory authorization required.'}}
 if(!Number.isSafeInteger(input.categoryId)&&input.categoryId!==null)return{error:'Invalid category.'}
 if(input.name.trim().length<2||input.name.trim().length>100)return{error:'Enter a valid item name.'}
 if(!['consumable','equipment'].includes(input.itemType))return{error:'Invalid item type.'}
 if(input.unit.trim().length<1||input.unit.trim().length>30)return{error:'Enter a unit of measurement.'}
 if(input.description.length>1000)return{error:'Description is too long.'}
 if(input.lowStockThreshold!==null&&(!Number.isFinite(input.lowStockThreshold)||input.lowStockThreshold<0))return{error:'Low-stock threshold cannot be negative.'}
 const {error}=await auth.supabase.rpc('inventory_create_item',{p_category_id:input.categoryId,p_name:input.name.trim(),p_description:input.description.trim()||null,p_item_type:input.itemType,p_unit:input.unit.trim(),p_low_stock_threshold:input.lowStockThreshold})
 if(error)return{error:error.message||'Item could not be created.'}
 revalidatePath('/inventory/items');revalidatePath('/inventory');return{success:true}
}

export async function inventoryUpdateItem(input:{itemId:number;categoryId:number|null;name:string;description:string;unit:string;lowStockThreshold:number|null;active:boolean}):Promise<InventoryActionResult>{
 const auth=await requireAuthenticatedUser();if(!auth)return{error:'Please log in.'};try{requireInventory(auth)}catch{return{error:'Inventory authorization required.'}}
 if(!Number.isSafeInteger(input.itemId)||input.itemId<1)return{error:'Invalid item.'}
 if(input.categoryId!==null&&(!Number.isSafeInteger(input.categoryId)||input.categoryId<1))return{error:'Invalid category.'}
 if(input.name.trim().length<2||input.name.trim().length>100)return{error:'Enter a valid item name.'}
 if(input.unit.trim().length<1||input.unit.trim().length>30)return{error:'Enter a unit of measurement.'}
 if(input.description.length>1000)return{error:'Description is too long.'}
 if(input.lowStockThreshold!==null&&(!Number.isFinite(input.lowStockThreshold)||input.lowStockThreshold<0))return{error:'Low-stock threshold cannot be negative.'}
 const {error}=await auth.supabase.rpc('inventory_update_item',{p_item_id:input.itemId,p_category_id:input.categoryId,p_name:input.name.trim(),p_description:input.description.trim()||null,p_unit:input.unit.trim(),p_low_stock_threshold:input.lowStockThreshold,p_active:input.active})
 if(error)return{error:error.message||'Item could not be updated.'}
 revalidatePath('/inventory/items');revalidatePath('/inventory');return{success:true}
}

export async function inventoryAdjustStock(input:{itemId:number;movementType:'incoming'|'outgoing'|'adjustment';quantity:number;reason:string;reservationId:number|null;requestKey:string}):Promise<InventoryActionResult>{
 const auth=await requireAuthenticatedUser();if(!auth)return{error:'Please log in.'};try{requireInventory(auth)}catch{return{error:'Inventory authorization required.'}}
 if(!Number.isSafeInteger(input.itemId)||input.itemId<1)return{error:'Invalid inventory item.'}
 if(!['incoming','outgoing','adjustment'].includes(input.movementType))return{error:'Invalid movement type.'}
 if(!Number.isFinite(input.quantity)||input.quantity<=0)return{error:'Enter a positive movement quantity.'}
 if(input.reason.trim().length<3||input.reason.trim().length>500)return{error:'Enter a movement reason of 3 to 500 characters.'}
 if(!validRequestKey(input.requestKey))return{error:'Invalid stock request key.'}
 const {error}=await auth.supabase.rpc('inventory_adjust_stock',{p_item_id:input.itemId,p_movement_type:input.movementType,p_quantity:input.quantity,p_reason:input.reason.trim(),p_reservation_id:input.reservationId,p_request_key:input.requestKey})
 if(error)return{error:error.message||'Stock could not be adjusted.'}
 revalidatePath('/inventory/items');revalidatePath('/inventory/movements');revalidatePath('/inventory');return{success:true}
}

export async function inventoryAllocateReservation(input:{reservationId:number;itemId:number;quantity:number;requestKey:string}):Promise<InventoryActionResult>{
 const auth=await requireAuthenticatedUser();if(!auth)return{error:'Please log in.'};try{requireInventory(auth)}catch{return{error:'Inventory authorization required.'}}
 if(!Number.isSafeInteger(input.reservationId)||input.reservationId<1||!Number.isSafeInteger(input.itemId)||input.itemId<1)return{error:'Invalid reservation or item.'}
 if(!Number.isFinite(input.quantity)||input.quantity<=0)return{error:'Enter a positive allocation quantity.'}
 if(!validRequestKey(input.requestKey))return{error:'Invalid allocation request key.'}
 const {error}=await auth.supabase.rpc('inventory_allocate_reservation',{p_reservation_id:input.reservationId,p_item_id:input.itemId,p_quantity:input.quantity,p_request_key:input.requestKey})
 if(error)return{error:error.message||'Allocation could not be created.'}
 revalidatePath('/inventory/allocations');revalidatePath('/inventory');return{success:true}
}

export async function inventoryCancelAllocation(input:{allocationId:number;reason:string}):Promise<InventoryActionResult>{
 const auth=await requireAuthenticatedUser();if(!auth)return{error:'Please log in.'};try{requireInventory(auth)}catch{return{error:'Inventory authorization required.'}}
 if(!Number.isSafeInteger(input.allocationId)||input.allocationId<1)return{error:'Invalid allocation.'}
 if(input.reason.trim().length<3||input.reason.trim().length>500)return{error:'Enter a cancellation reason of 3 to 500 characters.'}
 const {error}=await auth.supabase.rpc('inventory_cancel_allocation',{p_allocation_id:input.allocationId,p_reason:input.reason.trim()})
 if(error)return{error:error.message||'Allocation could not be cancelled.'}
 revalidatePath('/inventory/allocations');revalidatePath('/inventory');return{success:true}
}

export async function inventoryRecordUsage(input:{reservationId:number;itemId:number;allocationId:number|null;quantity:number;returnedQuantity:number;requestKey:string;reason:string}):Promise<InventoryActionResult>{
 const auth=await requireAuthenticatedUser();if(!auth)return{error:'Please log in.'};try{requireInventory(auth)}catch{return{error:'Inventory authorization required.'}}
 if(!Number.isSafeInteger(input.reservationId)||input.reservationId<1||!Number.isSafeInteger(input.itemId)||input.itemId<1)return{error:'Invalid reservation or item.'}
 if(input.allocationId!==null&&(!Number.isSafeInteger(input.allocationId)||input.allocationId<1))return{error:'Invalid allocation.'}
 if(!Number.isFinite(input.quantity)||input.quantity<=0)return{error:'Enter a positive usage quantity.'}
 if(!Number.isFinite(input.returnedQuantity)||input.returnedQuantity<0)return{error:'Returned quantity cannot be negative.'}
 if(!validRequestKey(input.requestKey))return{error:'Invalid usage request key.'}
 if(input.reason.trim().length>500)return{error:'Usage reason is too long.'}
 const {error}=await auth.supabase.rpc('inventory_record_usage',{p_reservation_id:input.reservationId,p_item_id:input.itemId,p_allocation_id:input.allocationId,p_quantity:input.quantity,p_returned_quantity:input.returnedQuantity,p_request_key:input.requestKey,p_reason:input.reason.trim()||null})
 if(error)return{error:error.message||'Actual usage could not be recorded.'}
 revalidatePath('/inventory/usage');revalidatePath('/inventory/movements');revalidatePath('/inventory/items');revalidatePath('/inventory');return{success:true}
}

export async function inventoryRecordEquipment(input:{reservationId:number;itemId:number;allocatedQuantity:number;returnedQuantity:number;damagedQuantity:number;lostQuantity:number;requestKey:string;notes:string}):Promise<InventoryActionResult>{
 const auth=await requireAuthenticatedUser();if(!auth)return{error:'Please log in.'};try{requireInventory(auth)}catch{return{error:'Inventory authorization required.'}}
 if(!Number.isSafeInteger(input.reservationId)||input.reservationId<1||!Number.isSafeInteger(input.itemId)||input.itemId<1)return{error:'Invalid reservation or item.'}
 for(const quantity of [input.allocatedQuantity,input.returnedQuantity,input.damagedQuantity,input.lostQuantity])if(!Number.isFinite(quantity)||quantity<0)return{error:'Equipment quantities cannot be negative.'}
 if(input.allocatedQuantity<=0)return{error:'Enter a positive allocated quantity.'}
 if(input.returnedQuantity+input.damagedQuantity+input.lostQuantity>input.allocatedQuantity)return{error:'Equipment outcome quantities exceed allocated quantity.'}
 if(!validRequestKey(input.requestKey))return{error:'Invalid equipment request key.'}
 if(input.notes.length>1000)return{error:'Equipment notes are too long.'}
 const {error}=await auth.supabase.rpc('inventory_record_equipment',{p_reservation_id:input.reservationId,p_item_id:input.itemId,p_allocated_quantity:input.allocatedQuantity,p_returned_quantity:input.returnedQuantity,p_damaged_quantity:input.damagedQuantity,p_lost_quantity:input.lostQuantity,p_request_key:input.requestKey,p_notes:input.notes.trim()||null})
 if(error)return{error:error.message||'Equipment could not be recorded.'}
 revalidatePath('/inventory/equipment');revalidatePath('/inventory/items');revalidatePath('/inventory');return{success:true}
}

export async function inventoryReturnEquipment(input:{assignmentId:number;returnedQuantity:number;damagedQuantity:number;lostQuantity:number;requestKey:string;notes:string}):Promise<InventoryActionResult>{
 const auth=await requireAuthenticatedUser();if(!auth)return{error:'Please log in.'};try{requireInventory(auth)}catch{return{error:'Inventory authorization required.'}}
 if(!Number.isSafeInteger(input.assignmentId)||input.assignmentId<1)return{error:'Invalid equipment assignment.'}
 for(const quantity of [input.returnedQuantity,input.damagedQuantity,input.lostQuantity])if(!Number.isFinite(quantity)||quantity<0)return{error:'Equipment quantities cannot be negative.'}
 if(!validRequestKey(input.requestKey))return{error:'Invalid equipment return request key.'}
 if(input.returnedQuantity+input.damagedQuantity+input.lostQuantity<=0)return{error:'Record at least one returned, damaged, or lost quantity.'}
 if(input.notes.length>1000)return{error:'Equipment notes are too long.'}
 const {error}=await auth.supabase.rpc('inventory_return_equipment',{p_assignment_id:input.assignmentId,p_returned_quantity:input.returnedQuantity,p_damaged_quantity:input.damagedQuantity,p_lost_quantity:input.lostQuantity,p_request_key:input.requestKey,p_notes:input.notes.trim()||null})
 if(error)return{error:error.message||'Equipment return could not be recorded.'}
 revalidatePath('/inventory/equipment');revalidatePath('/inventory/items');revalidatePath('/inventory/movements');revalidatePath('/inventory');return{success:true}
}
