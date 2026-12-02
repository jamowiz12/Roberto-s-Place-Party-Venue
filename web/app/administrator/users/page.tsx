import Link from 'next/link'
import RoleAssignmentForm from '@/components/administrator/RoleAssignmentForm'
import { getAdministratorAccounts } from '@/lib/dal/administrator'

export default async function AdministratorUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; role?: string; page?: string }>
}) {
  const params = await searchParams
  const search = (params.search || '').slice(0, 100)
  const role = ['all', 'administrator', 'manager', 'inventory', 'client'].includes(params.role || '') ? (params.role || 'all') : 'all'
  const page = Number(params.page)
  const result = await getAdministratorAccounts(search, role, Number.isSafeInteger(page) && page > 0 ? page : 1, 25)

  const totalPages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1

  return (
    <section className="administrator-page">
      <header className="administrator-page-header">
        <div><p className="administrator-eyebrow">ACCOUNT GOVERNANCE</p><h1>Accounts & Roles</h1></div>
      </header>

      <form className="administrator-filter-bar" method="get">
        <label htmlFor="account-search">Search</label>
        <input id="account-search" name="search" defaultValue={search} placeholder="Name, phone, or account ID" />
        <label htmlFor="account-role">Role</label>
        <select id="account-role" name="role" defaultValue={role}>
          <option value="all">All roles</option>
          <option value="administrator">Administrator</option>
          <option value="manager">Manager</option>
          <option value="inventory">Inventory</option>
          <option value="client">Client</option>
        </select>
        <button type="submit" className="administrator-primary-button">Apply filters</button>
      </form>

      {result === null ? (
        <div className="administrator-state administrator-state-error" role="alert">Account data is unavailable.</div>
      ) : result.accounts.length === 0 ? (
        <div className="administrator-state">No accounts match this search.</div>
      ) : (
        <div className="administrator-table-wrap">
          <table className="administrator-table">
            <thead><tr><th>Account</th><th>Role</th><th>Created</th><th>Role change</th></tr></thead>
            <tbody>
              {result.accounts.map((account) => (
                <tr key={account.id}>
                  <td data-label="Account"><strong>{account.fullName}</strong><br /><small>{account.id}</small>{account.phone ? <><br /><small>{account.phone}</small></> : null}</td>
                  <td data-label="Role"><span className={`administrator-role-badge role-${account.role}`}>{account.role}</span></td>
                  <td data-label="Created">{new Date(account.createdAt).toLocaleDateString('en-PH')}</td>
                  <td data-label="Role change"><RoleAssignmentForm targetUserId={account.id} currentRole={account.role} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result ? (
        <nav className="administrator-pagination" aria-label="Account pages">
          {result.page > 1 ? <Link href={`/administrator/users?search=${encodeURIComponent(search)}&role=${role}&page=${result.page - 1}`} className="administrator-secondary-button">Previous</Link> : null}
          <span>Page {result.page} of {totalPages}</span>
          {result.page < totalPages ? <Link href={`/administrator/users?search=${encodeURIComponent(search)}&role=${role}&page=${result.page + 1}`} className="administrator-secondary-button">Next</Link> : null}
        </nav>
      ) : null}

      <div className="administrator-notice">
        <strong>Account activation unavailable</strong>
        <p>The existing profile schema has no activation/deactivation field and no approved account-ban workflow.</p>
      </div>
    </section>
  )
}
