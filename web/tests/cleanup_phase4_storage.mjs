import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const envText = fs.readFileSync('.env.local', 'utf8')
const readEnv = (name) => {
  const match = envText.match(new RegExp(`^${name}=(.*)$`, 'm'))
  return match ? match[1].replace(/^['"]|['"]$/g, '') : null
}

const url = readEnv('NEXT_PUBLIC_SUPABASE_URL')
const status = spawnSync('.\\node_modules\\.bin\\supabase.cmd', ['status', '-o', 'env'], { cwd: process.cwd(), encoding: 'utf8', timeout: 120000 })
if (status.status !== 0) throw new Error('Could not read local Supabase status')
const secretMatch = status.stdout.match(/^SERVICE_ROLE_KEY="([^"]+)"/m)
if (!secretMatch) throw new Error('Local service-role key unavailable')
const secretKey = secretMatch[1]

const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
const names = [
  '0b237966-d8f1-4668-a896-b90d09687b8a/acknowledgments/phase4-89f8af7d.txt',
  'f726e738-c797-4330-8733-7f42eb1c8fda/acknowledgments/phase4-6a4ff50e.txt',
]
const { error } = await admin.storage.from('payment-receipts').remove(names)
if (error) throw new Error(`Storage cleanup failed: ${error.message}`)
console.log(`Removed ${names.length} isolated test acknowledgment objects`)
