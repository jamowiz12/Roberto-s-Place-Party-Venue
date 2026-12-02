import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
const envText=fs.readFileSync('.env.local','utf8')
const read=(n)=>{const m=envText.match(new RegExp(`^${n}=(.*)$`,'m'));return m?m[1].replace(/^['"]|['"]$/g,''):null}
const status=spawnSync('powershell',['-NoProfile','-Command','$s=& .\\node_modules\\.bin\\supabase.cmd status -o env; if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}; $s'],{encoding:'utf8',timeout:120000})
if(status.status!==0)throw new Error('Could not read local Supabase status')
const secret=status.stdout.match(/^SERVICE_ROLE_KEY="([^"]+)"/m)?.[1]
if(!secret)throw new Error('Local service-role key unavailable')
const admin=createClient(read('NEXT_PUBLIC_SUPABASE_URL'),secret,{auth:{persistSession:false,autoRefreshToken:false}})
const names=['400fb4e6-103b-4493-99fb-de014f936824/acknowledgments/phase4-7d229e01.txt','5f65387e-a13c-449d-8bfc-cd6c05b6b871/payments/phase5-proof-a53829ef.pdf']
const {error}=await admin.storage.from('payment-receipts').remove(names)
if(error)throw new Error(error.message)
console.log('Removed 2 exact acceptance rerun Storage objects')
