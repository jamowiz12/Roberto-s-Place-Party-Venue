
'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const navigation = [
  { href: '/administrator', label: 'Overview' },
  { href: '/administrator/users', label: 'Accounts & Roles' },
  { href: '/administrator/reports', label: 'Global Reports' },
  { href: '/administrator/audit', label: 'Audit Log' },
  { href: '/administrator/settings', label: 'System Settings' },
]

export default function AdministratorShell({ children }: { children: React.ReactNode }) {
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
    <div className="administrator-shell">
      <aside className={open ? 'administrator-sidebar open' : 'administrator-sidebar'}>
        <Link href="/administrator" className="administrator-brand" onClick={() => setOpen(false)}>
          <strong>ROBERTO&apos;S PLACE</strong>
          <span>Administrator</span>
        </Link>

        <nav aria-label="Administrator navigation">
          {navigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={pathname === item.href ? 'administrator-nav-link active' : 'administrator-nav-link'}
              aria-current={pathname === item.href ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <span className="administrator-signout-disabled">Authenticated session</span>

        {error && <p role="alert" style={{ color: '#9B3E32' }}>{error}</p>}

        <button
          type="button"
          className="administrator-nav-link"
          onClick={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut ? 'Signing out...' : 'Log out'}
        </button>
      </aside>

      <button
        type="button"
        className="administrator-mobile-toggle"
        aria-expanded={open}
        aria-controls="administrator-sidebar"
        onClick={() => setOpen((current) => !current)}
      >
        {open ? 'Close menu' : 'Open menu'}
      </button>

      <main className="administrator-main" id="main-content">
        {children}
      </main>
    </div>
  )
}
