import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const acceptanceRoot = path.dirname(fileURLToPath(import.meta.url))
const canonicalDirectory = path.resolve(acceptanceRoot, '..', 'supabase', 'migrations')
const acceptanceDirectory = path.join(acceptanceRoot, 'supabase', 'migrations')

function migrationFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort()
}

try {
  const canonicalFiles = migrationFiles(canonicalDirectory)
  const acceptanceFiles = migrationFiles(acceptanceDirectory)
  const canonicalSet = new Set(canonicalFiles)
  const acceptanceSet = new Set(acceptanceFiles)
  const missing = canonicalFiles.filter((name) => !acceptanceSet.has(name))
  const extra = acceptanceFiles.filter((name) => !canonicalSet.has(name))
  const modified = canonicalFiles.filter((name) => (
    acceptanceSet.has(name)
    && !fs.readFileSync(path.join(canonicalDirectory, name)).equals(
      fs.readFileSync(path.join(acceptanceDirectory, name)),
    )
  ))

  if (missing.length || extra.length || modified.length) {
    console.error('Migration parity check failed.')
    if (missing.length) console.error(`Missing acceptance migrations: ${missing.join(', ')}`)
    if (extra.length) console.error(`Extra acceptance migrations: ${extra.join(', ')}`)
    if (modified.length) console.error(`Modified acceptance migrations: ${modified.join(', ')}`)
    process.exitCode = 1
  } else {
    console.log(`Migration parity verified: ${canonicalFiles.length} SQL migrations match.`)
  }
} catch (error) {
  console.error(`Migration parity check could not complete: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
