import fs from 'node:fs'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const envText = fs.readFileSync('.env.local', 'utf8')
const readEnv = (name) => {
  const match = envText.match(new RegExp(`^${name}=(.*)$`, 'm'))
  return match ? match[1].replace(/^['"]|['"]$/g, '') : null
}
const url = readEnv('NEXT_PUBLIC_SUPABASE_URL')
const publishableKey = readEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')

const runPsql = (sql) => {
  const result = spawnSync('docker', ['exec', '-i', 'supabase_db_web', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
    input: sql,
    encoding: 'utf8',
    timeout: 120000,
  })
  if (result.status !== 0) throw new Error(`PostgreSQL test operation failed: ${result.stderr || result.stdout}`)
  return result.stdout
}

const makeSession = () => createClient(url, publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})

const runId = crypto.randomUUID().slice(0, 8)
const password = `Phase5-${crypto.randomUUID()}!`
const roles = {
  administrator: `phase5-admin-${runId}@local.test`,
  manager: `phase5-manager-${runId}@local.test`,
  inventory: `phase5-inventory-${runId}@local.test`,
  client: `phase5-client-${runId}@local.test`,
  target: `phase5-target-${runId}@local.test`,
}

const matrix = []
const record = (role, operation, expected, actual, pass) => matrix.push({ role, operation, expected, actual, pass })

let users = {}
let targetUserId
let testReservationId
let proofPath

const cleanup = () => {
  const ids = Object.values(users).filter(Boolean).map((u) => `'${u.id}'`).join(',')
  const emails = Object.values(roles).map((email) => `'${email}'`).join(',')
  runPsql(`
    begin;
    alter table public.role_history disable trigger role_history_append_only;
    alter table public.reservation_status_history disable trigger reservation_status_history_append_only;
    alter table public.reservation_payment_audit disable trigger reservation_payment_audit_append_only;

    delete from public.role_history where target_user_id in (${ids || "''::uuid"}) or actor_id in (${ids || "''::uuid"});
    delete from public.reservation_status_history where reservation_id in (
      select id from public.reservations where event_type like 'PHASE5_%_${runId}'
    );
    delete from public.reservation_payment_audit where reservation_id in (
      select id from public.reservations where event_type like 'PHASE5_%_${runId}'
    );
    delete from public.reservation_payments where reservation_id in (
      select id from public.reservations where event_type like 'PHASE5_%_${runId}'
    );
    delete from public.reservations where event_type like 'PHASE5_%_${runId}';

    alter table public.role_history enable trigger role_history_append_only;
    alter table public.reservation_status_history enable trigger reservation_status_history_append_only;
    alter table public.reservation_payment_audit enable trigger reservation_payment_audit_append_only;

    ${ids ? `delete from auth.users where id in (${ids});` : ''}
    delete from auth.users where email in (${emails});
    commit;
  `)
}

try {
  for (const [key, email] of Object.entries(roles)) {
    const client = makeSession()
    const { data, error } = await client.auth.signUp({ email, password, options: { data: { full_name: `Phase5 ${key}` } } })
    if (error || !data.user) throw new Error(`Could not create temporary ${key} user`)
    users[key] = { id: data.user.id, client }
  }

  const ids = Object.fromEntries(Object.entries(users).map(([key, value]) => [key, value.id]))
  targetUserId = ids.target

  runPsql(`
    begin;
    update public.profiles set role='administrator' where id='${ids.administrator}';
    update public.profiles set role='manager' where id='${ids.manager}';
    update public.profiles set role='inventory' where id='${ids.inventory}';
    update public.profiles set role='client' where id='${ids.client}';
    update public.profiles set role='client' where id='${ids.target}';

    insert into public.reservations (
      user_id, package_id, event_type, event_date, event_time, guest_count,
      selected_items, equipment, total, status, payment_status
    )
    select '${ids.client}', id, 'PHASE5_RESERVATION_${runId}', current_date + 30, '18:00', 10,
      '[]'::jsonb, '[]'::jsonb, 1000, 'pending', 'unpaid'
    from public.packages where active=true order by id limit 1;

    insert into public.reservation_payments (
      reservation_id, customer_id, amount, payment_method, payment_type,
      status, request_key
    )
    select r.id, '${ids.client}', 500, 'cash', 'down_payment', 'pending_verification', '${crypto.randomUUID()}'
    from public.reservations r
    where r.event_type='PHASE5_RESERVATION_${runId}';
    commit;
  `)

  for (const [key, email] of Object.entries(roles)) {
    const { data, error } = await users[key].client.auth.signInWithPassword({ email, password })
    if (error || !data.user) throw new Error(`Could not authenticate temporary ${key} session`)
  }

  const admin = users.administrator.client
  const manager = users.manager.client
  const inventory = users.inventory.client
  const client = users.client.client

  // Administrator page/report RPC boundaries.
  const adminDashboard = await admin.rpc('get_administrator_dashboard')
  record('Administrator', 'dashboard RPC', 'Allowed', adminDashboard.error ? 'Denied' : 'Allowed', !adminDashboard.error)

  const adminAccounts = await admin.rpc('get_administrator_accounts', { p_search: '', p_role: 'all', p_limit: 25, p_offset: 0 })
  record('Administrator', 'browse authorized account records', 'Allowed', adminAccounts.error ? 'Denied' : 'Allowed', !adminAccounts.error)

  const adminCount = await admin.rpc('get_administrator_account_count', { p_search: '', p_role: 'all' })
  record('Administrator', 'account count RPC', 'Allowed', adminCount.error ? 'Denied' : 'Allowed', !adminCount.error)

  const adminAudit = await admin.rpc('get_administrator_audit_feed', { p_limit: 50, p_offset: 0 })
  record('Administrator', 'audit feed RPC', 'Allowed', adminAudit.error ? 'Denied' : 'Allowed', !adminAudit.error)

  for (const [roleName, session] of [['Manager', manager], ['Inventory', inventory], ['Client', client]]) {
    const dashboard = await session.rpc('get_administrator_dashboard')
    record(roleName, 'dashboard RPC', 'Denied', dashboard.error ? 'Denied' : 'Unexpected success', !!dashboard.error)
    const accounts = await session.rpc('get_administrator_accounts', { p_search: '', p_role: 'all', p_limit: 25, p_offset: 0 })
    record(roleName, 'account records RPC', 'Denied', accounts.error ? 'Denied' : 'Unexpected success', !!accounts.error)
    const audit = await session.rpc('get_administrator_audit_feed', { p_limit: 50, p_offset: 0 })
    record(roleName, 'audit feed RPC', 'Denied', audit.error ? 'Denied' : 'Unexpected success', !!audit.error)
  }

  // Direct role assignment authorization and validation.
  const managerAssign = await manager.rpc('assign_staff_role', { p_target_user_id: targetUserId, p_role: 'manager', p_reason: 'Phase5 test' })
  record('Manager', 'assign role RPC', 'Denied', managerAssign.error ? 'Denied' : 'Unexpected success', !!managerAssign.error)

  const inventoryAssign = await inventory.rpc('assign_staff_role', { p_target_user_id: targetUserId, p_role: 'inventory', p_reason: 'Phase5 test' })
  record('Inventory', 'assign role RPC', 'Denied', inventoryAssign.error ? 'Denied' : 'Unexpected success', !!inventoryAssign.error)

  const clientAssign = await client.rpc('assign_staff_role', { p_target_user_id: targetUserId, p_role: 'manager', p_reason: 'Phase5 test' })
  record('Client', 'assign role RPC', 'Denied', clientAssign.error ? 'Denied' : 'Unexpected success', !!clientAssign.error)

  const blankReason = await admin.rpc('assign_staff_role', { p_target_user_id: targetUserId, p_role: 'manager', p_reason: '   ' })
  record('Administrator', 'blank role-change reason', 'Denied', blankReason.error ? 'Denied' : 'Unexpected success', !!blankReason.error)

  const invalidRole = await admin.rpc('assign_staff_role', { p_target_user_id: targetUserId, p_role: 'superuser', p_reason: 'Phase5 test' })
  record('Administrator', 'invalid role value', 'Denied', invalidRole.error ? 'Denied' : 'Unexpected success', !!invalidRole.error)

  const validChange = await admin.rpc('assign_staff_role', { p_target_user_id: targetUserId, p_role: 'manager', p_reason: 'Phase5 verified role change' })
  record('Administrator', 'valid role change', 'Allowed', validChange.error ? `Denied: ${validChange.error.message}` : 'Allowed', !validChange.error)

  // Exactly one immutable role-history entry.
  const historyAfter = await admin.from('role_history').select('id,target_user_id,previous_role,new_role,reason').eq('target_user_id', targetUserId)
  const historyRows = historyAfter.data || []
  record('Administrator', 'role history exactly one entry', 'One entry', `${historyRows.length} entry/entries`, historyRows.length === 1)

  const historyUpdate = await admin.from('role_history').update({ reason: 'tampered' }).eq('target_user_id', targetUserId)
  record('Administrator', 'update role history', 'Denied', historyUpdate.error ? 'Denied' : 'Unexpected success', !!historyUpdate.error)

  const historyDelete = await admin.from('role_history').delete().eq('target_user_id', targetUserId)
  record('Administrator', 'delete role history', 'Denied', historyDelete.error ? 'Denied' : 'Unexpected success', !!historyDelete.error)

  // Self-demotion and last-Administrator safeguards.
  const selfDemote = await admin.rpc('assign_staff_role', { p_target_user_id: ids.administrator, p_role: 'client', p_reason: 'Phase5 self-demotion test' })
  record('Administrator', 'self demotion', 'Denied', selfDemote.error ? 'Denied' : 'Unexpected success', !!selfDemote.error)

  // Administrator cannot operate reservations or payments.
  const reservationStatus = await admin.rpc('manage_reservation_status', { p_reservation_id: 1, p_status: 'approved', p_reason: 'Phase5 denied test' })
  record('Administrator', 'approve reservation RPC', 'Denied', reservationStatus.error ? 'Denied' : 'Unexpected success', !!reservationStatus.error)

  const reservation = await admin.from('reservations').select('id,event_type,status').like('event_type', `PHASE5_RESERVATION_${runId}`).limit(1).maybeSingle()
  testReservationId = reservation.data?.id || null
  if (testReservationId) {
    const adminPaymentVerify = await admin.rpc('verify_reservation_payment', { p_payment_id: 1, p_decision: 'verified', p_reason: 'Phase5 denied test' })
    record('Administrator', 'verify payment RPC', 'Denied', adminPaymentVerify.error ? 'Denied' : 'Unexpected success', !!adminPaymentVerify.error)
    const adminPaymentRecord = await admin.rpc('record_admin_reservation_payment', {
      p_reservation_id: testReservationId,
      p_amount: null,
      p_payment_type: 'down_payment',
      p_payment_method: 'cash',
      p_reference_number: 'PHASE5-DENIED',
      p_reason: 'Phase5 denied test',
      p_request_key: crypto.randomUUID(),
    })
    record('Administrator', 'record in-person payment RPC', 'Denied', adminPaymentRecord.error ? 'Denied' : 'Unexpected success', !!adminPaymentRecord.error)
  }

  // Anonymous reservation assertion with isolated test record.
  const anonymous = makeSession()
  const anonReservation = testReservationId
    ? await anonymous.from('reservations').select('id').eq('id', testReservationId)
    : { data: [], error: null }
  record('Anonymous', 'read isolated private reservation', 'Denied', !anonReservation.error && anonReservation.data?.length === 0 ? 'Denied' : 'Unexpected success', !anonReservation.error && anonReservation.data?.length === 0)

  // Storage proof and acknowledgment privacy.
  proofPath = `${ids.client}/payments/phase5-proof-${runId}.pdf`
  const proofUpload = await client.storage.from('payment-receipts').upload(proofPath, Buffer.from('%PDF-1.4\nPhase5 test\n%%EOF'), { contentType: 'application/pdf', upsert: false })
  record('Client', 'upload own proof', 'Allowed', proofUpload.error ? `Denied: ${proofUpload.error.message}` : 'Allowed', !proofUpload.error)

  const adminProof = await admin.storage.from('payment-receipts').createSignedUrl(proofPath, 300)
  record('Administrator', 'access private proof', 'Denied', adminProof.error ? 'Denied' : 'Unexpected success', !!adminProof.error)

  const adminAcknowledgment = await admin.storage.from('payment-receipts').createSignedUrl(`${ids.client}/acknowledgments/phase5-${runId}.txt`, 300)
  record('Administrator', 'access private acknowledgment', 'Denied', adminAcknowledgment.error ? 'Denied' : 'Unexpected success', !!adminAcknowledgment.error)

  // Report privacy and pagination/filter authorization.
  const dashboardData = adminDashboard.data
  const dashboardJson = JSON.stringify(dashboardData || {})
  const reportHasPaths = /receipt|acknowledgment|proof/i.test(dashboardJson)
  record('Administrator', 'dashboard contains no proof/private paths', 'No proof fields', reportHasPaths ? 'Private field names found' : 'No proof/private fields', !reportHasPaths)

  const adminInvalidLimit = await admin.rpc('get_administrator_accounts', { p_search: '', p_role: 'all', p_limit: 101, p_offset: 0 })
  record('Administrator', 'invalid pagination limit', 'Denied', adminInvalidLimit.error ? 'Denied' : 'Unexpected success', !!adminInvalidLimit.error)

  const adminInvalidRoleFilter = await admin.rpc('get_administrator_accounts', { p_search: '', p_role: 'superuser', p_limit: 25, p_offset: 0 })
  record('Administrator', 'invalid role filter', 'Denied', adminInvalidRoleFilter.error ? 'Denied' : 'Unexpected success', !!adminInvalidRoleFilter.error)

  console.log(JSON.stringify(matrix, null, 2))

  const failures = matrix.filter((item) => !item.pass)
  if (failures.length) process.exitCode = 2
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Unknown verification error')
  process.exitCode = 1
} finally {
  cleanup()
}
