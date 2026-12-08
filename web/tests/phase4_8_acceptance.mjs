import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const testsDirectory = dirname(fileURLToPath(import.meta.url))
const webDirectory = resolve(testsDirectory, '..')
const suites = [
  'foundation.test.mjs',
  'real_supabase_role_sessions.mjs',
  'phase5_administrator_security.mjs',
  'phase5_anonymous_reservation_verification.mjs',
  'phase6_manager_security.mjs',
  'phase6_acceptance.mjs',
  'phase6_inquiry_acceptance.mjs',
  'phase7_inventory_acceptance.mjs',
  'phase8_client_acceptance.mjs',
]

for (const suite of suites) {
  const result = spawnSync(process.execPath, [resolve(testsDirectory, suite)], {
    cwd: webDirectory,
    stdio: 'inherit',
  })

  if (result.error) {
    console.error(`Acceptance suite could not be started: ${suite}`)
    process.exitCode = 1
    break
  }

  if (result.status !== 0) {
    if (result.signal) console.error(`Acceptance suite terminated by signal: ${suite}`)
    process.exitCode = result.status ?? 1
    break
  }
}