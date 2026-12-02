import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const envText = fs.readFileSync('.env.local', 'utf8')
const readEnv = (name) => {
  const match = envText.match(new RegExp(`^${name}=(.*)$`, 'm'))
  if (!match) throw new Error(`Missing ${name}`)
  return match[1].replace(/^['"]|['"]$/g, '')
}

const url = readEnv('NEXT_PUBLIC_SUPABASE_URL')
const publishableKey = readEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
const runId = crypto.randomUUID().slice(0, 8)
const password = `Phase7-${crypto.randomUUID()}!`
const roles = {
  inventory: `phase7-inventory-${runId}@local.test`,
  manager: `phase7-manager-${runId}@local.test`,
  client: `phase7-client-${runId}@local.test`,
}
const users = {}
const matrix = []
const record = (operation, pass) => matrix.push({ operation, pass })
const makeSession = () => createClient(url, publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})
const runPsql = (sql) => {
  const result = spawnSync('docker', ['exec', '-i', 'supabase_db_web', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
    input: sql,
    encoding: 'utf8',
    timeout: 120000,
  })
  if (result.status !== 0) throw new Error(`Local PostgreSQL fixture operation failed: ${result.stderr || result.stdout}`)
  return result.stdout
}
const ok = (result, message) => {
  if (result.error) throw new Error(`${message}: ${result.error.message}`)
  return result.data
}
const expectError = (result, message) => {
  assert.ok(result.error, message)
}
const getStock = async (client, itemId) => {
  const row = ok(await client.from('inventory_items').select('stock_quantity').eq('id', itemId).single(), 'Read inventory stock')
  return Number(row.stock_quantity)
}

const cleanup = () => {
  const ids = Object.values(users).map((user) => `'${user.id}'`).join(',')
  const emails = Object.values(roles).map((email) => `'${email}'`).join(',')
  runPsql(`
    begin;
    alter table public.inventory_movements disable trigger inventory_movements_append_only;
    alter table public.reservation_inventory_usage disable trigger reservation_usage_append_only;
    alter table public.inventory_allocation_history disable trigger inventory_allocation_history_append_only;
    alter table public.equipment_return_history disable trigger equipment_return_history_append_only;
    delete from public.inventory_allocation_history where allocation_id in (select id from public.reservation_inventory_allocations where item_id in (select id from public.inventory_items where name like 'PHASE7-${runId}-%'));
    delete from public.equipment_return_history where assignment_id in (select id from public.equipment_assignments where item_id in (select id from public.inventory_items where name like 'PHASE7-${runId}-%'));
    delete from public.reservation_inventory_usage where item_id in (select id from public.inventory_items where name like 'PHASE7-${runId}-%');
    delete from public.inventory_movements where item_id in (select id from public.inventory_items where name like 'PHASE7-${runId}-%');
    delete from public.equipment_assignments where item_id in (select id from public.inventory_items where name like 'PHASE7-${runId}-%');
    delete from public.reservation_inventory_allocations where item_id in (select id from public.inventory_items where name like 'PHASE7-${runId}-%');
    delete from public.inventory_items where name like 'PHASE7-${runId}-%';
    delete from public.inventory_categories where name='PHASE7-${runId}-category';
    delete from public.reservations where event_type like 'PHASE7_${runId}_%';
    ${ids ? `delete from auth.users where id in (${ids});` : ''}
    delete from auth.users where email in (${emails});
    alter table public.inventory_movements enable trigger inventory_movements_append_only;
    alter table public.reservation_inventory_usage enable trigger reservation_usage_append_only;
    alter table public.inventory_allocation_history enable trigger inventory_allocation_history_append_only;
    alter table public.equipment_return_history enable trigger equipment_return_history_append_only;
    commit;
  `)
}

try {
  for (const [role, email] of Object.entries(roles)) {
    const client = makeSession()
    const { data, error } = await client.auth.signUp({ email, password, options: { data: { full_name: `Phase7 ${role}` } } })
    if (error || !data.user) throw new Error(`Could not create temporary ${role} user`)
    const signedIn = await client.auth.signInWithPassword({ email, password })
    if (signedIn.error || !signedIn.data.user) throw new Error(`Could not authenticate temporary ${role} session`)
    users[role] = { id: data.user.id, client }
  }

  runPsql(`
    begin;
    update public.profiles set role='inventory' where id='${users.inventory.id}';
    update public.profiles set role='manager' where id='${users.manager.id}';
    update public.profiles set role='client' where id='${users.client.id}';
    insert into public.reservations(user_id,package_id,event_type,event_date,event_time,guest_count,selected_items,equipment,total,status,payment_status)
    select '${users.client.id}',p.id,'PHASE7_${runId}_' || n,current_date+30+n,'18:00',10,'[]'::jsonb,'[]'::jsonb,1000,'approved','unpaid'
    from public.packages p cross join generate_series(1,3) as n
    where p.active=true order by p.id limit 3;
    commit;
  `)

  const inventory = users.inventory.client
  const manager = users.manager.client
  const client = users.client.client
  const reservations = ok(await inventory.rpc('inventory_get_upcoming_reservations', { p_limit: 100, p_offset: 0 }), 'Read approved reservations')
    .filter((reservation) => reservation.event_type?.startsWith(`PHASE7_${runId}_`))
  assert.equal(reservations.length, 3, 'Three approved test reservations should be available')
  record('Approved reservation fixture', true)

  const unauthorizedRpc = await manager.rpc('inventory_get_dashboard')
  expectError(unauthorizedRpc, 'Manager must not access the Inventory dashboard RPC')
  const deniedCreate = await manager.rpc('inventory_create_category', { p_name: `PHASE7-${runId}-denied`, p_description: null })
  expectError(deniedCreate, 'Manager must not create Inventory categories')
  const deniedClient = await client.rpc('inventory_get_dashboard')
  expectError(deniedClient, 'Client must not access the Inventory dashboard RPC')
  record('Manager and Client role denial', true)

  const categoryId = ok(await inventory.rpc('inventory_create_category', { p_name: `PHASE7-${runId}-category`, p_description: null }), 'Create test category')
  const consumableId = ok(await inventory.rpc('inventory_create_item', {
    p_category_id: categoryId,
    p_name: `PHASE7-${runId}-consumable`,
    p_description: null,
    p_item_type: 'consumable',
    p_unit: 'portion',
    p_low_stock_threshold: null,
  }), 'Create test consumable')
  const equipmentId = ok(await inventory.rpc('inventory_create_item', {
    p_category_id: categoryId,
    p_name: `PHASE7-${runId}-equipment`,
    p_description: null,
    p_item_type: 'equipment',
    p_unit: 'piece',
    p_low_stock_threshold: null,
  }), 'Create test equipment')
  assert.equal(await getStock(inventory, consumableId), 0, 'New consumables must have zero opening stock')
  assert.equal(await getStock(inventory, equipmentId), 0, 'New equipment must have zero opening stock')
  record('No seeded opening stock', true)

  const movementKey = crypto.randomUUID()
  const movementInput = { p_item_id: consumableId, p_movement_type: 'incoming', p_quantity: 10, p_reason: 'Phase 7 acceptance receipt', p_reservation_id: null, p_request_key: movementKey }
  const movementId = ok(await inventory.rpc('inventory_adjust_stock', movementInput), 'Receive consumable stock')
  assert.equal(ok(await inventory.rpc('inventory_adjust_stock', movementInput), 'Replay receipt'), movementId, 'Same movement key and payload must be idempotent')
  expectError(await inventory.rpc('inventory_adjust_stock', { ...movementInput, p_quantity: 12 }), 'Changed movement payload must be rejected')
  assert.equal(await getStock(inventory, consumableId), 10, 'Movement replay must not apply stock twice')
  const movementRows = ok(await inventory.from('inventory_movements').select('id').eq('reference_id', movementKey), 'Read movement history')
  assert.equal(movementRows.length, 1, 'Movement replay must write exactly one history row')
  record('Stock movement idempotency', true)

  const allocationKey = crypto.randomUUID()
  const allocationInput = { p_reservation_id: reservations[0].reservation_id, p_item_id: consumableId, p_quantity: 5, p_request_key: allocationKey }
  const allocationId = ok(await inventory.rpc('inventory_allocate_reservation', allocationInput), 'Create planning allocation')
  assert.equal(ok(await inventory.rpc('inventory_allocate_reservation', allocationInput), 'Replay planning allocation'), allocationId)
  assert.equal(await getStock(inventory, consumableId), 10, 'Planning allocations must not deduct stock')
  record('Planning allocation preserves stock', true)

  const raceInputs = [reservations[1], reservations[2]].map((reservation) => ({
    p_reservation_id: reservation.reservation_id,
    p_item_id: consumableId,
    p_quantity: 3,
    p_request_key: crypto.randomUUID(),
  }))
  const raceResults = await Promise.all(raceInputs.map((input) => inventory.rpc('inventory_allocate_reservation', input)))
  assert.equal(raceResults.filter((result) => !result.error).length, 1, 'Only one concurrent allocation can consume the remaining availability')
  assert.equal(raceResults.filter((result) => result.error).length, 1, 'The competing allocation must be rejected')
  const winningAllocation = raceResults.find((result) => !result.error)
  assert.ok(winningAllocation.data)
  record('Concurrent allocation limit', true)

  expectError(await inventory.rpc('inventory_adjust_stock', {
    p_item_id: consumableId,
    p_movement_type: 'outgoing',
    p_quantity: 3,
    p_reason: 'Phase 7 committed stock check',
    p_reservation_id: null,
    p_request_key: crypto.randomUUID(),
  }), 'Outgoing movement must not invalidate committed allocations')
  assert.equal(await getStock(inventory, consumableId), 10, 'Rejected outgoing movement must preserve stock')
  ok(await inventory.rpc('inventory_cancel_allocation', { p_allocation_id: winningAllocation.data, p_reason: 'Free test allocation' }), 'Cancel competing allocation')
  const allocationHistory = ok(await inventory.from('inventory_allocation_history').select('id,new_status').eq('allocation_id', winningAllocation.data), 'Read cancellation history')
  assert.equal(allocationHistory.at(-1)?.new_status, 'cancelled', 'Cancellation must be auditable')
  record('Committed stock and cancellation history', true)

  const usageKey = crypto.randomUUID()
  const usageInput = {
    p_reservation_id: reservations[0].reservation_id,
    p_item_id: consumableId,
    p_allocation_id: allocationId,
    p_quantity: 2,
    p_returned_quantity: 3,
    p_request_key: usageKey,
    p_reason: 'Phase 7 event consumption',
  }
  const usageId = ok(await inventory.rpc('inventory_record_usage', usageInput), 'Record actual usage')
  assert.equal(ok(await inventory.rpc('inventory_record_usage', usageInput), 'Replay actual usage'), usageId)
  expectError(await inventory.rpc('inventory_record_usage', { ...usageInput, p_quantity: 1 }), 'Changed usage payload must be rejected')
  assert.equal(await getStock(inventory, consumableId), 8, 'Only consumed quantity should reduce on-hand stock')
  const completedAllocation = ok(await inventory.from('reservation_inventory_allocations').select('status').eq('id', allocationId).single(), 'Read completed allocation')
  assert.equal(completedAllocation.status, 'completed')
  record('Actual usage and unused quantity', true)

  expectError(await inventory.rpc('inventory_adjust_stock', {
    p_item_id: consumableId,
    p_movement_type: 'outgoing',
    p_quantity: 20,
    p_reason: 'Phase 7 negative stock check',
    p_reservation_id: null,
    p_request_key: crypto.randomUUID(),
  }), 'Movement must not create negative stock')
  assert.equal(await getStock(inventory, consumableId), 8)
  record('Negative stock prevention', true)

  const equipmentMovementKey = crypto.randomUUID()
  ok(await inventory.rpc('inventory_adjust_stock', {
    p_item_id: equipmentId,
    p_movement_type: 'incoming',
    p_quantity: 4,
    p_reason: 'Phase 7 equipment receipt',
    p_reservation_id: null,
    p_request_key: equipmentMovementKey,
  }), 'Receive equipment stock')
  const checkoutKey = crypto.randomUUID()
  const checkoutInput = {
    p_reservation_id: reservations[0].reservation_id,
    p_item_id: equipmentId,
    p_allocated_quantity: 2,
    p_returned_quantity: 0,
    p_damaged_quantity: 0,
    p_lost_quantity: 0,
    p_request_key: checkoutKey,
    p_notes: 'Phase 7 equipment checkout',
  }
  const assignmentId = ok(await inventory.rpc('inventory_record_equipment', checkoutInput), 'Check out equipment')
  assert.equal(ok(await inventory.rpc('inventory_record_equipment', checkoutInput), 'Replay equipment checkout'), assignmentId)
  expectError(await inventory.rpc('inventory_record_equipment', { ...checkoutInput, p_allocated_quantity: 3 }), 'Changed checkout payload must be rejected')
  record('Separate equipment checkout', true)

  const returnKey = crypto.randomUUID()
  const returnInput = { p_assignment_id: assignmentId, p_returned_quantity: 1, p_damaged_quantity: 1, p_lost_quantity: 0, p_request_key: returnKey, p_notes: 'Phase 7 mixed equipment return' }
  const returnId = ok(await inventory.rpc('inventory_return_equipment', returnInput), 'Record equipment return')
  assert.equal(ok(await inventory.rpc('inventory_return_equipment', returnInput), 'Replay equipment return'), returnId)
  expectError(await inventory.rpc('inventory_return_equipment', { ...returnInput, p_returned_quantity: 2 }), 'Changed return payload must be rejected')
  assert.equal(await getStock(inventory, equipmentId), 3, 'Only damaged/lost equipment should reduce owned stock')
  const returnMovements = ok(await inventory.from('inventory_movements').select('movement_type,previous_quantity,resulting_quantity').eq('reference_id', returnKey), 'Read equipment return movement history')
  assert.equal(returnMovements.length, 2, 'The mixed return should produce separate return and damage history rows')
  const damage = returnMovements.find((movement) => movement.movement_type === 'damage')
  assert.equal(Number(damage.previous_quantity), 4)
  assert.equal(Number(damage.resulting_quantity), 3)
  record('Equipment return audit and replay', true)

  const directWrite = await inventory.from('inventory_items').update({ stock_quantity: 99 }).eq('id', consumableId)
  expectError(directWrite, 'Inventory users must mutate stock only through guarded RPCs')
  assert.equal(await getStock(inventory, consumableId), 8)
  record('RLS blocks direct inventory writes', true)

  console.log(JSON.stringify({ passed: matrix.length, checks: matrix }, null, 2))
} finally {
  cleanup()
}
