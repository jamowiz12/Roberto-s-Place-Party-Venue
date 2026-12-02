import Link from 'next/link'
import ReservationDecisionForm from '@/components/manager/ReservationDecisionForm'
import { getManagerReservations } from '@/lib/dal/manager'

export default async function ManagerReservationsPage({ searchParams }: { searchParams: Promise<{ search?: string; status?: string; page?: string }> }) {
  const params = await searchParams
  const search = (params.search || '').slice(0, 100)
  const status = ['all', 'pending', 'approved', 'rejected'].includes(params.status || '') ? (params.status || 'all') : 'all'
  const page = Number(params.page)
  const result = await getManagerReservations(search, status, Number.isSafeInteger(page) && page > 0 ? page : 1, 25)

  return (
    <section className="manager-page">
      <header className="manager-page-header"><div><p className="manager-eyebrow">BOOKING REVIEW</p><h1>Reservations</h1></div></header>
      <form className="manager-filter-bar" method="get">
        <label htmlFor="reservation-search">Search</label>
        <input id="reservation-search" name="search" defaultValue={search} placeholder="Customer, event, or reservation ID" />
        <label htmlFor="reservation-status">Status</label>
        <select id="reservation-status" name="status" defaultValue={status}><option value="all">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select>
        <button type="submit" className="manager-primary-button">Apply</button>
      </form>

      {result === null ? (
        <div className="manager-state manager-state-error" role="alert">Reservation data is unavailable.</div>
      ) : result.reservations.length === 0 ? (
        <div className="manager-state">No reservations match this view.</div>
      ) : (
        <div className="manager-table-wrap">
          <table className="manager-table">
            <thead><tr><th>Reservation</th><th>Customer</th><th>Event</th><th>Schedule</th><th>Payment</th><th>Decision</th></tr></thead>
            <tbody>{result.reservations.map((reservation) => (
              <tr key={reservation.id}>
                <td data-label="Reservation"><strong>#{reservation.id}</strong><br /><small>{reservation.package?.name || 'No package'}</small></td>
                <td data-label="Customer"><strong>{reservation.customer?.full_name || 'Unknown customer'}</strong><br /><small>{reservation.customer?.phone || 'No phone'}</small></td>
                <td data-label="Event"><strong>{reservation.event_type || 'Event'}</strong><br /><small>{reservation.guest_count} guests</small><br /><small>Food: {Array.isArray(reservation.selected_items) ? reservation.selected_items.join(', ') : 'None'}</small><br /><small>Equipment: {Array.isArray(reservation.equipment) ? reservation.equipment.join(', ') : 'None'}</small></td>
                <td data-label="Schedule">{reservation.event_date || 'Date TBD'} · {reservation.event_time || 'Time TBD'}<br /><small>Expected end: {reservation.expected_end_time || 'Not confirmed'}</small></td>
                <td data-label="Payment"><span className="manager-status-badge">{reservation.payment_status}</span><br /><strong>₱{Number(reservation.total).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td>
                <td data-label="Decision"><span className="manager-status-badge">{reservation.status}</span><ReservationDecisionForm reservationId={reservation.id} status={reservation.status} eventTime={reservation.event_time} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {result ? (
        <nav className="manager-pagination" aria-label="Reservation pages">
          {result.page > 1 ? <Link href={`/manager/reservations?search=${encodeURIComponent(search)}&status=${status}&page=${result.page - 1}`} className="manager-secondary-button">Previous</Link> : null}
          <span>Page {result.page}</span>
          {result.page * result.pageSize < result.total ? <Link href={`/manager/reservations?search=${encodeURIComponent(search)}&status=${status}&page=${result.page + 1}`} className="manager-secondary-button">Next</Link> : null}
        </nav>
      ) : null}
    </section>
  )
}
