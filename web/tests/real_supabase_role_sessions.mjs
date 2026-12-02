import fs from 'node:fs'
import crypto from 'node:crypto'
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

const runPsql = (sql) => {
  const result = spawnSync('docker', ['exec', '-i', 'supabase_db_web', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
    input: sql,
    encoding: 'utf8',
    timeout: 120000,
  })
  if (result.status !== 0) throw new Error(`Local PostgreSQL setup/cleanup failed: ${result.stderr || result.stdout}`)
  return result.stdout
}

const runId = crypto.randomUUID().slice(0, 8)
const password = `Phase4-${crypto.randomUUID()}!`
const roles = {
  administrator: `phase4-admin-${runId}@local.test`,
  manager: `phase4-manager-${runId}@local.test`,
  inventory: `phase4-inventory-${runId}@local.test`,
  clientA: `phase4-client-a-${runId}@local.test`,
  clientB: `phase4-client-b-${runId}@local.test`,
}

const makeSession = () => createClient(url, publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})

const matrix = []
const record = (role, operation, expected, actual, pass) => {
  matrix.push({ role, operation, expected, actual, pass })
}

let users = {}
let reservationA
let reservationB
let paymentA
let paymentB
let proofPath
let acknowledgmentPath

const cleanup = () => {
  for (const key of ['administrator', 'manager', 'inventory', 'clientA', 'clientB']) {
    const session = users[key]?.client
    if (!session) continue
    session.storage.from('payment-receipts').list().then(({ data }) => {
      const owned = (data || []).map((item) => item.name).filter((name) =>
        name.includes(runId) || name.startsWith(`${users[key].id}/`)
      )
      if (owned.length) session.storage.from('payment-receipts').remove(owned)
    }).catch(() => {})
  }

  const ids = Object.values(users).filter(Boolean).map((u) => `'${u.id}'`).join(',')
  const emailPatterns = Object.values(roles).map((email) => `'${email}'`).join(',')
  runPsql(`
    begin;
    delete from public.reservation_payment_audit where reservation_id in (
      select id from public.reservations where event_type like 'PHASE4_%_${runId}'
    );
    delete from public.reservation_payments where reservation_id in (
      select id from public.reservations where event_type like 'PHASE4_%_${runId}'
    );
    delete from public.reservations where event_type like 'PHASE4_%_${runId}';
    ${ids ? `delete from auth.users where id in (${ids});` : ''}
    delete from auth.users where email in (${emailPatterns});
    commit;
  `)
}

