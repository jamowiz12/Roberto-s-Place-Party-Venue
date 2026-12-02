'use client'

import { usePathname } from 'next/navigation'
import Header from '@/components/Header'
import Footer from '@/components/Footer'

export default function RootShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const workspaceRoute = /^\/(administrator|manager|inventory|client)(\/|$)/.test(pathname)

  if (workspaceRoute) {
    return <>{children}</>
  }

  return (
    <>
      <Header />
      <main>{children}</main>
      <Footer />
    </>
  )
}
