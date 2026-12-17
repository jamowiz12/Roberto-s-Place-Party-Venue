import { getManagerReservations } from '@/lib/dal/manager'

export default async function ManagerSchedulePage() {
  const approved = await getManagerReservations('', 'approved', 1, 100)
  const pending = await getManagerReservations('', 'pending', 1, 100)

  return (
    <section className="manager-page">
      <header className="manager-page-header">
        <div>
          <p className="manager-eyebrow">VENUE SCHEDULE</p>
          <h1>Schedule Review</h1>
        </div>
      </header>

      <div className="manager-columns">
        <section className="manager-card">
          <h2>Approved events</h2>
          {approved?.reservations.length ? (
            <ul className="manager-list">
              {approved.reservations.map((item) => (
                <li key={item.id}>
                  #{item.id} · {item.event_type || 'Event'} ·{' '}
                  {item.event_date || 'Date TBD'} ·{' '}
                  {item.event_time || 'Start TBD'}
                </li>
              ))}
            </ul>
          ) : (
            <p className="manager-empty">No approved events are available.</p>
          )}
        </section>

        <section className="manager-card">
          <h2>Pending review</h2>
          {pending?.reservations.length ? (
            <ul className="manager-list">
              {pending.reservations.map((item) => (
                <li key={item.id}>
                  #{item.id} · {item.event_type || 'Event'} ·{' '}
                  {item.event_date || 'Date TBD'} ·{' '}
                  {item.event_time || 'Time TBD'}
                </li>
              ))}
            </ul>
          ) : (
            <p className="manager-empty">No pending schedule reviews.</p>
          )}
        </section>
      </div>
    </section>
  )
}