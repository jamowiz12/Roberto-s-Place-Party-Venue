import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const envText=fs.readFileSync('.env.local','utf8')
const read=(n)=>{const m=envText.match(new RegExp(`^${n}=(.*)$`,'m'));return m?m[1].replace(/^['"]|['"]$/g,''):null}
const url=read('NEXT_PUBLIC_SUPABASE_URL')
const status=spawnSync('powershell',['-NoProfile','-Command','$s=& .\\node_modules\\.bin\\supabase.cmd status -o env; if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}; $s'],{encoding:'utf8',timeout:120000})
if(status.status!==0)throw new Error('Could not read local Supabase status')
const secret=status.stdout.match(/^SERVICE_ROLE_KEY="([^"]+)"/m)?.[1]
if(!secret)throw new Error('Local service-role key unavailable')
const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
const name='26142e16-281a-4b42-bceb-b04f27f78093/payments/phase6-proof-25074a6e.pdf'
const {error}=await admin.storage.from('payment-receipts').remove([name])
if(error)throw new Error(error.message)
console.log('Removed 1 exact Phase 6 test proof')
