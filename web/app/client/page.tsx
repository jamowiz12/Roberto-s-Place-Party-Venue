import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/authorization'

export default async function ClientPage() {
  const auth = await requireAuthenticatedUser()
  if (!auth) redirect('/login?next=/client')
  if (auth.role !== 'client') redirect(auth.role === 'administrator' ? '/administrator' : auth.role === 'manager' ? '/manager' : '/inventory')
  return <section className="content-section"><p className="eyebrow">WORKSPACE FOUNDATION</p><h1 className="page-title">Client workspace</h1><p>This workspace shell is protected. Existing profile/payment features remain at the compatibility route during migration.</p></section>
}
