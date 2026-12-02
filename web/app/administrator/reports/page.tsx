import { getAdministratorDashboard } from '@/lib/dal/administrator'

export default async function AdministratorReportsPage() {
  const dashboard = await getAdministratorDashboard()

  return (
    <section className="administrator-page">
      <header className="administrator-page-header">
        <div><p className="administrator-eyebrow">AUTHORIZED AGGREGATES</p><h1>Global Reports</h1></div>
      </header>

      {dashboard === null ? (
        <div className="administrator-state administrator-state-error" role="alert">Report data is unavailable.</div>
      ) : (
        <div className="administrator-columns">
          <section className="administrator-card"><h2>Accounts by role</h2><dl className="administrator-dl"><div><dt>Administrator</dt><dd>{dashboard.administratorCount}</dd></div><div><dt>Manager</dt><dd>{dashboard.managerCount}</dd></div><div><dt>Inventory</dt><dd>{dashboard.inventoryCount}</dd></div><div><dt>Client</dt><dd>{dashboard.clientCount}</dd></div></dl></section>
          <section className="administrator-card"><h2>Reservations</h2><dl className="administrator-dl"><div><dt>Total</dt><dd>{dashboard.reservationCount}</dd></div><div><dt>Pending</dt><dd>{dashboard.reservationPending}</dd></div><div><dt>Approved</dt><dd>{dashboard.reservationApproved}</dd></div><div><dt>Rejected</dt><dd>{dashboard.reservationRejected}</dd></div></dl><p className="administrator-readonly">Read-only; no operational management.</p></section>
          <section className="administrator-card"><h2>Payment records</h2><dl className="administrator-dl"><div><dt>Total records</dt><dd>{dashboard.paymentCount}</dd></div><div><dt>Pending</dt><dd>{dashboard.paymentPending}</dd></div><div><dt>Verified</dt><dd>{dashboard.paymentVerified}</dd></div><div><dt>Rejected</dt><dd>{dashboard.paymentRejected}</dd></div></dl><p className="administrator-readonly">Verified amount: ₱{dashboard.verifiedAmount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p></section>
          <section className="administrator-card"><h2>Revenue accounting</h2><p>Unavailable until an approved financial accounting definition is confirmed. The displayed verified amount is a verified-payment aggregate, not a revenue definition.</p></section>
          <section className="administrator-card"><h2>Account creation trends</h2><p>Unavailable in the initial report until a bounded account trend aggregation is approved and added.</p></section>
        </div>
      )}
    </section>
  )
}
