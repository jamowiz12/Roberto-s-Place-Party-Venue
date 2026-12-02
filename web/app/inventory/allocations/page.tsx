import { getInventoryAllocations, getInventoryItems, getUpcomingInventoryReservations } from '@/lib/dal/inventory'
import { AllocationForm, AllocationCancelForm } from '@/components/inventory/InventoryOperationForms'

export default async function InventoryAllocationsPage() {
  const [allocations, items, reservations] = await Promise.all([
    getInventoryAllocations('all', 1, 100),
    getInventoryItems('', 'consumable', 1, 100),
    getUpcomingInventoryReservations(1, 100),
  ])

  return (
    <section className="inventory-page">
      <header className="inventory-page-header"><div><p className="inventory-eyebrow">RESERVATION PLANNING</p><h1>Inventory Allocations</h1></div></header>
      <div className="inventory-columns">
        <section className="inventory-card"><h2>Plan consumable allocation</h2><AllocationForm items={(items?.items || []).map(i=>({id:i.id,name:i.name,unit:i.unit,itemType:i.itemType,stockQuantity:i.stockQuantity}))} reservations={(reservations || []).map(r=>({reservation_id:r.reservation_id,event_type:r.event_type,event_date:r.event_date,event_time:r.event_time,expected_end_time:r.expected_end_time,guest_count:r.guest_count}))}/><p className="inventory-readonly">Planning does not deduct stock. Only approved reservations are shown.</p></section>
        <section className="inventory-card"><h2>Upcoming approved events</h2>{reservations===null?<p className="inventory-state inventory-state-error">Reservation preparation data unavailable.</p>:reservations.length===0?<p className="inventory-empty">No upcoming approved reservations.</p>:<ul className="inventory-list">{reservations.map(r=><li key={r.reservation_id}><strong>#{r.reservation_id} · {r.event_type||'Event'}</strong><p>{r.event_date} · {r.event_time||'Start unconfirmed'}–{r.expected_end_time||'End unconfirmed'} · {r.guest_count} guests</p><p>Package: {r.package_name||'Not selected'}</p><p>Selected menu: {Array.isArray(r.selected_items)?r.selected_items.join(', '):'No selections recorded'}</p><p>Requested equipment: {Array.isArray(r.equipment)?r.equipment.join(', '):'No selections recorded'}</p></li>)}</ul>}</section>
      </div>
      <section className="inventory-card inventory-section"><h2>Allocation history</h2>{allocations===null?<p className="inventory-state inventory-state-error">Allocation data unavailable.</p>:allocations.allocations.length===0?<p className="inventory-empty">No allocations recorded.</p>:<div className="inventory-table-wrap"><table className="inventory-table"><thead><tr><th>Reservation</th><th>Item</th><th>Quantity</th><th>Status</th><th>Created</th><th>Action</th></tr></thead><tbody>{allocations.allocations.map(a=><tr key={a.id}><td data-label="Reservation">#{a.reservation_id}</td><td data-label="Item">#{a.item_id}</td><td data-label="Quantity">{a.quantity}</td><td data-label="Status">{a.status}</td><td data-label="Created">{new Date(a.created_at).toLocaleString('en-PH')}</td><td data-label="Action"><AllocationCancelForm allocationId={a.id} status={a.status}/></td></tr>)}</tbody></table></div>}</section>
    </section>
  )
}
