'use client'

import { useState, useTransition } from 'react'
import { managerUpdateInquiry } from '@/app/manager/actions'

type InquiryStatus = 'New' | 'In Progress' | 'Responded' | 'Closed'

export default function InquiryUpdateForm({ inquiryId, status, notes }: { inquiryId: number; status: InquiryStatus; notes: string }) {
  const [nextStatus, setNextStatus] = useState<InquiryStatus>(status)
  const [internalNotes, setInternalNotes] = useState(notes || '')
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [response, setResponse] = useState('')
  const [pending, startTransition] = useTransition()

  return (
    <form className="manager-inline-form" onSubmit={(event) => {
      event.preventDefault()
      setError('')
      setMessage('')
      startTransition(async () => {
        const result = await managerUpdateInquiry({ inquiryId, status: nextStatus, internalNotes, response, reason })
        if ('error' in result) setError(result.error)
        else setMessage('Inquiry updated.')
      })
    }}>
      <label htmlFor={`inquiry-status-${inquiryId}`}>Status</label>
      <select id={`inquiry-status-${inquiryId}`} value={nextStatus} onChange={(event) => setNextStatus(event.target.value as InquiryStatus)} disabled={pending}><option>New</option><option>In Progress</option><option>Responded</option><option>Closed</option></select>
      <label htmlFor={`inquiry-notes-${inquiryId}`}>Internal notes</label>
      <textarea id={`inquiry-notes-${inquiryId}`} value={internalNotes} onChange={(event) => setInternalNotes(event.target.value)} maxLength={3000} disabled={pending} />
      <label htmlFor={`inquiry-reason-${inquiryId}`}>Status reason</label>
      <input id={`inquiry-reason-${inquiryId}`} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} disabled={pending} />
      <label htmlFor={`inquiry-response-${inquiryId}`}>Official response</label>
      <input id={`inquiry-response-${inquiryId}`} value={response} onChange={(event) => setResponse(event.target.value)} maxLength={500} disabled={pending} />
      {error ? <p className="manager-error" role="alert">{error}</p> : null}
      {message ? <p className="manager-success" role="status">{message}</p> : null}
      <button type="submit" className="manager-primary-button" disabled={pending}>{pending ? 'Saving…' : 'Update inquiry'}</button>
    </form>
  )
}
