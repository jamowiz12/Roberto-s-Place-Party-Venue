import { redirect } from 'next/navigation'
import InventoryShell from '@/components/inventory/InventoryShell'
import { requireAuthenticatedUser } from '@/lib/auth/authorization'

export default async function InventoryLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireAuthenticatedUser()
  if (!auth) redirect('/login?next=/inventory')
  if (auth.role !== 'inventory') {
    if (auth.role === 'administrator') redirect('/administrator')
    if (auth.role === 'manager') redirect('/manager')
    redirect('/client')
  }
  return <InventoryShell>{children}</InventoryShell>
}
