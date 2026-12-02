'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'

const navigation = [
  { href: '/manager', label: 'Overview' },
  { href: '/manager/reservations', label: 'Reservations' },
  { href: '/manager/schedule', label: 'Schedule' },
  { href: '/manager/payments', label: 'Payments' },
  { href: '/manager/inquiries', label: 'Inquiries' },
  { href: '/manager/reports', label: 'Operational Reports' },
]

export default function ManagerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  return (
    <div className="manager-shell">
      <aside className={open ? 'manager-sidebar open' : 'manager-sidebar'}>
        <Link href="/manager" className="manager-brand" onClick={() => setOpen(false)}>
          <strong>ROBERTO&apos;S PLACE</strong>
          <span>Manager</span>
        </Link>
        <nav aria-label="Manager navigation">
          {navigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={pathname === item.href ? 'manager-nav-link active' : 'manager-nav-link'}
              aria-current={pathname === item.href ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <span className="manager-session">Authenticated Manager session</span>
      </aside>
      <button type="button" className="manager-mobile-toggle" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        {open ? 'Close menu' : 'Open menu'}
      </button>
      <main className="manager-main">{children}</main>
    </div>
  )
}
