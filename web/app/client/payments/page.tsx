import ClientPaymentForm from '@/components/client/ClientActions'
import { getClientPayments, getClientReservations } from '@/lib/dal/client'

const money = (value: number) => `₱${value.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default async function ClientPaymentsPage({ searchParams }: { searchParams: Promise<{ reservation?: string }> }) {
  const params = await searchParams
  const [paymentsResult, reservationsResult] = await Promise.all([getClientPayments(), getClientReservations()])
  if (!paymentsResult || !reservationsResult) return <section className="client-page"><div className="client-state client-error" role="alert">Payment data is unavailable.</div></section>
  const selectedId = Number(params.reservation)

  return (
    <section className="client-page">
      <header className="client-page-header"><div><p className="client-eyebrow">PAYMENT LEDGER</p><h1>My Payments</h1></div></header>
      <div className="client-columns">
        <section className="client-card"><h2>Submit a payment</h2>{reservationsResult.reservations.length === 0 ? <div className="client-state">No reservations available for payment.</div> : reservationsResult.reservations.filter((r) => r.status !== 'rejected').map((reservation) => {
          const verified = reservation.payments.filter((p: { status: string }) => p.status === 'verified').reduce((sum: number, p: { amount: number }) => sum + Number(p.amount), 0)
          const pending = reservation.payments.filter((p: { status: string }) => p.status === 'pending_verification').reduce((sum: number, p: { amount: number }) => sum + Number(p.amount), 0)
          if (selectedId && selectedId !== reservation.id) return null
          return <div className="client-submit-reservation" id={`reservation-${reservation.id}`} key={reservation.id}><h3>{reservation.event_type || 'Event'} · #{reservation.id}</h3><p>Verified paid: <strong>{money(verified)}</strong> · Balance: <strong>{money(Math.max(0, Number(reservation.total) - verified))}</strong></p><ClientPaymentForm reservationId={reservation.id} reservationTotal={Number(reservation.total)} verifiedTotal={verified} pendingTotal={pending} /></div>
        })}</section>
        <section className="client-card"><h2>Payment history</h2>{paymentsResult.payments.length === 0 ? <div className="client-state">No payment records yet.</div> : <div className="client-list">{paymentsResult.payments.map((payment) => (
          <article className="client-payment-row" key={payment.id}><div className="client-payment-heading"><div><strong>{money(Number(payment.amount))}</strong><small>{payment.reservation?.event_type || 'Reservation'} #{payment.reservation_id}</small></div><span className={`client-status ${payment.status}`}>{payment.status.replaceAll('_',' ')}</span></div><p>{payment.payment_method.replaceAll('_',' ')} · {payment.payment_type.replaceAll('_',' ')}</p><p>Submitted {new Date(payment.created_at).toLocaleString()}</p>{payment.verified_at ? <p>Verified {new Date(payment.verified_at).toLocaleString()}</p> : null}{payment.reference_number ? <p>Reference: {payment.reference_number}</p> : null}{payment.audit.find((a: { action: string }) => a.action === 'rejected') ? <p className="client-error">Rejected. Review the latest Manager audit reason before submitting again.</p> : null}</article>
        ))}</div>}</section>
      </div>
      <p className="client-info">Payment proof and acknowledgments are private documents. Cash proof is optional; GCash and Maya proof is required.</p>
    </section>
  )
}
