import Link from 'next/link'
import { getClientReservations } from '@/lib/dal/client'

const money = (value: number) => `₱${value.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default async function ClientReservationsPage() {
  const result = await getClientReservations()
  if (!result) return <section className="client-page"><div className="client-state client-error" role="alert">Reservation data is unavailable.</div></section>
  return (
    <section className="client-page">
      <header className="client-page-header"><div><p className="client-eyebrow">YOUR EVENTS</p><h1>My Reservations</h1></div><Link href="/booking" className="client-primary">New reservation</Link></header>
      {result.reservations.length === 0 ? <div className="client-state"><p>You do not have any reservations yet.</p><Link href="/booking" className="client-primary">Start a booking</Link></div> : (
        <div className="client-reservation-list">{result.reservations.map((reservation) => {
          const verified = reservation.payments.filter((p: { status: string }) => p.status === 'verified').reduce((sum: number, p: { amount: number }) => sum + Number(p.amount), 0)
          const balance = Math.max(0, Number(reservation.total) - verified)
          return <article id={`reservation-${reservation.id}`} className="client-card client-reservation" key={reservation.id}>
            <div className="client-card-heading"><div><p className="client-eyebrow">RESERVATION #{reservation.id}</p><h2>{reservation.event_type || 'Event reservation'}</h2></div><strong>{money(Number(reservation.total))}</strong></div>
            <div className="client-detail-grid">
              <p><span>Event date</span><strong>{reservation.event_date || 'Pending'}</strong></p>
              <p><span>Preferred start</span><strong>{reservation.event_time || 'Pending'}</strong></p>
              <p><span>Confirmed end</span><strong>{reservation.expected_end_time || 'Not confirmed by Manager'}</strong></p>
              <p><span>Guests</span><strong>{reservation.guest_count}</strong></p>
              <p><span>Package</span><strong>{reservation.package?.name || 'Not assigned'}</strong></p>
              <p><span>Remaining balance</span><strong>{money(balance)}</strong></p>
            </div>
            <p><span className={`client-status ${reservation.status}`}>{reservation.status}</span> <span className={`client-status ${reservation.payment_status}`}>{reservation.payment_status.replaceAll('_',' ')}</span></p>
            <div className="client-detail-block"><h3>Selections</h3><p><strong>Food:</strong> {Array.isArray(reservation.selected_items) ? reservation.selected_items.join(', ') || 'None' : 'None'}</p><p><strong>Equipment:</strong> {Array.isArray(reservation.equipment) ? reservation.equipment.join(', ') || 'None' : 'None'}</p></div>
            <div className="client-detail-block"><h3>Reservation history</h3>{reservation.history.length === 0 ? <p className="client-empty-inline">No decisions recorded.</p> : <div className="client-list">{reservation.history.map((item: { created_at: string; previous_status: string | null; new_status: string; reason: string | null }) => <div className="client-list-row" key={`${item.created_at}-${item.new_status}`}><div><strong>{item.previous_status || 'New'} → {item.new_status}</strong>{item.reason ? <small>{item.reason}</small> : null}</div><small>{new Date(item.created_at).toLocaleString()}</small></div>)}</div>}</div>
            <Link href={`/client/payments?reservation=${reservation.id}`} className="client-secondary">View payment summary</Link>
          </article>
        })}</div>
      )}
    </section>
  )
}
