import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/authorization'

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireAuthenticatedUser()
  if (!auth) redirect('/login?next=/client')
  if (auth.role !== 'client') redirect(auth.role === 'administrator' ? '/administrator' : auth.role === 'manager' ? '/manager' : '/inventory')
  return <>{children}</>
}
