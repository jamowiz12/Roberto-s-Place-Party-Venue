import 'server-only'

import { requireAuthenticatedUser, requireClient } from '@/lib/auth/authorization'

export type ClientReservation = {
  id: number; user_id: string; package_id: number | null; event_type: string | null
  event_date: string | null; event_time: string | null; expected_end_time: string | null
  guest_count: number; selected_items: unknown; equipment: unknown; total: number
  status: string; payment_status: string; receipt_url: string | null; created_at: string
}

export type ClientPayment = {
  id: number; reservation_id: number; amount: number; payment_method: string
  payment_type: string; status: string; receipt_path: string | null
  reference_number: string | null; acknowledgment_reference: string | null
  acknowledgment_path: string | null; verified_at: string | null; created_at: string
}

export async function getClientDashboard() {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null
  try { requireClient(auth) } catch { return null }

  const [reservations, payments, inquiries] = await Promise.all([
    auth.supabase.from('reservations').select('id,event_date,status,total').eq('user_id', auth.userId).order('created_at', { ascending: false }),
    auth.supabase.from('reservation_payments').select('id,reservation_id,amount,status,created_at').eq('customer_id', auth.userId).order('created_at', { ascending: false }).limit(10),
    auth.supabase.from('inquiries').select('id,status,updated_at,created_at,manager_response').eq('submitter_user_id', auth.userId).order('updated_at', { ascending: false }).limit(10),
  ])

  const rows = reservations.data || []
  const today = new Date().toISOString().slice(0, 10)
  const verified = (payments.data || []).filter((p) => p.status === 'verified')
  const paidByReservation = new Map<number, number>()
  for (const payment of verified) paidByReservation.set(payment.reservation_id, (paidByReservation.get(payment.reservation_id) || 0) + Number(payment.amount))
  const outstanding = rows.reduce((sum, r) => sum + Math.max(0, Number(r.total) - (paidByReservation.get(r.id) || 0)), 0)

  return {
    totalReservations: rows.length,
    pendingReservations: rows.filter((r) => r.status === 'pending').length,
    approvedReservations: rows.filter((r) => r.status === 'approved').length,
    upcomingEvents: rows.filter((r) => r.status === 'approved' && r.event_date && r.event_date >= today).length,
    outstandingBalance: outstanding,
    recentPayments: payments.data || [],
    recentInquiries: inquiries.data || [],
  }
}

export async function getClientReservations() {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null
  try { requireClient(auth) } catch { return null }

  const { data, error } = await auth.supabase
    .from('reservations')
    .select('id,user_id,package_id,event_type,event_date,event_time,expected_end_time,guest_count,selected_items,equipment,total,status,payment_status,receipt_url,created_at')
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: false })
  if (error) return null

  const packageIds = [...new Set((data || []).map((r) => r.package_id).filter((id): id is number => typeof id === 'number'))]
  const reservationIds = (data || []).map((r) => r.id)
  const [packages, payments, history] = await Promise.all([
    packageIds.length ? auth.supabase.from('packages').select('id,name,description,price_per_person').in('id', packageIds) : Promise.resolve({ data: [] }),
    reservationIds.length ? auth.supabase.from('reservation_payments').select('id,reservation_id,amount,payment_method,payment_type,status,receipt_path,reference_number,acknowledgment_reference,acknowledgment_path,verified_at,created_at').in('reservation_id', reservationIds).order('created_at', { ascending: false }) : Promise.resolve({ data: [] }),
    reservationIds.length ? auth.supabase.from('reservation_status_history').select('reservation_id,previous_status,new_status,reason,created_at').in('reservation_id', reservationIds).order('created_at', { ascending: false }) : Promise.resolve({ data: [] }),
  ])

  return {
    reservations: (data || []).map((r) => ({
      ...r,
      package: (packages.data || []).find((p) => p.id === r.package_id) || null,
      payments: (payments.data || []).filter((p) => p.reservation_id === r.id),
      history: (history.data || []).filter((h) => h.reservation_id === r.id),
    })),
  }
}

export async function getClientPayments() {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null
  try { requireClient(auth) } catch { return null }

  const { data: payments, error } = await auth.supabase
    .from('reservation_payments')
    .select('id,reservation_id,amount,payment_method,payment_type,status,receipt_path,reference_number,acknowledgment_reference,acknowledgment_path,verified_at,created_at')
    .eq('customer_id', auth.userId)
    .order('created_at', { ascending: false })
  if (error) return null

  const reservationIds = [...new Set((payments || []).map((p) => p.reservation_id))]
  const { data: reservations } = reservationIds.length
    ? await auth.supabase.from('reservations').select('id,event_type,event_date,total,status,payment_status').in('id', reservationIds).eq('user_id', auth.userId)
    : { data: [] }

  const { data: audit } = (payments || []).length
    ? await auth.supabase.from('reservation_payment_audit').select('payment_id,reservation_id,action,reason,created_at').in('payment_id', (payments || []).map((p) => p.id)).order('created_at', { ascending: false })
    : { data: [] }

  return {
    payments: (payments || []).map((payment) => ({
      ...payment,
      reservation: (reservations || []).find((r) => r.id === payment.reservation_id) || null,
      audit: (audit || []).filter((a) => a.payment_id === payment.id),
    })),
  }
}

export async function getClientInquiries() {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null
  try { requireClient(auth) } catch { return null }

  const { data, error } = await auth.supabase
    .from('inquiries')
    .select('id,submitter_user_id,full_name,email,contact_number,event_type,message,status,manager_response,created_at,updated_at')
    .eq('submitter_user_id', auth.userId)
    .order('created_at', { ascending: false })
  if (error) return null

  const ids = (data || []).map((inquiry) => inquiry.id)
  const { data: history } = ids.length
    ? await auth.supabase.from('inquiry_status_history').select('inquiry_id,previous_status,new_status,reason,created_at').in('inquiry_id', ids).order('created_at', { ascending: false })
    : { data: [] }

  return {
    inquiries: (data || []).map((inquiry) => ({
      ...inquiry,
      history: (history || []).filter((item) => item.inquiry_id === inquiry.id),
    })),
  }
}
