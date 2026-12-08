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
  const unrelatedQuery = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (key === 'payment') continue
    if (typeof value === 'string') unrelatedQuery.set(key, value)
  }

  if (auth.role === 'client') {
    const paymentParam = params.payment
    const paymentId = typeof paymentParam === 'string' ? Number(paymentParam) : NaN

    if (Number.isSafeInteger(paymentId) && paymentId > 0) {
      const { data: payment, error } = await auth.supabase
        .from('reservation_payments')
        .select('reservation_id')
        .eq('id', paymentId)
        .eq('customer_id', auth.userId)
        .maybeSingle()

      const reservationId = typeof payment?.reservation_id === 'number' ? payment.reservation_id : NaN
      if (!error && Number.isSafeInteger(reservationId) && reservationId > 0) {
        unrelatedQuery.set('reservation', String(reservationId))
        redirect(`/client/payments?${unrelatedQuery.toString()}`)
      }
    }

    const fallbackSuffix = unrelatedQuery.size ? `?${unrelatedQuery.toString()}` : ''
    redirect(`/client${fallbackSuffix}`)
  }

  const suffixParams = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') suffixParams.set(key, value)
  }
  const suffix = suffixParams.size ? `?${suffixParams.toString()}` : ''

  if (auth.role === 'administrator') redirect(`/administrator${suffix}`)
  if (auth.role === 'manager') redirect(`/manager${suffix}`)
  redirect(`/inventory${suffix}`)
}