try {
  for (const [key, email] of Object.entries(roles)) {
    const client = makeSession()
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { data: { full_name: `Phase4 ${key}` } },
    })
    if (error || !data.user) throw new Error(`Could not create temporary ${key} user`)
    users[key] = { id: data.user.id, client }
  }

  for (const [key, email] of Object.entries(roles)) {
    const client = users[key].client
    const { data, error } = await client.auth.signInWithPassword({ email, password })
    if (error || !data.user) throw new Error(`Could not authenticate temporary ${key} session`)
  }

  const ids = {
    administrator: users.administrator.id,
    manager: users.manager.id,
    inventory: users.inventory.id,
    clientA: users.clientA.id,
    clientB: users.clientB.id,
  }
  const paymentKeyA = crypto.randomUUID()
  const paymentKeyB = crypto.randomUUID()
  proofPath = `${ids.clientA}/payments/phase4-proof-${runId}.pdf`
  acknowledgmentPath = `${ids.clientA}/acknowledgments/phase4-${runId}.txt`

  runPsql(`
    begin;
    update public.profiles set role='administrator' where id='${ids.administrator}';
    update public.profiles set role='manager' where id='${ids.manager}';
    update public.profiles set role='inventory' where id='${ids.inventory}';
    update public.profiles set role='client' where id='${ids.clientA}';
    update public.profiles set role='client' where id='${ids.clientB}';

    insert into public.reservations (
      user_id, package_id, event_type, event_date, event_time, guest_count,
      selected_items, equipment, total, status, payment_status
    )
    select '${ids.clientA}', id, 'PHASE4_CLIENT_A_${runId}', current_date + 30, '18:00', 10,
      '[]'::jsonb, '[]'::jsonb, 1000, 'pending', 'unpaid'
    from public.packages where active=true order by id limit 1;

    insert into public.reservations (
      user_id, package_id, event_type, event_date, event_time, guest_count,
      selected_items, equipment, total, status, payment_status
    )
    select '${ids.clientB}', id, 'PHASE4_CLIENT_B_${runId}', current_date + 31, '18:00', 10,
      '[]'::jsonb, '[]'::jsonb, 1000, 'pending', 'unpaid'
    from public.packages where active=true order by id limit 1;

    insert into public.reservation_payments (
      reservation_id, customer_id, amount, payment_method, payment_type,
      status, request_key
    )
    select r.id, '${ids.clientA}', 500, 'cash', 'down_payment',
      'pending_verification', '${paymentKeyA}'
    from public.reservations r
    where r.event_type='PHASE4_CLIENT_A_${runId}';

    insert into public.reservation_payments (
      reservation_id, customer_id, amount, payment_method, payment_type,
      status, request_key
    )
    select r.id, '${ids.clientA}', 250, 'cash', 'balance_payment',
      'pending_verification', '${paymentKeyB}'
    from public.reservations r
    where r.event_type='PHASE4_CLIENT_A_${runId}';

    commit;
  `)

  const manager = users.manager.client
  const administrator = users.administrator.client
  const inventory = users.inventory.client
  const clientA = users.clientA.client
  const clientB = users.clientB.client

  const managerReservations = await manager.from('reservations').select('id,event_type,status').order('id')
  reservationA = (managerReservations.data || []).find((r) => r.event_type === `PHASE4_CLIENT_A_${runId}`)
  reservationB = (managerReservations.data || []).find((r) => r.event_type === `PHASE4_CLIENT_B_${runId}`)
  if (!reservationA || !reservationB) throw new Error('Could not locate isolated test reservations')

  const managerPayments = await manager.from('reservation_payments').select('id,reservation_id,status').order('id')
  const paymentsA = (managerPayments.data || []).filter((p) => p.reservation_id === reservationA.id)
  paymentA = paymentsA.find((p) => p.status === 'pending_verification')
  paymentB = paymentsA.filter((p) => p.status === 'pending_verification').at(-1)
  if (!paymentA || !paymentB) throw new Error('Could not locate isolated test payments')

  // Administrator direct reservation denial and RPC denial.
  const adminDirectUpdate = await administrator.from('reservations').update({ status: 'approved' }).eq('id', reservationA.id)
  record('Administrator', 'Direct update reservation status', 'Denied', adminDirectUpdate.error ? 'Denied' : 'Unexpected success', !!adminDirectUpdate.error)

  const adminRpcUpdate = await administrator.rpc('manage_reservation_status', { p_reservation_id: reservationA.id, p_status: 'rejected', p_reason: 'Phase4 test' })
  record('Administrator', 'approve/reject reservation RPC', 'Denied', adminRpcUpdate.error ? 'Denied' : 'Unexpected success', !!adminRpcUpdate.error)

  // Administrator payment denial.
  const adminVerify = await administrator.rpc('verify_reservation_payment', { p_payment_id: paymentA.id, p_decision: 'verified', p_reason: 'Phase4 test' })
  record('Administrator', 'verify payment RPC', 'Denied', adminVerify.error ? 'Denied' : 'Unexpected success', !!adminVerify.error)

  const adminReject = await administrator.rpc('verify_reservation_payment', { p_payment_id: paymentB.id, p_decision: 'rejected', p_reason: 'Phase4 test' })
  record('Administrator', 'reject payment RPC', 'Denied', adminReject.error ? 'Denied' : 'Unexpected success', !!adminReject.error)

  const adminRecord = await administrator.rpc('record_admin_reservation_payment', {
    p_reservation_id: reservationB.id,
    p_amount: null,
    p_payment_type: 'down_payment',
    p_payment_method: 'cash',
    p_reference_number: 'PHASE4-ADMIN-DENIED',
    p_reason: 'Phase4 test',
    p_request_key: crypto.randomUUID(),
  })
  record('Administrator', 'record in-person payment RPC', 'Denied', adminRecord.error ? 'Denied' : 'Unexpected success', !!adminRecord.error)

  // Inventory payment/reservation denial.
  const inventoryUpdate = await inventory.rpc('manage_reservation_status', { p_reservation_id: reservationA.id, p_status: 'approved', p_reason: 'Phase4 test' })
  record('Inventory', 'approve reservation RPC', 'Denied', inventoryUpdate.error ? 'Denied' : 'Unexpected success', !!inventoryUpdate.error)

  const inventoryVerify = await inventory.rpc('verify_reservation_payment', { p_payment_id: paymentA.id, p_decision: 'verified', p_reason: 'Phase4 test' })
  record('Inventory', 'verify payment RPC', 'Denied', inventoryVerify.error ? 'Denied' : 'Unexpected success', !!inventoryVerify.error)

  // Manager authorized operations.
  const managerApprove = await manager.rpc('manage_reservation_status', { p_reservation_id: reservationA.id, p_status: 'approved', p_reason: 'Phase4 manager approval test' })
  record('Manager', 'approve reservation RPC', 'Allowed', managerApprove.error ? `Denied: ${managerApprove.error.message}` : 'Allowed', !managerApprove.error)

  const managerVerify = await manager.rpc('verify_reservation_payment', { p_payment_id: paymentA.id, p_decision: 'verified', p_reason: 'Phase4 manager verification test' })
  record('Manager', 'verify payment RPC', 'Allowed', managerVerify.error ? `Denied: ${managerVerify.error.message}` : 'Allowed', !managerVerify.error)

  const managerReject = await manager.rpc('verify_reservation_payment', { p_payment_id: paymentB.id, p_decision: 'rejected', p_reason: 'Phase4 manager rejection test' })
  record('Manager', 'reject payment RPC', 'Allowed', managerReject.error ? `Denied: ${managerReject.error.message}` : 'Allowed', !managerReject.error)

  const managerRecord = await manager.rpc('record_admin_reservation_payment', {
    p_reservation_id: reservationB.id,
    p_amount: null,
    p_payment_type: 'down_payment',
    p_payment_method: 'cash',
    p_reference_number: 'PHASE4-MANAGER',
    p_reason: 'Phase4 manager recording test',
    p_request_key: crypto.randomUUID(),
  })
  record('Manager', 'record in-person payment RPC', 'Allowed', managerRecord.error ? `Denied: ${managerRecord.error.message}` : 'Allowed', !managerRecord.error)

  // Client ownership isolation.
  const ownProfile = await clientA.from('profiles').select('id,role').eq('id', ids.clientA).single()
  record('Client A', 'read own profile', 'Allowed', ownProfile.error ? 'Denied' : 'Allowed', !ownProfile.error)

  const crossProfile = await clientA.from('profiles').select('id,role').eq('id', ids.clientB).maybeSingle()
  record('Client A', 'read another client profile', 'Denied', crossProfile.data ? 'Unexpected success' : 'Denied', !crossProfile.data && !crossProfile.error)

  const ownReservations = await clientA.from('reservations').select('id,event_type').eq('id', reservationA.id)
  record('Client A', 'read own reservation', 'Allowed', ownReservations.error ? 'Denied' : 'Allowed', !ownReservations.error && ownReservations.data?.length === 1)

  const crossReservations = await clientA.from('reservations').select('id,event_type').eq('id', reservationB.id)
  record('Client A', 'read another client reservation', 'Denied', crossReservations.data?.length ? 'Unexpected success' : 'Denied', crossReservations.data?.length === 0)

  const ownPayments = await clientA.from('reservation_payments').select('id,reservation_id').eq('reservation_id', reservationA.id)
  record('Client A', 'read own payments', 'Allowed', ownPayments.error ? 'Denied' : 'Allowed', !ownPayments.error)

  const crossPayments = await clientA.from('reservation_payments').select('id,reservation_id').eq('reservation_id', reservationB.id)
  record('Client A', 'read another client payments', 'Denied', crossPayments.data?.length ? 'Unexpected success' : 'Denied', crossPayments.data?.length === 0)

  // Anonymous private record reads.
  const anonymous = makeSession()
  const anonReservations = await anonymous.from('reservations').select('id').eq('id', reservationA.id)
  record('Anonymous', 'read private reservation', 'Denied', anonReservations.data?.length ? 'Unexpected success' : 'Denied', !anonReservations.error && anonReservations.data?.length === 0)

  // Storage tests.
  const proofUpload = await clientA.storage.from('payment-receipts').upload(proofPath, Buffer.from('%PDF-1.4\nPhase4 test\n%%EOF'), {
    contentType: 'application/pdf', upsert: false,
  })
  record('Client A', 'upload own payment proof', 'Allowed', proofUpload.error ? `Denied: ${proofUpload.error.message}` : 'Allowed', !proofUpload.error)

  const ownSigned = await clientA.storage.from('payment-receipts').createSignedUrl(proofPath, 300)
  record('Client A', 'read own payment proof', 'Allowed', ownSigned.error ? `Denied: ${ownSigned.error.message}` : 'Allowed', !ownSigned.error)

  const crossSigned = await clientB.storage.from('payment-receipts').createSignedUrl(proofPath, 300)
  record('Client B', 'read another client proof', 'Denied', crossSigned.error ? 'Denied' : 'Unexpected success', !!crossSigned.error)

  const adminSigned = await administrator.storage.from('payment-receipts').createSignedUrl(proofPath, 300)
  record('Administrator', 'read Manager-only proof', 'Denied', adminSigned.error ? 'Denied' : 'Unexpected success', !!adminSigned.error)

  const inventorySigned = await inventory.storage.from('payment-receipts').createSignedUrl(proofPath, 300)
  record('Inventory', 'read Client proof', 'Denied', inventorySigned.error ? 'Denied' : 'Unexpected success', !!inventorySigned.error)

  const managerSigned = await manager.storage.from('payment-receipts').createSignedUrl(proofPath, 300)
  record('Manager', 'read payment proof for verification', 'Allowed', managerSigned.error ? `Denied: ${managerSigned.error.message}` : 'Allowed', !managerSigned.error)

  const anonSigned = await anonymous.storage.from('payment-receipts').createSignedUrl(proofPath, 300)
  record('Anonymous', 'read private payment proof', 'Denied', anonSigned.error ? 'Denied' : 'Unexpected success', !!anonSigned.error)

  const acknowledgmentUpload = await manager.storage.from('payment-receipts').upload(acknowledgmentPath, Buffer.from('Phase4 acknowledgment'), {
    contentType: 'text/plain', upsert: false,
  })
  record('Manager', 'upload payment acknowledgment', 'Allowed', acknowledgmentUpload.error ? `Denied: ${acknowledgmentUpload.error.message}` : 'Allowed', !acknowledgmentUpload.error)

  const ownAckSigned = await clientA.storage.from('payment-receipts').createSignedUrl(acknowledgmentPath, 300)
  record('Client A', 'read own acknowledgment', 'Allowed', ownAckSigned.error ? `Denied: ${ownAckSigned.error.message}` : 'Allowed', !ownAckSigned.error)

  const adminAckSigned = await administrator.storage.from('payment-receipts').createSignedUrl(acknowledgmentPath, 300)
  record('Administrator', 'read payment acknowledgment', 'Denied', adminAckSigned.error ? 'Denied' : 'Unexpected success', !!adminAckSigned.error)

  const inventoryAckSigned = await inventory.storage.from('payment-receipts').createSignedUrl(acknowledgmentPath, 300)
  record('Inventory', 'read payment acknowledgment', 'Denied', inventoryAckSigned.error ? 'Denied' : 'Unexpected success', !!inventoryAckSigned.error)

  const inventoryUpload = await inventory.storage.from('payment-receipts').upload(`${ids.inventory}/acknowledgments/phase4.txt`, Buffer.from('denied'), {
    contentType: 'text/plain', upsert: false,
  })
  record('Inventory', 'upload acknowledgment', 'Denied', inventoryUpload.error ? 'Denied' : 'Unexpected success', !!inventoryUpload.error)

  const adminUpload = await administrator.storage.from('payment-receipts').upload(`${ids.administrator}/acknowledgments/phase4.txt`, Buffer.from('denied'), {
    contentType: 'text/plain', upsert: false,
  })
  record('Administrator', 'upload acknowledgment', 'Denied', adminUpload.error ? 'Denied' : 'Unexpected success', !!adminUpload.error)

  const crossDelete = await clientB.storage.from('payment-receipts').remove([proofPath])
  const crossDeleteCheck = await clientA.storage.from('payment-receipts').createSignedUrl(proofPath, 300)
  record('Client B', 'delete another client proof', 'Denied', !crossDelete.error && crossDeleteCheck.error ? 'Delete allowed but object removed' : 'Denied', !!crossDelete.error || !!crossDeleteCheck.signedUrl)

  const ownDelete = await clientA.storage.from('payment-receipts').remove([proofPath])
  record('Client A', 'delete own unreferenced proof', 'Allowed', ownDelete.error ? `Denied: ${ownDelete.error.message}` : 'Allowed', !ownDelete.error)

  // Append-only direct modification checks.
  const paymentAuditUpdate = await administrator.from('reservation_payment_audit').update({ reason: 'tampered' }).not('id', 'is', null)
  record('Administrator', 'modify append-only payment audit', 'Denied', paymentAuditUpdate.error ? 'Denied' : 'Unexpected success', !!paymentAuditUpdate.error)

  const statusHistoryUpdate = await manager.from('reservation_status_history').update({ reason: 'tampered' }).not('id', 'is', null)
  record('Manager', 'modify append-only status history', 'Denied', statusHistoryUpdate.error ? 'Denied' : 'Unexpected success', !!statusHistoryUpdate.error)

  console.log(JSON.stringify(matrix, null, 2))

  const failures = matrix.filter((item) => !item.pass)
  if (failures.length) {
    process.exitCode = 2
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Unknown verification error')
  process.exitCode = 1
} finally {
  cleanup()
}
