'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

const navigation = [
  { href: '/inventory', label: 'Overview' },
  { href: '/inventory/categories', label: 'Categories' },
  { href: '/inventory/items', label: 'Items & Stock' },
  { href: '/inventory/movements', label: 'Stock Movements' },
  { href: '/inventory/allocations', label: 'Reservation Allocations' },
  { href: '/inventory/usage', label: 'Actual Usage' },
  { href: '/inventory/equipment', label: 'Equipment' },
  { href: '/inventory/reports', label: 'Reports' },
]

export default function InventoryShell({ children }: { children: React.ReactNode }) {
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
    <div className="inventory-shell">
      <aside className={open ? 'inventory-sidebar open' : 'inventory-sidebar'}>
        <Link
          href="/inventory"
          className="inventory-brand"
          onClick={() => setOpen(false)}
        >
          <strong>ROBERTO&apos;S PLACE</strong>
          <span>Inventory</span>
        </Link>

        <nav aria-label="Inventory navigation">
          {navigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={
                pathname === item.href
                  ? 'inventory-nav-link active'
                  : 'inventory-nav-link'
              }
              aria-current={pathname === item.href ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <span className="inventory-session">Authenticated Inventory session</span>

        {error && <p role="alert" style={{ color: '#9B3E32' }}>{error}</p>}

        <button
          type="button"
          className="inventory-nav-link"
          onClick={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut ? 'Signing out...' : 'Log out'}
        </button>
      </aside>

      <button
        type="button"
        className="inventory-mobile-toggle"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? 'Close menu' : 'Open menu'}
      </button>

      <main className="inventory-main">{children}</main>
    </div>
  )
}