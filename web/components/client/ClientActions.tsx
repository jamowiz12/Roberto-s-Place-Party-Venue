'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { createClient } from '@/lib/supabase/client'
import { removeUnreferencedPaymentProof, submitReservationPayment } from '@/app/actions'

export default function ClientPaymentForm({ reservationId, reservationTotal, verifiedTotal, pendingTotal }: { reservationId: number; reservationTotal: number; verifiedTotal: number; pendingTotal: number }) {
  const router = useRouter()
  const [paymentType, setPaymentType] = useState<'down_payment' | 'full_payment' | 'balance_payment'>('down_payment')
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'gcash_in_person' | 'maya_in_person'>('cash')
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [proof, setProof] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const remaining = reservationTotal - verifiedTotal
  const available = remaining - pendingTotal
  const requiresProof = paymentMethod !== 'cash'
  const preview = paymentType === 'down_payment' ? Math.round(reservationTotal * 50) / 100 : paymentType === 'full_payment' ? available : Number(amount)

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (preview <= 0 || preview > available) { setError('Enter an amount within the available verified balance.'); return }
    if (requiresProof && !proof) { setError('GCash and Maya payments require proof.'); return }

    startTransition(async () => {
      try {
        let receiptPath: string | null = null
        const requestKey = crypto.randomUUID()
        if (proof) {
          if (proof.size > 5 * 1024 * 1024 || !['image/jpeg','image/png','image/webp','application/pdf'].includes(proof.type)) {
            setError('Use a JPEG, PNG, WebP, or PDF file no larger than 5 MB.'); return
          }
          const supabase = createClient()
          const claims = await supabase.auth.getClaims()
          const userId = claims.data?.claims?.sub
          if (claims.error || !userId) { setError('Please log in again.'); return }
          const extension = proof.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g,'') || 'jpg'
          receiptPath = `${userId}/payments/${requestKey}.${extension}`
          const upload = await supabase.storage.from('payment-receipts').upload(receiptPath, proof, { contentType: proof.type, upsert: false })
          if (upload.error) { setError('Payment proof could not be uploaded.'); return }
        }
        const result = await submitReservationPayment({ reservationId, paymentType, paymentMethod, requestedAmount: paymentType === 'balance_payment' ? preview : null, receiptPath, referenceNumber: reference, requestKey })
        if ('error' in result) {
          if (receiptPath) await removeUnreferencedPaymentProof(receiptPath)
          setError(result.error || 'The payment could not be submitted.')
        } else {
          setAmount(''); setReference(''); setProof(null); router.refresh()
        }
      } catch { setError('The payment could not be submitted. Please try again.') }
    })
  }

  if (remaining <= 0) return <p className="client-settled">This reservation has no remaining balance.</p>
  return (
    <details className="client-payment-form">
      <summary>Submit an in-person payment</summary>
      <form onSubmit={submit}>
        <div className="client-form-grid">
          <div className="client-field"><label htmlFor={`client-payment-type-${reservationId}`}>Payment type</label><select id={`client-payment-type-${reservationId}`} value={paymentType} onChange={(e) => setPaymentType(e.target.value as typeof paymentType)}><option value="down_payment">50% down payment</option><option value="full_payment">Full available balance</option><option value="balance_payment">Balance payment</option></select></div>
          {paymentType === 'balance_payment' ? <div className="client-field"><label htmlFor={`client-payment-amount-${reservationId}`}>Amount</label><input id={`client-payment-amount-${reservationId}`} type="number" min="0.01" max={available} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></div> : null}
          <div className="client-field"><label htmlFor={`client-payment-method-${reservationId}`}>In-person method</label><select id={`client-payment-method-${reservationId}`} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}><option value="cash">Cash</option><option value="gcash_in_person">GCash in person</option><option value="maya_in_person">Maya in person</option></select></div>
          <div className="client-field"><label htmlFor={`client-payment-reference-${reservationId}`}>Reference (optional)</label><input id={`client-payment-reference-${reservationId}`} maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} /></div>
          <div className="client-field"><label htmlFor={`client-payment-proof-${reservationId}`}>Payment proof {requiresProof ? '(required)' : '(optional)'}</label><input id={`client-payment-proof-${reservationId}`} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required={requiresProof} onChange={(e) => setProof(e.target.files?.[0] || null)} /></div>
        </div>
        {error ? <p className="client-error" role="alert">{error}</p> : null}
        <button type="submit" className="client-primary" disabled={pending}>{pending ? 'Submitting…' : 'Submit payment'}</button>
      </form>
    </details>
  )
}
