'use client'

import { useState, useTransition } from 'react'
import { managerApproveOrRejectReservation } from '@/app/manager/actions'

export default function ReservationDecisionForm({ reservationId, status, eventTime }: { reservationId: number; status: string; eventTime: string | null }) {
  const [decision, setDecision] = useState<'approved' | 'rejected'>(status === 'rejected' ? 'rejected' : 'approved')
  const [endTime, setEndTime] = useState('')
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  if (status !== 'pending') return <span className="manager-readonly">Status already finalized</span>

  return (
    <form className="manager-inline-form" onSubmit={(event) => {
      event.preventDefault()
      if (!window.confirm(decision === 'approved' ? 'Approve this reservation?' : 'Reject this reservation?')) return
      setError('')
      setMessage('')
      startTransition(async () => {
        const result = await managerApproveOrRejectReservation({ reservationId, decision, reason, expectedEndTime: decision === 'approved' ? endTime : null })
        if ('error' in result) setError(result.error)
        else setMessage('Reservation updated.')
      })
    }}>
      <label htmlFor={`decision-${reservationId}`}>Decision</label>
      <select id={`decision-${reservationId}`} value={decision} onChange={(event) => setDecision(event.target.value as 'approved' | 'rejected')} disabled={pending}>
        <option value="approved">Approve</option>
        <option value="rejected">Reject</option>
      </select>
      {decision === 'approved' ? <>
        <label htmlFor={`end-${reservationId}`}>Expected end time</label>
        <input id={`end-${reservationId}`} type="time" value={endTime} min={eventTime || undefined} onChange={(event) => setEndTime(event.target.value)} required disabled={pending} />
      </> : <>
        <label htmlFor={`reason-${reservationId}`}>Rejection reason</label>
        <input id={`reason-${reservationId}`} value={reason} onChange={(event) => setReason(event.target.value)} required maxLength={500} disabled={pending} />
      </>}
      {error ? <p className="manager-error" role="alert">{error}</p> : null}
      {message ? <p className="manager-success" role="status">{message}</p> : null}
      <button type="submit" className="manager-primary-button" disabled={pending || (decision === 'rejected' && reason.trim().length < 3) || (decision === 'approved' && !endTime)}>
        {pending ? 'Saving…' : 'Save decision'}
      </button>
    </form>
  )
}
