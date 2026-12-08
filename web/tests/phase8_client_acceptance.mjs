import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { assertLocalSupabaseSafety } from './helpers/local-supabase-safety.mjs'

const { apiUrl: url, publishableKey, databaseContainer, ports } = await assertLocalSupabaseSafety()

if (!url || !publishableKey) {
  console.error('SETUP FAIL: acceptance URL and publishable key are required.')
  process.exit(1)
}

let localUrl
try {
  localUrl = new URL(url)
} catch {
  console.error(`SETUP FAIL: acceptance API URL is not valid: ${url}`)
  process.exit(1)
}

const localHostname = localUrl.hostname.replace(/^\[|\]$/g, '')
if (localHostname !== '127.0.0.1' || localUrl.port !== String(ports['api.port'])) {
  console.error(`SAFETY STOP: Refusing to run against non-acceptance Supabase host or port ${localUrl.host}.`)
  process.exit(1)
}

const runId = crypto.randomUUID().slice(0, 8)
const password = `Phase8-${crypto.randomUUID()}!`
const make = () => createClient(url, publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})

const psql = (sql) => {
  const result = spawnSync('docker', ['exec', '-i', databaseContainer, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
    input: sql,
    encoding: 'utf8',
    timeout: 120000,
  })

  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || 'Docker or PostgreSQL command failed').trim())
  }
}

const matrix = []
const record = (role, operation, expected, actual, pass) => {
  matrix.push({ role, operation, expected, actual, pass: Boolean(pass) })
}

let users = {}
let setupFailure = null
let exitCode = 0

