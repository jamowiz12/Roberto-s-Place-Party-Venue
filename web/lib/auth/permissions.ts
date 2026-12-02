import type { CanonicalRole } from './roles'

export function canAccessWorkspace(role: CanonicalRole, workspace: CanonicalRole) {
  return role === workspace
}

export function canApproveReservations(role: CanonicalRole) {
  return role === 'manager'
}

export function canVerifyPayments(role: CanonicalRole) {
  return role === 'manager'
}

export function canRecordPayments(role: CanonicalRole) {
  return role === 'manager'
}

export function canManageInventory(role: CanonicalRole) {
  return role === 'inventory'
}

export function canAssignRoles(role: CanonicalRole) {
  return role === 'administrator'
}

export function canAccessOwnResource(role: CanonicalRole, ownerId: string, actingUserId: string) {
  return role === 'client' && ownerId === actingUserId
}
