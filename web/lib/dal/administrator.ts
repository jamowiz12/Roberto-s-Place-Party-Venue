import 'server-only'

import { requireAdministrator, requireAuthenticatedUser } from '@/lib/auth/authorization'
import { CanonicalRole } from '@/lib/auth/roles'

export type AdministratorDashboardDTO = {
  totalAccounts: number
  administratorCount: number
  managerCount: number
  inventoryCount: number
  clientCount: number
  accountActivationSupported: boolean
  reservationCount: number
  reservationPending: number
  reservationApproved: number
  reservationRejected: number
  paymentCount: number
  paymentPending: number
  paymentVerified: number
  paymentRejected: number
  verifiedAmount: number
}

export type AdministratorAccountDTO = {
  id: string
  fullName: string
  phone: string
  role: CanonicalRole
  createdAt: string
}

export type AuditFeedDTO = {
  source: 'role_history' | 'reservation_status_history' | 'payment_audit'
  eventId: number
  actorId: string | null
  action: string
  targetId: string
  reason: string | null
  createdAt: string
}

export async function getAdministratorDashboard(): Promise<AdministratorDashboardDTO | null> {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null
  try {
    requireAdministrator(auth)
  } catch {
    return null
  }

  const { data, error } = await auth.supabase.rpc('get_administrator_dashboard')
  if (error || !data) return null

  return {
    totalAccounts: Number(data.totalAccounts || 0),
    administratorCount: Number(data.administratorCount || 0),
    managerCount: Number(data.managerCount || 0),
    inventoryCount: Number(data.inventoryCount || 0),
    clientCount: Number(data.clientCount || 0),
    accountActivationSupported: false,
    reservationCount: Number(data.reservationCount || 0),
    reservationPending: Number(data.reservationPending || 0),
    reservationApproved: Number(data.reservationApproved || 0),
    reservationRejected: Number(data.reservationRejected || 0),
    paymentCount: Number(data.paymentCount || 0),
    paymentPending: Number(data.paymentPending || 0),
    paymentVerified: Number(data.paymentVerified || 0),
    paymentRejected: Number(data.paymentRejected || 0),
    verifiedAmount: Number(data.verifiedAmount || 0),
  }
}

export async function getAdministratorAccounts(search = '', role = 'all', page = 1, pageSize = 25) {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null
  try {
    requireAdministrator(auth)
  } catch {
    return null
  }

  const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1
  const safePageSize = Number.isSafeInteger(pageSize) && pageSize >= 1 && pageSize <= 100 ? pageSize : 25
  const offset = (safePage - 1) * safePageSize

  const [{ data, error }, { data: count, error: countError }] = await Promise.all([
    auth.supabase.rpc('get_administrator_accounts', {
      p_search: search.slice(0, 100),
      p_role: role,
      p_limit: safePageSize,
      p_offset: offset,
    }),
    auth.supabase.rpc('get_administrator_account_count', {
      p_search: search.slice(0, 100),
      p_role: role,
    }),
  ])

  if (error || countError) return null

  const accounts: AdministratorAccountDTO[] = (data || []).map((row: {
    id: string
    full_name: string | null
    phone: string | null
    role: CanonicalRole
    created_at: string
  }) => ({
    id: row.id,
    fullName: row.full_name || 'Unnamed account',
    phone: row.phone || '',
    role: row.role,
    createdAt: row.created_at,
  }))

  return {
    accounts,
    total: Number(count || 0),
    page: safePage,
    pageSize: safePageSize,
  }
}

export async function getAdministratorAuditFeed(page = 1, pageSize = 50): Promise<{ events: AuditFeedDTO[]; page: number; pageSize: number } | null> {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null
  try {
    requireAdministrator(auth)
  } catch {
    return null
  }

  const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1
  const safePageSize = Number.isSafeInteger(pageSize) && pageSize >= 1 && pageSize <= 100 ? pageSize : 50

  const { data, error } = await auth.supabase.rpc('get_administrator_audit_feed', {
    p_limit: safePageSize,
    p_offset: (safePage - 1) * safePageSize,
  })
  if (error) return null

  const events: AuditFeedDTO[] = (data || []).map((row: {
    source: AuditFeedDTO['source']
    event_id: number
    actor_id: string | null
    action: string
    target_id: string
    reason: string | null
    created_at: string
  }) => ({
    source: row.source,
    eventId: Number(row.event_id),
    actorId: row.actor_id || null,
    action: row.action,
    targetId: row.target_id,
    reason: row.reason || null,
    createdAt: row.created_at,
  }))

  return { events, page: safePage, pageSize: safePageSize }
}
