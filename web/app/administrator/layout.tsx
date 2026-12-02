import { redirect } from 'next/navigation'
import AdministratorShell from '@/components/administrator/AdministratorShell'
import { requireAuthenticatedUser } from '@/lib/auth/authorization'
import '@/components/administrator/administrator.css'

export default async function AdministratorLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireAuthenticatedUser()
  if (!auth) redirect('/login?next=/administrator')
  if (auth.role !== 'administrator') {
    if (auth.role === 'manager') redirect('/manager')
    if (auth.role === 'inventory') redirect('/inventory')
    redirect('/client')
  }

  return <AdministratorShell>{children}</AdministratorShell>
}
