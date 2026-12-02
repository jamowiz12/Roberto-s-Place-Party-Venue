import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const envText = fs.readFileSync('.env.local', 'utf8')
const match = envText.match(/^NEXT_PUBLIC_SUPABASE_URL=(.*)$/m)
const url = match ? match[1].replace(/^['"]|['"]$/g, '') : null
const secretKey = process.env.SERVICE_ROLE_KEY
if (!url || !secretKey) throw new Error('Local cleanup configuration unavailable')

const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
const names = [
  '0b237966-d8f1-4668-a896-b90d09687b8a/acknowledgments/phase4-89f8af7d.txt',
  'f726e738-c797-4330-8733-7f42eb1c8fda/acknowledgments/phase4-6a4ff50e.txt',
  'f95d2085-0dbe-4825-9f85-2a4daf621d14/payments/phase5-proof-73b1439b.pdf',
]

const { error } = await admin.storage.from('payment-receipts').remove(names)
if (error) throw new Error(`Exact temporary object cleanup failed: ${error.message}`)
console.log('Removed 3 exact temporary verification objects')
