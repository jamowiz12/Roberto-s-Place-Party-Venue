'use server'

import { revalidatePath } from 'next/cache'
import { requireAuthenticatedUser, requireAdministrator } from '@/lib/auth/authorization'
import { isCanonicalRole, CanonicalRole } from '@/lib/auth/roles'

export type AdministratorActionResult = { success: true } | { error: string }

export async function assignAdministratorStaffRole(input: {
  targetUserId: string
  role: CanonicalRole
  reason: string
}): Promise<AdministratorActionResult> {
  const auth = await requireAuthenticatedUser()
  if (!auth) return { error: 'Please log in before changing account roles.' }

  try {
    requireAdministrator(auth)
  } catch {
    return { error: 'Administrator authorization required.' }
  }

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.targetUserId)) {
    return { error: 'Invalid target account.' }
  }
  if (!isCanonicalRole(input.role)) return { error: 'Invalid canonical role.' }
  if (input.reason.trim().length < 3) return { error: 'Enter a reason of at least 3 characters.' }
  if (input.reason.trim().length > 500) return { error: 'The role-change reason is too long.' }

  const { error } = await auth.supabase.rpc('assign_staff_role', {
    p_target_user_id: input.targetUserId,
    p_role: input.role,
    p_reason: input.reason.trim(),
  })

  if (error) return { error: 'The account role could not be changed.' }

  revalidatePath('/administrator/users')
  revalidatePath('/administrator/audit')
  revalidatePath('/administrator')
  return { success: true }
}
