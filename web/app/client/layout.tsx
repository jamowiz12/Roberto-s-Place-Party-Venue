import { redirect } from 'next/navigation'
import ClientShell from '@/components/client/ClientShell'
import { requireAuthenticatedUser } from '@/lib/auth/authorization'
import '@/components/client/client.css'

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireAuthenticatedUser()
  if (!auth) redirect('/login?next=/client')
  if (auth.role !== 'client') {
    if (auth.role === 'administrator') redirect('/administrator')
    if (auth.role === 'manager') redirect('/manager')
    redirect('/inventory')
  }
  return <ClientShell>{children}</ClientShell>
}
