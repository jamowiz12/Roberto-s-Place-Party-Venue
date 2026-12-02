import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
const env=fs.readFileSync('.env.local','utf8')
const read=(n)=>{const m=env.match(new RegExp(`^${n}=(.*)$`,'m'));return m?m[1].replace(/^['"]|['"]$/g,''):null}
const status=spawnSync('powershell',['-NoProfile','-Command','$s=& .\\node_modules\\.bin\\supabase.cmd status -o env; if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}; $s'],{encoding:'utf8',timeout:120000})
if(status.status!==0)throw new Error('Could not read local Supabase status')
const secret=status.stdout.match(/^SERVICE_ROLE_KEY="([^"]+)"/m)?.[1]
if(!secret)throw new Error('Local service-role key unavailable')
const admin=createClient(read('NEXT_PUBLIC_SUPABASE_URL'),secret,{auth:{persistSession:false,autoRefreshToken:false}})
const name='c546dcb0-b064-4c33-94a7-9fa7cebe0e6f/payments/phase6-proof-9e5c0ade.pdf'
const {error}=await admin.storage.from('payment-receipts').remove([name])
if(error)throw new Error(error.message)
console.log('Removed 1 named acceptance proof object')
