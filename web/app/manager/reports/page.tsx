import { getManagerDashboard, getManagerReservations, getManagerPayments, getManagerInquiries } from '@/lib/dal/manager'

export default async function ManagerReportsPage() {
  const [dashboard, reservations, payments, inquiries] = await Promise.all([
    getManagerDashboard(),
    getManagerReservations('', 'all', 1, 100),
    getManagerPayments('all', 1, 100),
    getManagerInquiries('all', 1, 100),
  ])

  const pendingBalance = (payments?.payments || []).filter((payment) => payment.status === 'pending_verification').reduce((sum, payment) => sum + Number(payment.amount), 0)
  const verifiedBalance = (payments?.payments || []).filter((payment) => payment.status === 'verified').reduce((sum, payment) => sum + Number(payment.amount), 0)

  return (
    <section className="manager-page">
      <header className="manager-page-header"><div><p className="manager-eyebrow">AUTHORIZED AGGREGATES</p><h1>Operational Reports</h1></div></header>
      {dashboard === null ? <div className="manager-state manager-state-error" role="alert">Report data is unavailable.</div> : (
        <div className="manager-columns">
          <section className="manager-card"><h2>Reservations</h2><dl className="manager-dl"><div><dt>Pending</dt><dd>{dashboard.pendingReservations}</dd></div><div><dt>Approved upcoming</dt><dd>{dashboard.approvedUpcomingReservations}</dd></div><div><dt>Rejected</dt><dd>{dashboard.rejectedReservations}</dd></div></dl></section>
          <section className="manager-card"><h2>Payments</h2><dl className="manager-dl"><div><dt>Pending verification</dt><dd>₱{pendingBalance.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd></div><div><dt>Verified</dt><dd>₱{verifiedBalance.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd></div></dl><p className="manager-readonly">Pending submissions are not counted as received.</p></section>
          <section className="manager-card"><h2>Inquiries</h2><dl className="manager-dl"><div><dt>Total loaded</dt><dd>{inquiries?.total || 0}</dd></div><div><dt>Open</dt><dd>{dashboard.openInquiries}</dd></div></dl></section>
          <section className="manager-card"><h2>Remaining balances</h2><p>{reservations?.reservations.length ? 'Reservation-level remaining balances require server-calculated ledger views and are not duplicated in this aggregate report.' : 'No reservation rows were loaded.'}</p></section>
          <section className="manager-card"><h2>Scheduling conflicts</h2><p>Conflict review is available per reservation; no timezone or buffer policy has been assumed.</p></section>
        </div>
      )}
    </section>
  )
}
