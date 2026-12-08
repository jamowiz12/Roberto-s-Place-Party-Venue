import 'server-only'

import { requireAuthenticatedUser, requireManager } from '@/lib/auth/authorization'

export type ManagerDashboardDTO = {
  pendingReservations: number
  approvedUpcomingReservations: number
  rejectedReservations: number
  pendingPayments: number
  verifiedPayments: number
  rejectedPayments: number
  openInquiries: number
  verifiedAmount: number
}

export async function getManagerDashboard(): Promise<ManagerDashboardDTO | null> {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null
  try { requireManager(auth) } catch { return null }

  const [{ count: pendingReservations }, { count: approvedUpcomingReservations }, { count: rejectedReservations },
    { count: pendingPayments }, { count: verifiedPayments }, { count: rejectedPayments },
    { count: openInquiries }, { data: verified }] = await Promise.all([
    auth.supabase.from('reservations').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    auth.supabase.from('reservations').select('id', { count: 'exact', head: true }).eq('status', 'approved').gte('event_date', new Date().toISOString().slice(0, 10)),
    auth.supabase.from('reservations').select('id', { count: 'exact', head: true }).eq('status', 'rejected'),
    auth.supabase.from('reservation_payments').select('id', { count: 'exact', head: true }).eq('status', 'pending_verification'),
    auth.supabase.from('reservation_payments').select('id', { count: 'exact', head: true }).eq('status', 'verified'),
    auth.supabase.from('reservation_payments').select('id', { count: 'exact', head: true }).eq('status', 'rejected'),
    auth.supabase.from('inquiries').select('id', { count: 'exact', head: true }).neq('status', 'Closed'),
    auth.supabase.from('reservation_payments').select('amount').eq('status', 'verified'),
  ])

  return {
    pendingReservations: pendingReservations || 0,
    approvedUpcomingReservations: approvedUpcomingReservations || 0,
    rejectedReservations: rejectedReservations || 0,
    pendingPayments: pendingPayments || 0,
    verifiedPayments: verifiedPayments || 0,
    rejectedPayments: rejectedPayments || 0,
    openInquiries: openInquiries || 0,
    verifiedAmount: (verified || []).reduce((sum, row) => sum + Number(row.amount), 0),
  }
}

export async function getManagerReservations(search = '', status = 'all', page = 1, pageSize = 25) {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null
  try { requireManager(auth) } catch { return null }

  const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1
  const safePageSize = Number.isSafeInteger(pageSize) && pageSize >= 1 && pageSize <= 100 ? pageSize : 25
  let query = auth.supabase
    .from('reservations')
    .select('id,user_id,package_id,event_type,event_date,event_time,expected_end_time,guest_count,selected_items,equipment,total,status,payment_status,created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((safePage - 1) * safePageSize, safePage * safePageSize - 1)

  if (status !== 'all') query = query.eq('status', status)

  const { data, count, error } = await query
  if (error) return null

  const rows = data || []
  const userIds = [...new Set(rows.map((row) => row.user_id))]
  const packageIds = [...new Set(rows.map((row) => row.package_id).filter((id): id is number => typeof id === 'number'))]

  const [{ data: profiles }, { data: packages }] = await Promise.all([
    userIds.length ? auth.supabase.from('profiles').select('id,full_name,phone').in('id', userIds) : Promise.resolve({ data: [] }),
    packageIds.length ? auth.supabase.from('packages').select('id,name,price_per_person').in('id', packageIds) : Promise.resolve({ data: [] }),
  ])

  const filtered = search.trim()
    ? rows.filter((row) => `${row.event_type || ''} ${row.id} ${row.user_id}`.toLowerCase().includes(search.trim().toLowerCase())
      || (profiles || []).some((profile) => profile.id === row.user_id && `${profile.full_name || ''} ${profile.phone || ''}`.toLowerCase().includes(search.trim().toLowerCase())))
    : rows

  return {
    reservations: filtered.map((row) => ({
      ...row,
      customer: (profiles || []).find((profile) => profile.id === row.user_id) || null,
      package: (packages || []).find((item) => item.id === row.package_id) || null,
    })),
    total: count || 0,
    page: safePage,
    pageSize: safePageSize,
  }
}

export async function getManagerPayments(status = 'all', page = 1, pageSize = 25) {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null
  try { requireManager(auth) } catch { return null }

  const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1
  const safePageSize = Number.isSafeInteger(pageSize) && pageSize >= 1 && pageSize <= 100 ? pageSize : 25
  let query = auth.supabase
    .from('reservation_payments')
    .select('id,reservation_id,customer_id,amount,payment_method,payment_provider,payment_type,status,receipt_path,reference_number,acknowledgment_reference,acknowledgment_path,verified_by,verified_at,created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((safePage - 1) * safePageSize, safePage * safePageSize - 1)

  if (status !== 'all') query = query.eq('status', status)
  const { data, count, error } = await query
  if (error) return null

  return { payments: data || [], total: count || 0, page: safePage, pageSize: safePageSize }
}

export async function getManagerInquiries(status = 'all', page = 1, pageSize = 25) {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null
  try { requireManager(auth) } catch { return null }

  const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1
  const safePageSize = Number.isSafeInteger(pageSize) && pageSize >= 1 && pageSize <= 100 ? pageSize : 25
  let query = auth.supabase
    .from('inquiries')
    .select('id,submitter_user_id,full_name,email,contact_number,event_type,message,status,assigned_manager_id,internal_notes,manager_response,created_at,updated_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((safePage - 1) * safePageSize, safePage * safePageSize - 1)

  if (status !== 'all') query = query.eq('status', status)
  const { data, count, error } = await query
  if (error) return null

  return { inquiries: data || [], total: count || 0, page: safePage, pageSize: safePageSize }
}
