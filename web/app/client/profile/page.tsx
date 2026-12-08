'use client'

import { useEffect, useState, useTransition } from 'react'
import { getClientProfile, updateClientProfile } from '@/app/client/actions'

export default function ClientProfilePage() {
  const [profile, setProfile] = useState<{ fullName: string; phone: string; role: string; createdAt: string | null } | null>(null)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  useEffect(() => { void (async () => { setProfile(await getClientProfile()); setLoading(false) })() }, [])

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setMessage(''); setError('')
    const form = new FormData(event.currentTarget)
    startTransition(async () => {
      const result = await updateClientProfile({ fullName: String(form.get('fullName') || ''), phone: String(form.get('phone') || '') })
      if ('error' in result) setError(result.error)
      else { setMessage('Profile updated successfully.'); setProfile((current) => current ? { ...current, fullName: String(form.get('fullName') || '').trim(), phone: String(form.get('phone') || '').trim() } : current) }
    })
  }

  return <section className="client-page"><header className="client-page-header"><div><p className="client-eyebrow">ACCOUNT</p><h1>My Profile</h1></div></header>{loading ? <div className="client-state">Loading profile…</div> : !profile ? <div className="client-state client-error" role="alert">Profile data is unavailable.</div> : <section className="client-card client-profile-card"><form onSubmit={submit}><div className="client-field"><label htmlFor="client-profile-name">Full name</label><input id="client-profile-name" name="fullName" defaultValue={profile.fullName} maxLength={100} /></div><div className="client-field"><label htmlFor="client-profile-phone">Phone number</label><input id="client-profile-phone" name="phone" defaultValue={profile.phone} maxLength={30} /></div><dl className="client-profile-meta"><div><dt>Account role</dt><dd>{profile.role}</dd></div>{profile.createdAt ? <div><dt>Member since</dt><dd>{new Date(profile.createdAt).toLocaleDateString()}</dd></div> : null}</dl>{error ? <p className="client-error" role="alert">{error}</p> : null}{message ? <p className="client-success" role="status">{message}</p> : null}<button type="submit" className="client-primary" disabled={pending}>{pending ? 'Saving…' : 'Save profile'}</button></form></section>}</section>
}
