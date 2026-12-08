'use client'

import { useEffect, useState, useTransition } from 'react'
import { getClientInquiryList, submitClientInquiry } from '@/app/client/actions'

export default function ClientInquiriesPage() {
  type InquiryHistory = { created_at: string; previous_status: string | null; new_status: string; reason: string | null }
  type ClientInquiry = { id: number; status: string; message: string; manager_response: string | null; created_at: string; history: InquiryHistory[] }
  const [inquiries, setInquiries] = useState<ClientInquiry[]>([])
  const [loading, setLoading] = useState(true)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  useEffect(() => { void (async () => { const result = await getClientInquiryList(); setInquiries(result?.inquiries || []); setLoading(false) })() }, [])

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(''); setSent(false)
    const form = new FormData(event.currentTarget)
    startTransition(async () => {
      const result = await submitClientInquiry({ fullName: String(form.get('fullName') || ''), email: String(form.get('email') || ''), contactNumber: String(form.get('contactNumber') || ''), eventType: String(form.get('eventType') || ''), message: String(form.get('message') || '') })
      if ('error' in result) setError(result.error)
      else { setSent(true); event.currentTarget.reset(); const refreshed = await getClientInquiryList(); setInquiries(refreshed?.inquiries || []) }
    })
  }

  return (
    <section className="client-page">
      <header className="client-page-header"><div><p className="client-eyebrow">CUSTOMER SUPPORT</p><h1>My Inquiries</h1></div></header>
      <div className="client-columns">
        <section className="client-card"><h2>Submit an inquiry</h2><form onSubmit={submit}>
          <div className="client-field"><label htmlFor="client-inquiry-name">Full name</label><input id="client-inquiry-name" name="fullName" required minLength={2} maxLength={100} /></div>
          <div className="client-field"><label htmlFor="client-inquiry-email">Email</label><input id="client-inquiry-email" name="email" type="email" required maxLength={254} /></div>
          <div className="client-field"><label htmlFor="client-inquiry-phone">Contact number</label><input id="client-inquiry-phone" name="contactNumber" maxLength={30} /></div>
          <div className="client-field"><label htmlFor="client-inquiry-event">Event type</label><input id="client-inquiry-event" name="eventType" maxLength={100} /></div>
          <div className="client-field"><label htmlFor="client-inquiry-message">Message</label><textarea id="client-inquiry-message" name="message" required minLength={10} maxLength={3000} /></div>
          {error ? <p className="client-error" role="alert">{error}</p> : null}{sent ? <p className="client-success" role="status">Inquiry submitted.</p> : null}
          <button type="submit" className="client-primary" disabled={pending}>{pending ? 'Submitting…' : 'Submit inquiry'}</button>
        </form></section>
        <section className="client-card"><h2>My inquiry history</h2>{loading ? <div className="client-state">Loading inquiries…</div> : inquiries.length === 0 ? <div className="client-state">No inquiries submitted yet.</div> : <div className="client-list">{inquiries.map((inquiry) => <article className="client-inquiry-row" key={inquiry.id}><div className="client-payment-heading"><strong>Inquiry #{inquiry.id}</strong><span className={`client-status ${inquiry.status.toLowerCase().replaceAll(' ','-')}`}>{inquiry.status}</span></div><p>{inquiry.message}</p>{inquiry.manager_response ? <div className="client-response"><strong>Manager response</strong><p>{inquiry.manager_response}</p></div> : <p className="client-empty-inline">No Manager response yet.</p>}<small>Submitted {new Date(inquiry.created_at).toLocaleString()}</small>{inquiry.history?.length ? <details><summary>Status history</summary>{inquiry.history.map((item: InquiryHistory) => <p key={`${item.created_at}-${item.new_status}`}><strong>{item.previous_status || 'New'} → {item.new_status}</strong>{item.reason ? ` — ${item.reason}` : ''}</p>)}</details> : null}</article>)}</div>}</section>
      </div>
    </section>
  )
}
