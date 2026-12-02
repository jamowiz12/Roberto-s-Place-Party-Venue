import { redirect } from 'next/navigation'
import { requireAuthenticatedUser } from '@/lib/auth/authorization'
import { getInventoryDashboard } from '@/lib/dal/inventory'

export default async function InventoryPage() {
  const auth = await requireAuthenticatedUser()
  if (!auth) redirect('/login?next=/inventory')
  if (auth.role !== 'inventory') {
    if (auth.role === 'administrator') redirect('/administrator')
    if (auth.role === 'manager') redirect('/manager')
    redirect('/client')
  }
  const dashboard = await getInventoryDashboard()
  return (
    <section className="inventory-page">
      <header className="inventory-page-header">
        <div>
          <p className="inventory-eyebrow">INVENTORY OVERVIEW</p>
          <h1>Inventory Dashboard</h1>
        </div>
      </header>
      {dashboard === null ? (
        <div className="inventory-state inventory-state-error" role="alert">
          Inventory data is unavailable.
        </div>
      ) : (
        <>
          <div className="inventory-summary-grid">
            <article>
              <span>Total items</span>
              <strong>{dashboard.totalItems}</strong>
            </article>
            <article>
              <span>Active items</span>
              <strong>{dashboard.activeItems}</strong>
            </article>
            <article>
              <span>Low-stock items</span>
              <strong>{dashboard.lowStock}</strong>
            </article>
            <article>
              <span>Active allocations</span>
              <strong>{dashboard.allocations}</strong>
            </article>
            <article>
              <span>Outstanding equipment</span>
              <strong>{dashboard.outstandingEquipment}</strong>
            </article>
            <article>
              <span>Usage records</span>
              <strong>{dashboard.usage}</strong>
            </article>
          </div>
          <div className="inventory-columns">
            <section className="inventory-card">
              <h2>Stock movements</h2>
              <p>
                <strong>{dashboard.movements}</strong> recorded movement(s).
              </p>
            </section>
            <section className="inventory-card">
              <h2>Threshold status</h2>
              <p>
                Low-stock totals are shown only for items with an explicitly
                configured threshold.
              </p>
            </section>
          </div>
        </>
      )}
    </section>
  )
}
