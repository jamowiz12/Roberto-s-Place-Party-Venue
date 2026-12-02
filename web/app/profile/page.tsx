import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/authorization'

export default async function ProfileCompatibility({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const auth = await requireAuthenticatedUser()
  if (!auth) redirect('/login?next=/profile')

  const params = await searchParams
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') query.set(key, value)
  }

  const suffix = query.size ? `?${query.toString()}` : ''
  if (auth.role === 'client') redirect(`/client${suffix}`)
  if (auth.role === 'administrator') redirect(`/administrator${suffix}`)
  if (auth.role === 'manager') redirect(`/manager${suffix}`)
  redirect(`/inventory${suffix}`)
}
