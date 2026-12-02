import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/authorization'
import { getManagerDashboard } from '@/lib/dal/manager'

export default async function ManagerPage() {
  const auth = await requireAuthenticatedUser()
  if (!auth) redirect('/login?next=/manager')
  if (auth.role !== 'manager') {
    if (auth.role === 'administrator') redirect('/administrator')
    if (auth.role === 'inventory') redirect('/inventory')
    redirect('/client')
  }

  const dashboard = await getManagerDashboard()

  return (
    <section className="manager-page">
      <header className="manager-page-header"><div><p className="manager-eyebrow">OPERATIONS OVERVIEW</p><h1>Manager Dashboard</h1></div></header>
      {dashboard === null ? (
        <div className="manager-state manager-state-error" role="alert">Operational data is unavailable.</div>
      ) : (
        <>
          <div className="manager-summary-grid">
            <article><span>Pending reservations</span><strong>{dashboard.pendingReservations}</strong></article>
            <article><span>Approved upcoming</span><strong>{dashboard.approvedUpcomingReservations}</strong></article>
            <article><span>Rejected reservations</span><strong>{dashboard.rejectedReservations}</strong></article>
            <article><span>Payments pending verification</span><strong>{dashboard.pendingPayments}</strong></article>
            <article><span>Verified payments</span><strong>{dashboard.verifiedPayments}</strong></article>
            <article><span>Open inquiries</span><strong>{dashboard.openInquiries}</strong></article>
          </div>
          <div className="manager-columns">
            <section className="manager-card"><h2>Payments</h2><dl className="manager-dl"><div><dt>Verified records</dt><dd>{dashboard.verifiedPayments}</dd></div><div><dt>Rejected records</dt><dd>{dashboard.rejectedPayments}</dd></div></dl><p>Verified amount aggregate: ₱{dashboard.verifiedAmount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p></section>
            <section className="manager-card"><h2>Recent activity</h2><p>Recent activity data will appear from authorized reservation, payment, and inquiry records.</p></section>
          </div>
        </>
      )}
    </section>
  )
}
