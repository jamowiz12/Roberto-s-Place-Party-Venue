import Link from 'next/link'
import PaymentDecisionForm from '@/components/manager/PaymentDecisionForm'
import { getManagerPayments } from '@/lib/dal/manager'

export default async function ManagerPaymentsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const params = await searchParams
  const status = ['all', 'pending_verification', 'verified', 'rejected'].includes(params.status || '') ? (params.status || 'all') : 'all'
  const page = Number(params.page)
  const result = await getManagerPayments(status, Number.isSafeInteger(page) && page > 0 ? page : 1, 25)

  return (
    <section className="manager-page">
      <header className="manager-page-header"><div><p className="manager-eyebrow">PAYMENT LEDGER</p><h1>Payments</h1></div></header>
      <form className="manager-filter-bar" method="get"><label htmlFor="payment-status">Status</label><select id="payment-status" name="status" defaultValue={status}><option value="all">All statuses</option><option value="pending_verification">Pending verification</option><option value="verified">Verified</option><option value="rejected">Rejected</option></select><button type="submit" className="manager-primary-button">Apply</button></form>

      {result === null ? <div className="manager-state manager-state-error" role="alert">Payment data is unavailable.</div> : result.payments.length === 0 ? <div className="manager-state">No payment records match this view.</div> : (
        <div className="manager-table-wrap"><table className="manager-table"><thead><tr><th>Payment</th><th>Reservation</th><th>Amount</th><th>Method / Type</th><th>Proof</th><th>Decision</th></tr></thead><tbody>{result.payments.map((payment) => (
          <tr key={payment.id}>
            <td data-label="Payment"><strong>#{payment.id}</strong><br /><small>{payment.status}</small></td>
            <td data-label="Reservation">#{payment.reservation_id}<br /><small>Client: {payment.customer_id}</small></td>
            <td data-label="Amount"><strong>₱{Number(payment.amount).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td>
            <td data-label="Method / Type">{payment.payment_method}<br /><small>{payment.payment_type}</small></td>
            <td data-label="Proof">{payment.receipt_path ? <span className="manager-proof-label">Secure proof available</span> : <span className="manager-readonly">No proof</span>}</td>
            <td data-label="Decision"><PaymentDecisionForm paymentId={payment.id} status={payment.status} /></td>
          </tr>
        ))}</tbody></table></div>
      )}

      {result ? <nav className="manager-pagination" aria-label="Payment pages">{result.page > 1 ? <Link href={`/manager/payments?status=${status}&page=${result.page - 1}`} className="manager-secondary-button">Previous</Link> : null}<span>Page {result.page}</span>{result.page * result.pageSize < result.total ? <Link href={`/manager/payments?status=${status}&page=${result.page + 1}`} className="manager-secondary-button">Next</Link> : null}</nav> : null}
    </section>
  )
}
