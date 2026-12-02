'use client'

import { useState, useTransition } from 'react'
import { managerVerifyPayment } from '@/app/manager/actions'

export default function PaymentDecisionForm({ paymentId, status }: { paymentId: number; status: string }) {
  const [decision, setDecision] = useState<'verified' | 'rejected'>('verified')
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  if (status !== 'pending_verification') return <span className="manager-readonly">Already reviewed</span>

  return (
    <form className="manager-inline-form" onSubmit={(event) => {
      event.preventDefault()
      if (!window.confirm(decision === 'verified' ? 'Verify this payment?' : 'Reject this payment?')) return
      setError('')
      setMessage('')
      startTransition(async () => {
        const result = await managerVerifyPayment({ paymentId, decision, reason })
        if ('error' in result) setError(result.error)
        else setMessage('Payment updated.')
      })
    }}>
      <label htmlFor={`payment-decision-${paymentId}`}>Decision</label>
      <select id={`payment-decision-${paymentId}`} value={decision} onChange={(event) => setDecision(event.target.value as 'verified' | 'rejected')} disabled={pending}><option value="verified">Verify</option><option value="rejected">Reject</option></select>
      <label htmlFor={`payment-reason-${paymentId}`}>Reason</label>
      <input id={`payment-reason-${paymentId}`} value={reason} onChange={(event) => setReason(event.target.value)} required maxLength={500} disabled={pending} />
      {error ? <p className="manager-error" role="alert">{error}</p> : null}
      {message ? <p className="manager-success" role="status">{message}</p> : null}
      <button type="submit" className="manager-primary-button" disabled={pending || reason.trim().length < 3}>{pending ? 'Saving…' : 'Save decision'}</button>
    </form>
  )
}
