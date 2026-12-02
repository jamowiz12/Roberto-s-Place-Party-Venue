import { redirect } from 'next/navigation'
import ManagerShell from '@/components/manager/ManagerShell'
import { requireAuthenticatedUser } from '@/lib/auth/authorization'
import '@/components/manager/manager.css'

export default async function ManagerLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireAuthenticatedUser()
  if (!auth) redirect('/login?next=/manager')
  if (auth.role !== 'manager') {
    if (auth.role === 'administrator') redirect('/administrator')
    if (auth.role === 'inventory') redirect('/inventory')
    redirect('/client')
  }

  return <ManagerShell>{children}</ManagerShell>
}
