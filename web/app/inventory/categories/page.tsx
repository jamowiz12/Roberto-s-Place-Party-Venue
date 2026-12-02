import { getInventoryCategories } from '@/lib/dal/inventory'
import { CategoryForm } from '@/components/inventory/CategoryItemForms'
import { CategoryEditor } from '@/components/inventory/InventoryEditors'

export default async function InventoryCategoriesPage(){
 const categories=await getInventoryCategories()
 return <section className="inventory-page"><header className="inventory-page-header"><div><p className="inventory-eyebrow">ORGANIZATION</p><h1>Inventory Categories</h1></div></header><div className="inventory-columns"><section className="inventory-card"><h2>Create category</h2><CategoryForm/></section><section className="inventory-card"><h2>Configured categories</h2>{categories===null?<p className="inventory-state inventory-state-error">Categories unavailable.</p>:categories.length===0?<p className="inventory-empty">No categories configured. Categories and units are entered by authorized Inventory users.</p>:<ul className="inventory-list">{categories.map(c=><li key={c.id}><strong>{c.name}</strong>{c.active?'':' · Inactive'}{c.description?<p>{c.description}</p>:null}<CategoryEditor category={c}/></li>)}</ul>}</section></div></section>
}