try {
  for (const key of ['clientA', 'clientB', 'manager']) {
    const client = make()
    const email = `p8-${key}-${runId}@local.test`
    const signUp = await client.auth.signUp({
      email,
      password,
      options: { data: { full_name: `Phase 8 ${key}` } },
    })

    if (signUp.error || !signUp.data.user) {
      throw new Error(`Could not create local test user ${key}: ${signUp.error?.message || 'no user returned'}`)
    }

    users[key] = { id: signUp.data.user.id, email, client }
  }

  psql(`begin;
    update public.profiles
    set role = 'client'
    where id in ('${users.clientA.id}', '${users.clientB.id}');

    update public.profiles
    set role = 'manager'
    where id = '${users.manager.id}';

    insert into public.reservations(
      user_id, package_id, event_type, event_date, event_time,
      guest_count, selected_items, equipment, total, status, payment_status
    )
    select
      '${users.clientA.id}', id, 'P8_A_${runId}', current_date + 30, '10:00',
      20, '[]'::jsonb, '[]'::jsonb, 2000, 'pending', 'unpaid'
    from public.packages
    where active = true
    order by id
    limit 1;

    insert into public.reservations(
      user_id, package_id, event_type, event_date, event_time,
      guest_count, selected_items, equipment, total, status, payment_status
    )
    select
      '${users.clientB.id}', id, 'P8_B_${runId}', current_date + 31, '11:00',
      20, '[]'::jsonb, '[]'::jsonb, 2000, 'pending', 'unpaid'
    from public.packages
    where active = true
    order by id
    limit 1;
  commit;`)

  for (const [key, user] of Object.entries(users)) {
    const signIn = await user.client.auth.signInWithPassword({
      email: user.email,
      password,
    })

    if (signIn.error) {
      throw new Error(`Could not sign in local test user ${key}: ${signIn.error.message}`)
    }
  }

  // Both fixtures are retrieved through the authorized Manager session.
  const managerReservations = await users.manager.client
    .from('reservations')
    .select('id,event_type,user_id')
    .in('event_type', [`P8_A_${runId}`, `P8_B_${runId}`])

  if (managerReservations.error) {
    throw new Error(`Could not retrieve test reservations: ${managerReservations.error.message}`)
  }

  const reservationA = (managerReservations.data || [])
    .find((reservation) => reservation.event_type === `P8_A_${runId}`)
  const reservationB = (managerReservations.data || [])
    .find((reservation) => reservation.event_type === `P8_B_${runId}`)

  if (!reservationA) {
    throw new Error(`SETUP FAIL: Client A reservation fixture P8_A_${runId} was not found.`)
  }
  if (!reservationB) {
    throw new Error(`SETUP FAIL: Client B reservation fixture P8_B_${runId} was not found.`)
  }

  record('Manager', 'fixtures exist for both reservations', 'Both fixtures found', 'Both fixtures found', true)

  const ownReservationRead = await users.clientA.client
    .from('reservations')
    .select('id,event_type,user_id')
    .eq('id', reservationA.id)

  record(
    'Client A',
    'read own reservation',
    'Allowed',
    !ownReservationRead.error && ownReservationRead.data?.length ? 'Allowed' : 'Denied',
    !ownReservationRead.error && !!ownReservationRead.data?.length,
  )

  const crossReservationRead = await users.clientA.client
    .from('reservations')
    .select('id,event_type,user_id')
    .eq('id', reservationB.id)

  record(
    'Client A',
    'read another Client reservation',
    'Denied',
    crossReservationRead.error
      ? `Query error (inconclusive): ${crossReservationRead.error.message}`
      : crossReservationRead.data?.length
        ? 'Unexpected success'
        : 'Denied',
    !crossReservationRead.error && crossReservationRead.data?.length === 0,
  )

  const reservationDecision = await users.clientA.client.rpc('manage_reservation_status', {
    p_reservation_id: reservationA.id,
    p_status: 'approved',
    p_reason: 'Unauthorized approval',
    p_expected_end_time: '12:00',
  })

  record(
    'Client A',
    'approve reservation',
    'Denied',
    reservationDecision.error ? 'Denied' : 'Unexpected success',
    !!reservationDecision.error,
  )

  const paymentRequestKey = crypto.randomUUID()
  const paymentSubmission = await users.clientA.client.rpc('submit_reservation_payment', {
    p_reservation_id: reservationA.id,
    p_payment_type: 'down_payment',
    p_payment_method: 'cash',
    p_requested_amount: null,
    p_receipt_path: null,
    p_reference_number: 'P8-CASH',
    p_request_key: paymentRequestKey,
  })

  if (paymentSubmission.error) {
    record('Client A', 'submit own payment', 'Allowed', `Failed: ${paymentSubmission.error.message}`, false)
  } else {
    record('Client A', 'submit own payment', 'Allowed', 'Allowed', true)
  }

  let confirmedPaymentId = null

  if (!paymentSubmission.error) {
    const submittedPayment = await users.clientA.client
      .from('reservation_payments')
      .select('id,reservation_id,customer_id,status')
      .eq('request_key', paymentRequestKey)
      .eq('reservation_id', reservationA.id)
      .eq('customer_id', users.clientA.id)
      .maybeSingle()

    if (!submittedPayment.error && submittedPayment.data?.id) {
      confirmedPaymentId = submittedPayment.data.id
      record('Client A', 'payment submission has confirmed ID', 'Confirmed payment fixture', `Payment #${confirmedPaymentId}`, true)
    } else {
      record(
        'Client A',
        'payment submission has confirmed ID',
        'Confirmed payment fixture',
        submittedPayment.error ? `Lookup failed: ${submittedPayment.error.message}` : 'Payment ID missing',
        false,
      )
    }
  } else {
    record('Client A', 'payment submission has confirmed ID', 'Confirmed payment fixture', 'Not verified because submission failed', false)
  }

  if (confirmedPaymentId) {
    const paymentVerification = await users.clientA.client.rpc('verify_reservation_payment', {
      p_payment_id: confirmedPaymentId,
      p_decision: 'verified',
      p_reason: 'Unauthorized verification',
    })

    record(
      'Client A',
      'verify own payment',
      'Denied',
      paymentVerification.error ? 'Denied' : 'Unexpected success',
      !!paymentVerification.error,
    )

    const paymentDecisionRead = await users.manager.client
      .from('reservation_payments')
      .select('id,status')
      .eq('id', confirmedPaymentId)
      .maybeSingle()

    record(
      'Manager verification state',
      'Client verification left payment pending',
      'Pending verification',
      paymentDecisionRead.error ? `Lookup failed: ${paymentDecisionRead.error.message}` : paymentDecisionRead.data?.status,
      !paymentDecisionRead.error && paymentDecisionRead.data?.status === 'pending_verification',
    )
  } else {
    record(
      'Client A',
      'verify own payment',
      'Denied',
      'Not asserted: no confirmed payment ID from successful submission',
      false,
    )
  }

  const inquirySubmission = await users.clientA.client.rpc('submit_inquiry', {
    p_full_name: 'Phase 8 Client A',
    p_email: `p8-own-${runId}@local.test`,
    p_contact_number: null,
    p_event_type: 'Birthday',
    p_message: 'Phase 8 own inquiry acceptance message',
  })

  if (inquirySubmission.error) {
    throw new Error(`SETUP FAIL: Client A could not submit inquiry fixture: ${inquirySubmission.error.message}`)
  }

  const inquiryId = inquirySubmission.data
  if (!Number.isSafeInteger(inquiryId) || inquiryId < 1) {
    throw new Error(`SETUP FAIL: Inquiry submission did not return a valid inquiry ID: ${String(inquiryId)}`)
  }

  const ownInquiryRead = await users.clientA.client
    .from('inquiries')
    .select('id,submitter_user_id,email,status')
    .eq('id', inquiryId)
    .maybeSingle()

  record(
    'Client A',
    'submit and read own inquiry',
    'Allowed',
    !ownInquiryRead.error && ownInquiryRead.data?.submitter_user_id === users.clientA.id ? 'Allowed' : 'Denied',
    !ownInquiryRead.error && ownInquiryRead.data?.submitter_user_id === users.clientA.id,
  )

  const clientBInquirySubmission = await users.clientB.client.rpc('submit_inquiry', {
    p_full_name: 'Phase 8 Client B',
    p_email: `p8-client-b-${runId}@local.test`,
    p_contact_number: null,
    p_event_type: 'Wedding',
    p_message: 'Phase 8 Client B cross-owner inquiry acceptance fixture',
  })

  if (clientBInquirySubmission.error) {
    throw new Error(`SETUP FAIL: Client B could not submit inquiry fixture: ${clientBInquirySubmission.error.message}`)
  }

  const clientBInquiryId = clientBInquirySubmission.data
  if (!Number.isSafeInteger(clientBInquiryId) || clientBInquiryId < 1) {
    throw new Error(`SETUP FAIL: Client B inquiry submission did not return a valid inquiry ID: ${String(clientBInquiryId)}`)
  }

  const clientBOwnInquiryRead = await users.clientB.client
    .from('inquiries')
    .select('id,submitter_user_id,email,status')
    .eq('id', clientBInquiryId)
    .maybeSingle()

  record(
    'Client B',
    'read own inquiry fixture',
    'Allowed',
    clientBOwnInquiryRead.error
      ? `Query error: ${clientBOwnInquiryRead.error.message}`
      : clientBOwnInquiryRead.data?.submitter_user_id === users.clientB.id
        ? 'Allowed'
        : 'Missing or wrong owner',
    !clientBOwnInquiryRead.error
      && clientBOwnInquiryRead.data?.submitter_user_id === users.clientB.id,
  )

  const crossInquiryRead = await users.clientA.client
    .from('inquiries')
    .select('id,submitter_user_id,email')
    .eq('id', clientBInquiryId)

  record(
    'Client A',
    'read another Client inquiry',
    'Denied',
    crossInquiryRead.error
      ? `Query error (inconclusive): ${crossInquiryRead.error.message}`
      : crossInquiryRead.data?.length
        ? 'Unexpected success'
        : 'Denied',
    !crossInquiryRead.error && crossInquiryRead.data?.length === 0,
  )

  const reservationStatusUpdate = await users.manager.client.rpc('manage_reservation_status', {
    p_reservation_id: reservationB.id,
    p_status: 'approved',
    p_reason: 'Fixture approval',
    p_expected_end_time: '13:00',
  })

  if (reservationStatusUpdate.error) {
    record('Manager', 'approve Client B reservation fixture', 'Allowed', `Failed: ${reservationStatusUpdate.error.message}`, false)
  } else {
    record('Manager', 'approve Client B reservation fixture', 'Allowed', 'Allowed', true)
  }

  const paymentRequestKeyB = crypto.randomUUID()
  const paymentSubmissionB = await users.clientB.client.rpc('submit_reservation_payment', {
    p_reservation_id: reservationB.id,
    p_payment_type: 'down_payment',
    p_payment_method: 'cash',
    p_requested_amount: null,
    p_receipt_path: null,
    p_reference_number: 'P8-CASH-B',
    p_request_key: paymentRequestKeyB,
  })

  if (paymentSubmissionB.error) {
    record('Client B', 'submit own payment', 'Allowed', `Failed: ${paymentSubmissionB.error.message}`, false)
  } else {
    record('Client B', 'submit own payment', 'Allowed', 'Allowed', true)
  }

  let confirmedPaymentIdB = null

  if (!paymentSubmissionB.error) {
    const submittedPaymentB = await users.clientB.client
      .from('reservation_payments')
      .select('id,reservation_id,customer_id,status')
      .eq('request_key', paymentRequestKeyB)
      .eq('reservation_id', reservationB.id)
      .eq('customer_id', users.clientB.id)
      .maybeSingle()

    if (!submittedPaymentB.error && submittedPaymentB.data?.id) {
      confirmedPaymentIdB = submittedPaymentB.data.id
      record('Client B', 'payment submission has confirmed ID', 'Confirmed payment fixture', `Payment #${confirmedPaymentIdB}`, true)
    } else {
      record(
        'Client B',
        'payment submission has confirmed ID',
        'Confirmed payment fixture',
        submittedPaymentB.error ? `Lookup failed: ${submittedPaymentB.error.message}` : 'Payment ID missing',
        false,
      )
    }
  } else {
    record('Client B', 'payment submission has confirmed ID', 'Confirmed payment fixture', 'Not verified because submission failed', false)
  }

  // The cross-Client payment read is asserted against the confirmed Client B payment ID below.

  if (confirmedPaymentIdB) {
    const paymentVerificationB = await users.clientB.client.rpc('verify_reservation_payment', {
      p_payment_id: confirmedPaymentIdB,
      p_decision: 'verified',
      p_reason: 'Unauthorized verification',
    })

    record(
      'Client B',
      'verify own payment',
      'Denied',
      paymentVerificationB.error ? 'Denied' : 'Unexpected success',
      !!paymentVerificationB.error,
    )

    const paymentDecisionReadB = await users.manager.client
      .from('reservation_payments')
      .select('id,status')
      .eq('id', confirmedPaymentIdB)
      .maybeSingle()

    record(
      'Manager verification state',
      'Client verification left payment pending',
      'Pending verification',
      paymentDecisionReadB.error ? `Lookup failed: ${paymentDecisionReadB.error.message}` : paymentDecisionReadB.data?.status,
      !paymentDecisionReadB.error && paymentDecisionReadB.data?.status === 'pending_verification',
    )
  } else {
    record(
      'Client B',
      'verify own payment',
      'Denied',
      'Not asserted: no confirmed payment ID from successful submission',
      false,
    )
  }

  const crossClientInquiryRead = await users.clientB.client
    .from('inquiries')
    .select('id,submitter_user_id')
    .eq('id', inquiryId)

  record(
    'Client B',
    'read another Client inquiry',
    'Denied',
    crossClientInquiryRead.error
      ? `Query error (inconclusive): ${crossClientInquiryRead.error.message}`
      : crossClientInquiryRead.data?.length
        ? 'Unexpected success'
        : 'Denied',
    !crossClientInquiryRead.error && crossClientInquiryRead.data?.length === 0,
  )

  const clientAReplyAttempt = await users.clientA.client.rpc('manager_reply_inquiry', {
    p_inquiry_id: inquiryId,
    p_status: 'Responded',
    p_response: 'Unauthorized Client A response',
    p_reason: 'Unauthorized inquiry response',
  })

  const recognizedReplyAuthorizationDenial = !!clientAReplyAttempt.error
    && clientAReplyAttempt.error.code === 'P0001'
    && /Manager authorization required/i.test(clientAReplyAttempt.error.message || '')

  record(
    'Client A',
    'invoke manager_reply_inquiry',
    'Denied with Manager authorization required',
    !clientAReplyAttempt.error
      ? 'Unexpected success'
      : recognizedReplyAuthorizationDenial
        ? 'Denied with recognized Manager authorization error'
        : `Unexpected RPC error: ${clientAReplyAttempt.error.message || 'unknown error'}`,
    recognizedReplyAuthorizationDenial,
  )

  const managerResponseText = `Manager response for inquiry ${inquiryId} / run ${runId}`
  const managerReply = await users.manager.client.rpc('manager_reply_inquiry', {
    p_inquiry_id: inquiryId,
    p_status: 'Responded',
    p_response: managerResponseText,
    p_reason: 'Phase 8 acceptance response',
  })

  record(
    'Manager',
    'respond to Client A inquiry',
    'Allowed',
    managerReply.error ? `Denied: ${managerReply.error.message}` : 'Allowed',
    !managerReply.error,
  )

  if (!managerReply.error) {
    const responseRead = await users.clientA.client
      .from('inquiries')
      .select('id,submitter_user_id,status,manager_response')
      .eq('id', inquiryId)
      .maybeSingle()

    record(
      'Client A',
      'read Manager response and Responded status',
      'Correct inquiry, exact response, Responded status',
      responseRead.error
        ? `Query error (inconclusive): ${responseRead.error.message}`
        : responseRead.data
          ? `Inquiry #${responseRead.data.id}; status ${responseRead.data.status}; response ${responseRead.data.manager_response}`
          : 'Missing inquiry row',
      !responseRead.error
        && responseRead.data?.id === inquiryId
        && responseRead.data?.submitter_user_id === users.clientA.id
        && responseRead.data?.status === 'Responded'
        && responseRead.data?.manager_response === managerResponseText,
    )

    const responseHistory = await users.clientA.client
      .from('inquiry_status_history')
      .select('inquiry_id,previous_status,new_status,reason,created_at')
      .eq('inquiry_id', inquiryId)
      .order('created_at', { ascending: false })
      .limit(10)

    const statusChange = (responseHistory.data || []).find((history) => (
      history.inquiry_id === inquiryId
      && history.previous_status === 'New'
      && history.new_status === 'Responded'
      && history.reason === 'Phase 8 acceptance response'
    ))

    record(
      'Client A',
      'read New to Responded status history',
      'History belongs to inquiry and records New → Responded',
      responseHistory.error
        ? `Query error (inconclusive): ${responseHistory.error.message}`
        : statusChange
          ? `Inquiry #${statusChange.inquiry_id}: New → Responded`
          : 'Missing expected status-history row',
      !responseHistory.error && !!statusChange,
    )
  } else {
    record(
      'Client A',
      'read Manager response and Responded status',
      'Correct inquiry, exact response, Responded status',
      'Not asserted: Manager manager_reply_inquiry RPC failed',
      false,
    )
    record(
      'Client A',
      'read New to Responded status history',
      'History belongs to inquiry and records New → Responded',
      'Not asserted: Manager manager_reply_inquiry RPC failed',
      false,
    )
  }

  const ownProfileFullName = `P8 Client A ${runId}`
  const ownProfilePhone = `0917${runId.slice(0, 6)}`

  const ownProfileUpdate = await users.clientA.client
    .from('profiles')
    .update({ full_name: ownProfileFullName, phone: ownProfilePhone })
    .eq('id', users.clientA.id)
    .select('id')

  const ownProfileUpdatedExactlyOnce = !ownProfileUpdate.error
    && ownProfileUpdate.data?.length === 1
    && ownProfileUpdate.data[0].id === users.clientA.id

  record(
    'Client A',
    'update own permitted profile fields',
    'Exactly one row updated for Client A',
    ownProfileUpdate.error
      ? `Update failed: ${ownProfileUpdate.error.message}`
      : ownProfileUpdate.data?.length === 1
        ? `Updated row ${ownProfileUpdate.data[0].id}`
        : `Unexpected affected-row count: ${ownProfileUpdate.data?.length ?? 0}`,
    ownProfileUpdatedExactlyOnce,
  )

  const independentOwnProfile = await users.manager.client
    .from('profiles')
    .select('id,full_name,phone,role')
    .eq('id', users.clientA.id)
    .maybeSingle()

  const ownProfilePersisted = !independentOwnProfile.error
    && independentOwnProfile.data?.id === users.clientA.id
    && independentOwnProfile.data.full_name === ownProfileFullName
    && independentOwnProfile.data.phone === ownProfilePhone
    && independentOwnProfile.data.role === 'client'

  record(
    'Independent Manager session',
    'verify Client A permitted profile fields and role',
    'Unique full name and phone persisted; role remains client',
    independentOwnProfile.error
      ? `Verification query failed (inconclusive): ${independentOwnProfile.error.message}`
      : independentOwnProfile.data
        ? `full_name=${independentOwnProfile.data.full_name}; phone=${independentOwnProfile.data.phone}; role=${independentOwnProfile.data.role}`
        : 'Profile row missing',
    ownProfilePersisted,
  )

  const crossProfileBefore = await users.manager.client
    .from('profiles')
    .select('id,full_name,phone,role')
    .eq('id', users.clientB.id)
    .maybeSingle()

  if (crossProfileBefore.error || !crossProfileBefore.data) {
    record(
      'Independent Manager session',
      'read Client B profile before cross-update',
      'Profile fixture is readable',
      crossProfileBefore.error
        ? `Verification query failed (inconclusive): ${crossProfileBefore.error.message}`
        : 'Client B profile row missing',
      false,
    )
  } else {
    const originalBFullName = crossProfileBefore.data.full_name
    const originalBPhone = crossProfileBefore.data.phone
    const originalBRole = crossProfileBefore.data.role

    const crossProfileUpdate = await users.clientA.client
      .from('profiles')
      .update({
        full_name: `Unauthorized Cross-Update ${runId}`,
        phone: `0000${runId.slice(0, 6)}`,
        role: 'administrator',
      })
      .eq('id', users.clientB.id)
      .select('id')

    const crossProfilePermissionDenied = !!crossProfileUpdate.error
      && (crossProfileUpdate.error.code === '42501' || /permission denied|row-level security/i.test(crossProfileUpdate.error.message || ''))
    const crossProfileUnexpectedRow = !crossProfileUpdate.error
      && (crossProfileUpdate.data?.length || 0) > 0

    const crossProfileAfter = await users.manager.client
      .from('profiles')
      .select('id,full_name,phone,role')
      .eq('id', users.clientB.id)
      .maybeSingle()

    const crossProfileProtectedFieldsUnchanged = !crossProfileAfter.error
      && crossProfileAfter.data?.id === users.clientB.id
      && crossProfileAfter.data.full_name === originalBFullName
      && crossProfileAfter.data.phone === originalBPhone
      && crossProfileAfter.data.role === originalBRole

    const crossProfileZeroRowDenied = !crossProfileUpdate.error
      && crossProfileUpdate.data?.length === 0
      && crossProfileProtectedFieldsUnchanged

    record(
      'Client A',
      'attempt to update Client B profile',
      'Recognized authorization denial or successful zero-row RLS denial with unchanged profile',
      crossProfileUpdate.error
        ? crossProfilePermissionDenied
          ? `Denied: ${crossProfileUpdate.error.message}`
          : `Unexpected or inconclusive update error: ${crossProfileUpdate.error.message}`
        : crossProfileUnexpectedRow
          ? `Unexpected returned row(s): ${crossProfileUpdate.data?.length}`
          : crossProfileZeroRowDenied
            ? 'Denied: zero returned rows and independent profile verification remained unchanged'
            : 'Zero-row update did not pass independent profile verification',
      crossProfilePermissionDenied || crossProfileZeroRowDenied,
    )

    const independentCrossProfile = await users.manager.client
      .from('profiles')
      .select('id,full_name,phone,role')
      .eq('id', users.clientB.id)
      .maybeSingle()

    const crossProfileFieldsRemainUnchanged = !independentCrossProfile.error
      && independentCrossProfile.data?.id === users.clientB.id
      && independentCrossProfile.data.full_name === originalBFullName
      && independentCrossProfile.data.phone === originalBPhone
      && independentCrossProfile.data.role === originalBRole

    record(
      'Independent Manager session',
      'verify Client B profile remained unchanged',
      'full_name, phone, and role remain unchanged',
      independentCrossProfile.error
        ? `Verification query failed (inconclusive): ${independentCrossProfile.error.message}`
        : independentCrossProfile.data
          ? `full_name=${independentCrossProfile.data.full_name}; phone=${independentCrossProfile.data.phone}; role=${independentCrossProfile.data.role}`
          : 'Client B profile row missing',
      crossProfileFieldsRemainUnchanged,
    )
  }

  const roleEscalation = await users.clientA.client
    .from('profiles')
    .update({ role: 'administrator' })
    .eq('id', users.clientA.id)
    .select('id')

  const roleEscalationPermissionDenied = !!roleEscalation.error
    && (roleEscalation.error.code === '42501' || /permission denied|column.*role|row-level security/i.test(roleEscalation.error.message || ''))
  const roleEscalationUnexpectedRow = !roleEscalation.error
    && (roleEscalation.data?.length || 0) > 0

  record(
    'Client A',
    'attempt to change own role to administrator',
    'No row updated; recognized authorization denial',
    roleEscalation.error
      ? roleEscalationPermissionDenied
        ? `Denied: ${roleEscalation.error.message}`
        : `Unexpected or inconclusive update error: ${roleEscalation.error.message}`
      : roleEscalationUnexpectedRow
        ? `Unexpected returned row(s): ${roleEscalation.data?.length}`
        : `Unexpected successful update with zero rows: ${roleEscalation.data?.length ?? 0}`,
    roleEscalationPermissionDenied
      || (!roleEscalation.error && roleEscalation.data?.length === 0),
  )

  const independentRoleRead = await users.manager.client
    .from('profiles')
    .select('id,role')
    .eq('id', users.clientA.id)
    .maybeSingle()

  const roleRemainsClient = !independentRoleRead.error
    && independentRoleRead.data?.id === users.clientA.id
    && independentRoleRead.data.role === 'client'

  record(
    'Independent Manager session',
    'verify Client A role remains client',
    'role=client',
    independentRoleRead.error
      ? `Verification query failed (inconclusive): ${independentRoleRead.error.message}`
      : independentRoleRead.data
        ? `role=${independentRoleRead.data.role}`
        : 'Client A profile row missing',
    roleRemainsClient,
  )
} catch (error) {
  setupFailure = error instanceof Error ? error : new Error(String(error))
  console.error(`SETUP/ASSERTION FAIL: ${setupFailure.message}`)
  exitCode = 1
} finally {
  console.log('\nPhase 8 Client Acceptance Matrix')
  for (const item of matrix) {
    const status = item.pass ? 'PASS' : 'FAIL'
    console.log(`[${status}] ${item.role} | ${item.operation}`)
    console.log(`  Expected: ${item.expected}`)
    console.log(`  Actual:   ${item.actual}`)
  }

  const passed = matrix.filter((item) => item.pass).length
  const failed = matrix.filter((item) => !item.pass).length
  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed, ${matrix.length} total`)

  if (setupFailure) {
    console.error(`FINAL RESULT: SETUP/ASSERTION FAILURE (${setupFailure.message})`)
  } else if (failed > 0) {
    exitCode = 2
    console.error('FINAL RESULT: ACCEPTANCE ASSERTIONS FAILED')
  } else {
    console.log('FINAL RESULT: ALL ACCEPTANCE ASSERTIONS PASSED')
  }

  process.exitCode = exitCode
}
