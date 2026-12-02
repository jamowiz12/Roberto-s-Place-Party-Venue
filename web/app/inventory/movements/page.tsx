import { getInventoryItems, getInventoryMovements } from '@/lib/dal/inventory'
import { StockMovementForm } from '@/components/inventory/InventoryOperationForms'

export default async function InventoryMovementsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const params = await searchParams
  const page = Number(params.page)
  const [movements, items] = await Promise.all([
    getInventoryMovements(null, Number.isSafeInteger(page) && page > 0 ? page : 1, 25),
    getInventoryItems('', 'all', 1, 100),
  ])

  return (
    <section className="inventory-page">
      <header className="inventory-page-header"><div><p className="inventory-eyebrow">STOCK CONTROL</p><h1>Stock Movements</h1></div></header>
      <div className="inventory-columns">
        <section className="inventory-card"><h2>Record stock movement</h2><StockMovementForm items={items?.items || []}/><p className="inventory-readonly">Adjustments set a counted stock quantity; all changes require a reason and are journaled.</p></section>
        <section className="inventory-card"><h2>Movement history</h2>
          {movements === null ? <p className="inventory-state inventory-state-error">Movement data unavailable.</p> : movements.movements.length === 0 ? <p className="inventory-empty">No inventory movements have been recorded.</p> : (
            <div className="inventory-table-wrap"><table className="inventory-table"><thead><tr><th>Item</th><th>Type</th><th>Qty</th><th>Before</th><th>After</th><th>Reason</th><th>Actor</th><th>Timestamp</th></tr></thead><tbody>{movements.movements.map(m => <tr key={m.id}><td data-label="Item">#{m.item_id}</td><td data-label="Type">{m.movement_type}</td><td data-label="Qty">{m.quantity}</td><td data-label="Before">{m.previous_quantity}</td><td data-label="After">{m.resulting_quantity}</td><td data-label="Reason">{m.reason || 'Not recorded'}</td><td data-label="Actor">{m.actor_id || 'Unavailable'}</td><td data-label="Timestamp">{new Date(m.created_at).toLocaleString('en-PH')}</td></tr>)}</tbody></table></div>
          )}
        </section>
      </div>
    </section>
  )
}
