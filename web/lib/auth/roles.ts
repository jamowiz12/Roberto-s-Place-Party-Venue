export const CANONICAL_ROLES = ['administrator', 'manager', 'inventory', 'client'] as const

export type CanonicalRole = (typeof CANONICAL_ROLES)[number]
export type LegacyRole = 'admin' | 'customer'

export function normalizeRole(role: string | null | undefined): CanonicalRole | null {
  if (role === 'administrator' || role === 'admin') return 'administrator'
  if (role === 'manager') return 'manager'
  if (role === 'inventory') return 'inventory'
  if (role === 'client' || role === 'customer') return 'client'
  return null
}

export function isCanonicalRole(role: string | null | undefined): role is CanonicalRole {
  return typeof role === 'string' && CANONICAL_ROLES.includes(role as CanonicalRole)
}

export function roleWorkspace(role: CanonicalRole): '/administrator' | '/manager' | '/inventory' | '/client' {
  const workspaces = {
    administrator: '/administrator',
    manager: '/manager',
    inventory: '/inventory',
    client: '/client',
  } as const
  return workspaces[role]
}
