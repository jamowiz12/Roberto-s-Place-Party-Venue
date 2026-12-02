import Link from 'next/link'
import InquiryUpdateForm from '@/components/manager/InquiryUpdateForm'
import { getManagerInquiries } from '@/lib/dal/manager'

export default async function ManagerInquiriesPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const params = await searchParams
  const status = ['all', 'New', 'In Progress', 'Responded', 'Closed'].includes(params.status || '') ? (params.status || 'all') : 'all'
  const page = Number(params.page)
  const result = await getManagerInquiries(status, Number.isSafeInteger(page) && page > 0 ? page : 1, 25)

  return (
    <section className="manager-page">
      <header className="manager-page-header"><div><p className="manager-eyebrow">CUSTOMER INQUIRIES</p><h1>Inquiries</h1></div></header>
      <form className="manager-filter-bar" method="get"><label htmlFor="inquiry-status-filter">Status</label><select id="inquiry-status-filter" name="status" defaultValue={status}><option value="all">All statuses</option><option>New</option><option>In Progress</option><option>Responded</option><option>Closed</option></select><button type="submit" className="manager-primary-button">Apply</button></form>

      {result === null ? <div className="manager-state manager-state-error" role="alert">Inquiry data is unavailable.</div> : result.inquiries.length === 0 ? <div className="manager-state">No inquiries match this view.</div> : (
        <div className="manager-table-wrap"><table className="manager-table"><thead><tr><th>Customer</th><th>Event</th><th>Message</th><th>Status</th><th>Update</th></tr></thead><tbody>{result.inquiries.map((inquiry) => (
          <tr key={inquiry.id}><td data-label="Customer"><strong>{inquiry.full_name}</strong><br /><small>{inquiry.email}</small>{inquiry.contact_number ? <><br /><small>{inquiry.contact_number}</small></> : null}</td><td data-label="Event">{inquiry.event_type || 'Not specified'}<br /><small>#{inquiry.id}</small></td><td data-label="Message"><div className="manager-message">{inquiry.message}</div></td><td data-label="Status"><span className="manager-status-badge">{inquiry.status}</span></td><td data-label="Update"><InquiryUpdateForm inquiryId={inquiry.id} status={inquiry.status} notes={inquiry.internal_notes || ''} /></td></tr>
        ))}</tbody></table></div>
      )}

      {result ? <nav className="manager-pagination" aria-label="Inquiry pages">{result.page > 1 ? <Link href={`/manager/inquiries?status=${encodeURIComponent(status)}&page=${result.page - 1}`} className="manager-secondary-button">Previous</Link> : null}<span>Page {result.page}</span>{result.page * result.pageSize < result.total ? <Link href={`/manager/inquiries?status=${encodeURIComponent(status)}&page=${result.page + 1}`} className="manager-secondary-button">Next</Link> : null}</nav> : null}
    </section>
  )
}
