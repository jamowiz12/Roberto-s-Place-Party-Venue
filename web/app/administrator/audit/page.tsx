import Link from 'next/link'
import { getAdministratorAuditFeed } from '@/lib/dal/administrator'

export default async function AdministratorAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const params = await searchParams
  const page = Number(params.page)
  const feed = await getAdministratorAuditFeed(Number.isSafeInteger(page) && page > 0 ? page : 1, 50)

  return (
    <section className="administrator-page">
      <header className="administrator-page-header">
        <div><p className="administrator-eyebrow">READ-ONLY AUDIT</p><h1>Audit Log</h1></div>
      </header>

      {feed === null ? (
        <div className="administrator-state administrator-state-error" role="alert">Audit data is unavailable.</div>
      ) : feed.events.length === 0 ? (
        <div className="administrator-state">No audit records are available.</div>
      ) : (
        <div className="administrator-table-wrap">
          <table className="administrator-table">
            <thead><tr><th>Source</th><th>Action</th><th>Actor</th><th>Target</th><th>Reason</th><th>Timestamp</th></tr></thead>
            <tbody>
              {feed.events.map((event) => (
                <tr key={`${event.source}-${event.eventId}`}>
                  <td data-label="Source"><span className="administrator-source-badge">{event.source.replaceAll('_', ' ')}</span></td>
                  <td data-label="Action">{event.action}</td>
                  <td data-label="Actor">{event.actorId || 'System or unavailable'}</td>
                  <td data-label="Target">{event.targetId || 'Unavailable'}</td>
                  <td data-label="Reason">{event.reason || 'Not recorded'}</td>
                  <td data-label="Timestamp">{new Date(event.createdAt).toLocaleString('en-PH')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {feed ? (
        <nav className="administrator-pagination" aria-label="Audit pages">
          {feed.page > 1 ? <Link href={`/administrator/audit?page=${feed.page - 1}`} className="administrator-secondary-button">Previous</Link> : null}
          <span>Page {feed.page}</span>
          {feed.events.length === feed.pageSize ? <Link href={`/administrator/audit?page=${feed.page + 1}`} className="administrator-secondary-button">Next</Link> : null}
        </nav>
      ) : null}
    </section>
  )
}
