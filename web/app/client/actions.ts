'use server'

import { revalidatePath } from 'next/cache'
import { requireAuthenticatedUser, requireClient } from '@/lib/auth/authorization'

export type ClientActionResult = { success: true } | { error: string }

export async function updateClientProfile(input: { fullName: string; phone: string }): Promise<ClientActionResult> {
  const auth = await requireAuthenticatedUser()
  if (!auth) return { error: 'Please log in again.' }
  try { requireClient(auth) } catch { return { error: 'Client authorization required.' } }

  const fullName = input.fullName.trim()
  const phone = input.phone.trim()
  if (fullName.length > 100 || phone.length > 30) return { error: 'One or more profile fields are too long.' }

  const { error } = await auth.supabase.from('profiles').update({ full_name: fullName, phone }).eq('id', auth.userId)
  if (error) return { error: 'Your profile could not be updated.' }
  revalidatePath('/client/profile')
  revalidatePath('/client')
  return { success: true }
}

export async function submitClientInquiry(input: { fullName: string; email: string; contactNumber: string; eventType: string; message: string }): Promise<ClientActionResult & { inquiryId?: number }> {
  const auth = await requireAuthenticatedUser()
  if (!auth) return { error: 'Please log in again.' }
  try { requireClient(auth) } catch { return { error: 'Client authorization required.' } }

  if (input.fullName.trim().length < 2 || input.fullName.length > 100) return { error: 'Enter a valid full name.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()) || input.email.length > 254) return { error: 'Enter a valid email address.' }
  if (input.contactNumber.length > 30) return { error: 'Contact number is too long.' }
  if (input.eventType.length > 100) return { error: 'Event type is too long.' }
  if (input.message.trim().length < 10 || input.message.length > 3000) return { error: 'Enter an inquiry message between 10 and 3000 characters.' }

  const { data, error } = await auth.supabase.rpc('submit_inquiry', {
    p_full_name: input.fullName.trim(), p_email: input.email.trim(), p_contact_number: input.contactNumber.trim() || null,
    p_event_type: input.eventType.trim() || null, p_message: input.message.trim(),
  })
  if (error) return { error: error.message || 'Your inquiry could not be submitted.' }
  revalidatePath('/client/inquiries')
  revalidatePath('/client')
  return { success: true, inquiryId: typeof data === 'number' ? data : undefined }
}

export async function getClientInquiryList() {
  const { getClientInquiries } = await import('@/lib/dal/client')
  return getClientInquiries()
}

export async function getClientProfile() {
  const { getOwnProfileDTO } = await import('@/lib/dal/profiles')
  return getOwnProfileDTO()
}
