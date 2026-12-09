
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function Register() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setMessage('')
    setPending(true)

    try {
      const supabase = createClient()

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: name.trim() },
        },
      })

      if (error) {
        setError(error.message)
        return
      }

      if (data.session) {
        setMessage('Account created successfully! Redirecting...')
        router.replace('/client')
        router.refresh()
      } else {
        setMessage(
          'Account created. Email confirmation is still required by the authentication settings.'
        )
      }
    } catch {
      setError('Unable to create your account. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="content-section">
      <div style={{ maxWidth: 460, margin: 'auto' }} className="form-card">
        <p className="eyebrow">CREATE YOUR ACCOUNT</p>
        <h1 className="page-title">Join Roberto&apos;s Place</h1>

        <form onSubmit={submit}>
          <div className="field">
            <label>Full name</label>
            <input required value={name} onChange={e => setName(e.target.value)} />
          </div>

          <div className="field">
            <label>Email address</label>
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label>Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
          </div>

          {error ? <p style={{ color: '#9B3E32' }}>{error}</p> : null}
          {message ? <p style={{ color: '#466657' }}>{message}</p> : null}

          <button
            className="primary"
            style={{ width: '100%', marginTop: 18 }}
            disabled={pending}
          >
            {pending ? 'Creating account...' : 'Create account'}
          </button>
        </form>
      </div>
    </section>
  )
}
