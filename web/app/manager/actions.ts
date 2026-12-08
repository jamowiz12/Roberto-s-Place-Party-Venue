'use server'

import { revalidatePath } from 'next/cache'
import { requireAuthenticatedUser, requireManager } from '@/lib/auth/authorization'

export type ManagerActionResult = { success: true } | { error: string }

export async function managerApproveOrRejectReservation(input: {
  reservationId: number
  decision: 'approved' | 'rejected'
  reason: string
  expectedEndTime: string | null
}): Promise<ManagerActionResult> {
  const auth = await requireAuthenticatedUser()
  if (!auth) return { error: 'Please log in before managing reservations.' }
  try { requireManager(auth) } catch { return { error: 'Manager authorization required.' } }

  if (!Number.isSafeInteger(input.reservationId) || input.reservationId < 1) return { error: 'Invalid reservation.' }
  if (!['approved', 'rejected'].includes(input.decision)) return { error: 'Invalid reservation decision.' }
  if (input.decision === 'rejected' && input.reason.trim().length < 3) return { error: 'Enter a rejection reason of at least 3 characters.' }
  if (input.reason.trim().length > 500) return { error: 'The reservation reason is too long.' }
  if (input.decision === 'approved' && (!input.expectedEndTime || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.expectedEndTime))) {
    return { error: 'Enter a valid expected end time.' }
  }

  const { error } = await auth.supabase.rpc('manage_reservation_status', {
    p_reservation_id: input.reservationId,
    p_status: input.decision,
    p_reason: input.reason.trim() || null,
    p_expected_end_time: input.decision === 'approved' ? input.expectedEndTime : null,
  })

  if (error) return { error: error.message || 'The reservation decision could not be saved.' }
  revalidatePath('/manager/reservations')
  revalidatePath('/manager/schedule')
  revalidatePath('/manager')
  return { success: true }
}

export async function managerVerifyPayment(input: {
  paymentId: number
  decision: 'verified' | 'rejected'
  reason: string
}): Promise<ManagerActionResult> {
  const auth = await requireAuthenticatedUser()
  if (!auth) return { error: 'Please log in before managing payments.' }
  try { requireManager(auth) } catch { return { error: 'Manager authorization required.' } }

  if (!Number.isSafeInteger(input.paymentId) || input.paymentId < 1) return { error: 'Invalid payment.' }
  if (!['verified', 'rejected'].includes(input.decision)) return { error: 'Invalid payment decision.' }
  if (input.reason.trim().length < 3) return { error: 'Enter a reason of at least 3 characters.' }
  if (input.reason.trim().length > 500) return { error: 'The payment reason is too long.' }

  const { error } = await auth.supabase.rpc('verify_reservation_payment', {
    p_payment_id: input.paymentId,
    p_decision: input.decision,
    p_reason: input.reason.trim(),
  })
  if (error) return { error: error.message || 'The payment decision could not be saved.' }

  revalidatePath('/manager/payments')
  revalidatePath('/manager')
  return { success: true }
}

export async function managerRecordInPersonPayment(input: {
  reservationId: number
  paymentType: 'down_payment' | 'full_payment' | 'balance_payment'
  paymentMethod: 'cash' | 'gcash_in_person' | 'maya_in_person'
  amount: number | null
  referenceNumber: string
  reason: string
  requestKey: string
}): Promise<ManagerActionResult & { paymentId?: number }> {
  const auth = await requireAuthenticatedUser()
  if (!auth) return { error: 'Please log in before recording payments.' }
  try { requireManager(auth) } catch { return { error: 'Manager authorization required.' } }

  if (!Number.isSafeInteger(input.reservationId) || input.reservationId < 1) return { error: 'Invalid reservation.' }
  if (!['down_payment', 'full_payment', 'balance_payment'].includes(input.paymentType)) return { error: 'Invalid payment type.' }
  if (!['cash', 'gcash_in_person', 'maya_in_person'].includes(input.paymentMethod)) return { error: 'Invalid payment method.' }
  if (input.referenceNumber.length > 100) return { error: 'Payment reference is too long.' }
  if (input.reason.trim().length < 3) return { error: 'Enter an audit reason of at least 3 characters.' }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestKey)) return { error: 'Invalid payment request key.' }

  const { data, error } = await auth.supabase.rpc('record_admin_reservation_payment', {
    p_reservation_id: input.reservationId,
    p_amount: input.paymentType === 'balance_payment' ? input.amount : null,
    p_payment_type: input.paymentType,
    p_payment_method: input.paymentMethod,
    p_reference_number: input.referenceNumber.trim() || null,
    p_reason: input.reason.trim(),
    p_request_key: input.requestKey,
  })
  if (error) return { error: error.message || 'The payment could not be recorded.' }

  revalidatePath('/manager/payments')
  revalidatePath('/manager')
  return { success: true, paymentId: typeof data === 'number' ? data : undefined }
}

export async function managerUpdateInquiry(input: {
  inquiryId: number
  status: 'New' | 'In Progress' | 'Responded' | 'Closed'
  internalNotes: string
  response?: string
  reason: string
}): Promise<ManagerActionResult> {
  const auth = await requireAuthenticatedUser()
  if (!auth) return { error: 'Please log in before managing inquiries.' }
  try { requireManager(auth) } catch { return { error: 'Manager authorization required.' } }

  if (!Number.isSafeInteger(input.inquiryId) || input.inquiryId < 1) return { error: 'Invalid inquiry.' }
  if (!['New', 'In Progress', 'Responded', 'Closed'].includes(input.status)) return { error: 'Invalid inquiry status.' }
  if (input.internalNotes.length > 3000) return { error: 'Internal notes are too long.' }
  if (input.reason.trim().length > 500) return { error: 'The inquiry reason is too long.' }
  if ((input.response?.length || 0) > 3000) return { error: 'The official response is too long.' }

  const internalUpdate = await auth.supabase.rpc('manager_update_inquiry', {
    p_inquiry_id: input.inquiryId,
    p_status: input.status,
    p_internal_notes: input.internalNotes,
    p_reason: input.reason.trim() || null,
  })
  if (internalUpdate.error) return { error: internalUpdate.error.message || 'The inquiry could not be updated.' }

  const responseUpdate = await auth.supabase.rpc('manager_reply_inquiry', {
    p_inquiry_id: input.inquiryId,
    p_status: input.status,
    p_response: input.response?.trim() || null,
    p_reason: input.reason.trim() || null,
  })
  if (responseUpdate.error) return { error: responseUpdate.error.message || 'The official response could not be saved.' }

  revalidatePath('/manager/inquiries')
  revalidatePath('/manager')
  return { success: true }
}
