export default function AdministratorSettingsPage() {
  return (
    <section className="administrator-page">
      <header className="administrator-page-header">
        <div><p className="administrator-eyebrow">CONFIGURATION</p><h1>System Settings</h1></div>
      </header>

      <div className="administrator-columns">
        <section className="administrator-card">
          <h2>Current supported settings</h2>
          <p>No configurable system values are currently backed by an approved existing schema.</p>
        </section>
        <section className="administrator-card">
          <h2>Awaiting business decision</h2>
          <ul className="administrator-unresolved-list">
            <li>Venue timezone</li>
            <li>Setup/cleanup buffers</li>
            <li>Venue capacity</li>
            <li>Inventory thresholds</li>
            <li>Inquiry service levels</li>
          </ul>
        </section>
      </div>
    </section>
  )
}
