import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/authorization'
import { getClientDashboard } from '@/lib/dal/client'

export default async function ClientPage() {
  const auth = await requireAuthenticatedUser()
  if (!auth) redirect('/login?next=/client')
  if (auth.role !== 'client') redirect(auth.role === 'administrator' ? '/administrator' : auth.role === 'manager' ? '/manager' : '/inventory')

  const data = await getClientDashboard()
  if (!data) return <section className="client-page"><div className="client-state client-error" role="alert">Dashboard data is unavailable.</div></section>

  const money = (value: number) => `₱${value.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  return (
    <section className="client-page">
      <header className="client-page-header"><div><p className="client-eyebrow">CUSTOMER WORKSPACE</p><h1>Dashboard</h1></div><Link href="/booking" className="client-primary">Book an event</Link></header>
      <div className="client-summary-grid">
        <article><span>Total reservations</span><strong>{data.totalReservations}</strong></article>
        <article><span>Pending reservations</span><strong>{data.pendingReservations}</strong></article>
        <article><span>Approved reservations</span><strong>{data.approvedReservations}</strong></article>
        <article><span>Upcoming events</span><strong>{data.upcomingEvents}</strong></article>
        <article><span>Outstanding balance</span><strong>{money(data.outstandingBalance)}</strong></article>
      </div>
      <div className="client-columns">
        <section className="client-card"><h2>Recent payment activity</h2>{data.recentPayments.length === 0 ? <div className="client-state">No payment activity yet.</div> : <div className="client-list">{data.recentPayments.map((payment) => <div key={payment.id} className="client-list-row"><div><strong>{money(Number(payment.amount))}</strong><small>Payment #{payment.id} · Reservation #{payment.reservation_id}</small></div><span className={`client-status ${payment.status}`}>{payment.status.replaceAll('_',' ')}</span></div>)}</div>}</section>
        <section className="client-card"><h2>Recent inquiry updates</h2>{data.recentInquiries.length === 0 ? <div className="client-state">No inquiries submitted yet.</div> : <div className="client-list">{data.recentInquiries.map((inquiry) => <div key={inquiry.id} className="client-list-row"><div><strong>Inquiry #{inquiry.id}</strong><small>{new Date(inquiry.updated_at).toLocaleString()}</small></div><span className={`client-status ${inquiry.status.toLowerCase().replaceAll(' ','-')}`}>{inquiry.status}</span></div>)}</div>}</section>
      </div>
    </section>
  )
}
