
'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const navigation = [
  { href: '/client', label: 'Dashboard' },
  { href: '/client/reservations', label: 'My Reservations' },
  { href: '/client/payments', label: 'My Payments' },
  { href: '/client/inquiries', label: 'My Inquiries' },
  { href: '/client/profile', label: 'My Profile' },
]

export default function ClientShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [error, setError] = useState('')

  const handleLogout = async () => {
    setLoggingOut(true)
    setError('')

    const supabase = createClient()
    const { error } = await supabase.auth.signOut()

    if (error) {
      setError(error.message)
      setLoggingOut(false)
      return
    }

    router.replace('/login')
    router.refresh()
  }

  return (
    <div className="client-shell">
      <aside className={open ? 'client-sidebar open' : 'client-sidebar'}>
        <Link
          href="/client"
          className="client-brand"
          onClick={() => setOpen(false)}
        >
          <strong>ROBERTO&apos;S PLACE</strong>
          <span>Client Workspace</span>
        </Link>

        <nav aria-label="Client navigation">
          {navigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={
                pathname === item.href
                  ? 'client-nav-link active'
                  : 'client-nav-link'
              }
              aria-current={pathname === item.href ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <Link href="/booking" className="client-book-link">
          Book an event
        </Link>

        <span className="client-session">
          Authenticated Client session
        </span>

        {error && (
          <p role="alert" style={{ color: '#9B3E32' }}>
            {error}
          </p>
        )}

        <button
          type="button"
          className="client-nav-link"
          onClick={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut ? 'Signing out...' : 'Log out'}
        </button>
      </aside>

      <button
        type="button"
        className="client-mobile-toggle"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? 'Close menu' : 'Open menu'}
      </button>

      <main className="client-main">{children}</main>
    </div>
  )
}
