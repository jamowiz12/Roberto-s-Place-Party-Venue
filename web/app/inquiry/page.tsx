'use client'

import { useState, useTransition } from 'react'
import { createClient } from '@/lib/supabase/client'

export default function Inquiry() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  return (
    <section className="content-section">
      <div className="form-layout">
        <div>
          <p className="eyebrow">EVENT INQUIRY</p>
          <h1 className="page-title">Tell us what you&apos;re celebrating.</h1>
          <p style={{ color: '#887E74', lineHeight: 1.7 }}>Share event details and the Roberto&apos;s Place team can help you plan.</p>
        </div>
        <form className="form-card" onSubmit={(event) => {
          event.preventDefault()
          setError('')
          setSent(false)
          const form = new FormData(event.currentTarget)
          startTransition(async () => {
            try {
              const supabase = createClient()
              const { error: rpcError } = await supabase.rpc('submit_inquiry', {
                p_full_name: String(form.get('fullName') || ''),
                p_email: String(form.get('email') || ''),
                p_contact_number: String(form.get('contactNumber') || '') || null,
                p_event_type: String(form.get('eventType') || '') || null,
                p_message: String(form.get('message') || ''),
              })
              if (rpcError) setError('Your inquiry could not be saved. Please try again.')
              else {
                setSent(true)
                event.currentTarget.reset()
              }
            } catch {
              setError('Your inquiry could not be saved. Please try again.')
            }
          })
        }}>
          {sent ? <div><h2 style={{ fontFamily: 'Georgia', color: '#38251D' }}>Inquiry submitted</h2><p style={{ color: '#887E74' }}>Thank you. Your event details have been received.</p></div> : <>
            <h2>Your event details</h2>
            <div className="field"><label htmlFor="inquiry-full-name">Full name</label><input id="inquiry-full-name" name="fullName" required maxLength={100} /></div>
            <div className="field"><label htmlFor="inquiry-email">Email address</label><input id="inquiry-email" name="email" required type="email" maxLength={254} /></div>
            <div className="field"><label htmlFor="inquiry-contact">Contact number</label><input id="inquiry-contact" name="contactNumber" maxLength={30} /></div>
            <div className="field"><label htmlFor="inquiry-event-type">Event type</label><input id="inquiry-event-type" name="eventType" maxLength={100} placeholder="Birthday, wedding, corporate event..." /></div>
            <div className="field"><label htmlFor="inquiry-message">Tell us about your event</label><textarea id="inquiry-message" name="message" required minLength={10} maxLength={3000} /></div>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <button className="primary" style={{ marginTop: 18, width: '100%' }} disabled={pending}>{pending ? 'Submitting…' : 'Submit inquiry'}</button>
          </>}
        </form>
      </div>
    </section>
  )
}
