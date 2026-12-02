import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/authorization'
import { getAdministratorDashboard } from '@/lib/dal/administrator'

export default async function AdministratorPage() {
  const auth = await requireAuthenticatedUser()
  if (!auth) redirect('/login?next=/administrator')
  if (auth.role !== 'administrator') {
    if (auth.role === 'manager') redirect('/manager')
    if (auth.role === 'inventory') redirect('/inventory')
    redirect('/client')
  }

  const dashboard = await getAdministratorDashboard()

  return (
    <section className="administrator-page">
      <header className="administrator-page-header">
        <div><p className="administrator-eyebrow">SYSTEM OVERVIEW</p><h1>Administrator Dashboard</h1></div>
      </header>

      {dashboard === null ? (
        <div className="administrator-state administrator-state-error" role="alert">Dashboard data is unavailable. Please retry.</div>
      ) : (
        <>
          <div className="administrator-summary-grid">
            <article><span>Total accounts</span><strong>{dashboard.totalAccounts}</strong></article>
            <article><span>Administrators</span><strong>{dashboard.administratorCount}</strong></article>
            <article><span>Managers</span><strong>{dashboard.managerCount}</strong></article>
            <article><span>Inventory users</span><strong>{dashboard.inventoryCount}</strong></article>
            <article><span>Clients</span><strong>{dashboard.clientCount}</strong></article>
            <article><span>Reservations</span><strong>{dashboard.reservationCount}</strong></article>
          </div>

          <div className="administrator-columns">
            <section className="administrator-card">
              <h2>Reservations</h2>
              <dl className="administrator-dl">
                <div><dt>Pending</dt><dd>{dashboard.reservationPending}</dd></div>
                <div><dt>Approved</dt><dd>{dashboard.reservationApproved}</dd></div>
                <div><dt>Rejected</dt><dd>{dashboard.reservationRejected}</dd></div>
              </dl>
              <p className="administrator-readonly">Read-only operational overview.</p>
            </section>

            <section className="administrator-card">
              <h2>Payments</h2>
              <dl className="administrator-dl">
                <div><dt>Total records</dt><dd>{dashboard.paymentCount}</dd></div>
                <div><dt>Pending verification</dt><dd>{dashboard.paymentPending}</dd></div>
                <div><dt>Verified records</dt><dd>{dashboard.paymentVerified}</dd></div>
                <div><dt>Rejected records</dt><dd>{dashboard.paymentRejected}</dd></div>
              </dl>
              <p className="administrator-readonly">Verified amount: ₱{dashboard.verifiedAmount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            </section>

            <section className="administrator-card">
              <h2>Account lifecycle</h2>
              <p>Activation/deactivation is unavailable because the existing schema does not provide a supported account lifecycle field.</p>
            </section>
          </div>
        </>
      )}
    </section>
  )
}
