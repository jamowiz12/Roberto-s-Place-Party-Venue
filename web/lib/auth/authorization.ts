import 'server-only'

import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { CanonicalRole, normalizeRole, roleWorkspace } from './roles'

export type AuthenticatedUser = {
  supabase: Awaited<ReturnType<typeof createClient>>
  userId: string
  role: CanonicalRole
  rawRole: string
}

export class AuthorizationError extends Error {
  constructor(public readonly code: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND', message: string) {
    super(message)
    this.name = 'AuthorizationError'
  }
}

export const requireAuthenticatedUser = cache(async (): Promise<AuthenticatedUser | null> => {
  let supabase
  try {
    supabase = await createClient()
  } catch {
    return null
  }

  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims?.sub) return null

  const userId = data.claims.sub as string
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .single()

  if (profileError || !profile?.role) return null
  const role = normalizeRole(profile.role)
  if (!role) return null

  return { supabase, userId, role, rawRole: profile.role }
})

export function requireRole(auth: AuthenticatedUser | null, allowed: readonly CanonicalRole[]) {
  if (!auth) throw new AuthorizationError('UNAUTHENTICATED', 'Please log in to continue.')
  if (!allowed.includes(auth.role)) {
    throw new AuthorizationError('FORBIDDEN', 'You do not have permission to perform this action.')
  }
  return auth
}

export function requireAdministrator(auth: AuthenticatedUser | null) {
  return requireRole(auth, ['administrator'])
}

export function requireManager(auth: AuthenticatedUser | null) {
  return requireRole(auth, ['manager'])
}

export function requireInventory(auth: AuthenticatedUser | null) {
  return requireRole(auth, ['inventory'])
}

export function requireClient(auth: AuthenticatedUser | null) {
  return requireRole(auth, ['client'])
}

export function requireOwnership(auth: AuthenticatedUser | null, ownerId: string) {
  if (!auth) throw new AuthorizationError('UNAUTHENTICATED', 'Please log in to continue.')
  if (auth.userId !== ownerId) throw new AuthorizationError('FORBIDDEN', 'This record is not available to your account.')
  return auth
}

export function getWorkspaceRedirect(role: CanonicalRole) {
  return roleWorkspace(role)
}
