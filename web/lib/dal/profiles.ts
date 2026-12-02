import 'server-only'

import { requireAdministrator, requireAuthenticatedUser, requireOwnership } from '@/lib/auth/authorization'

export type ProfileDTO = {
  id: string
  fullName: string
  phone: string
  role: string
  createdAt: string | null
}

export async function getOwnProfileDTO(): Promise<ProfileDTO | null> {
  const auth = await requireAuthenticatedUser()
  if (!auth) return null

  const { data, error } = await auth.supabase
    .from('profiles')
    .select('id, full_name, phone, role, created_at')
    .eq('id', auth.userId)
    .single()

  if (error || !data) return null
  requireOwnership(auth, data.id)

  return {
    id: data.id,
    fullName: data.full_name || '',
    phone: data.phone || '',
    role: auth.role,
    createdAt: data.created_at || null,
  }
}

export async function updateOwnProfile(fullName: string, phone: string) {
  const auth = await requireAuthenticatedUser()
  if (!auth) return { error: 'Please log in before updating your profile.' }

  if (fullName.length > 100 || phone.length > 30) {
    return { error: 'One or more profile fields are too long.' }
  }

  const { error } = await auth.supabase
    .from('profiles')
    .update({ full_name: fullName, phone })
    .eq('id', auth.userId)

  if (error) return { error: 'Your profile could not be updated.' }
  return { success: true }
}

export async function roleAssignmentIsAuthorized() {
  const auth = await requireAuthenticatedUser()
  if (!auth) return false
  try {
    requireAdministrator(auth)
    return true
  } catch {
    return false
  }
}
