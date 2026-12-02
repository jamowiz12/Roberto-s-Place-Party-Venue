import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const envText = fs.readFileSync('.env.local', 'utf8')
const readEnv = (name) => {
  const match = envText.match(new RegExp(`^${name}=(.*)$`, 'm'))
  return match ? match[1].replace(/^['"]|['"]$/g, '') : null
}

const url = readEnv('NEXT_PUBLIC_SUPABASE_URL')
const key = readEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
const password = 'Phase4-Cleanup-Only-2026!'

const result = spawnSync('docker', ['exec', 'supabase_db_web', 'psql', '-U', 'postgres', '-d', 'postgres', '-Atc', "select email from auth.users where email like 'phase4-%@local.test';"], { encoding: 'utf8' })
if (result.status !== 0) throw new Error(result.stderr)

for (const email of result.stdout.split(/\r?\n/).filter(Boolean)) {
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
  await client.auth.signInWithPassword({ email, password })
  const { data: objects } = await client.storage.from('payment-receipts').list('', { limit: 1000 })
  const names = (objects || []).map((item) => item.name).filter((name) => name.includes('phase4') || name.includes('Phase4'))
  if (names.length) await client.storage.from('payment-receipts').remove(names)
}

console.log(`Cleaned Storage for temporary phase4 sessions: ${result.stdout.split(/\r?\n/).filter(Boolean).length}`)
