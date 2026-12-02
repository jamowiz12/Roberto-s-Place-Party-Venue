'use client'

import { useState, useTransition } from 'react'
import { assignAdministratorStaffRole } from '@/app/administrator/actions'

type Role = 'administrator' | 'manager' | 'inventory' | 'client'

export default function RoleAssignmentForm({ targetUserId, currentRole }: { targetUserId: string; currentRole: Role }) {
  const [role, setRole] = useState<Role>(currentRole)
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  return (
    <form
      className="administrator-role-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (!window.confirm(`Change this account's role to ${role}?`)) return
        setError('')
        setMessage('')
        startTransition(async () => {
          const result = await assignAdministratorStaffRole({ targetUserId, role, reason })
          if ('error' in result) setError(result.error)
          else setMessage('Role updated and recorded in history.')
        })
      }}
    >
      <label htmlFor={`role-${targetUserId}`}>Canonical role</label>
      <select id={`role-${targetUserId}`} value={role} onChange={(event) => setRole(event.target.value as Role)} disabled={pending}>
        <option value="administrator">Administrator</option>
        <option value="manager">Manager</option>
        <option value="inventory">Inventory</option>
        <option value="client">Client</option>
      </select>
      <label htmlFor={`reason-${targetUserId}`}>Change reason</label>
      <input id={`reason-${targetUserId}`} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} disabled={pending} required />
      {error ? <p className="administrator-error" role="alert">{error}</p> : null}
      {message ? <p className="administrator-success" role="status">{message}</p> : null}
      <button type="submit" className="administrator-primary-button" disabled={pending || role === currentRole || reason.trim().length < 3}>
        {pending ? 'Saving…' : 'Change role'}
      </button>
    </form>
  )
}
