import fs from 'node:fs'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const envText=fs.readFileSync('.env.local','utf8')
const read=(n)=>{const m=envText.match(new RegExp(`^${n}=(.*)$`,'m'));return m?m[1].replace(/^['"]|['"]$/g,''):null}
const url=read('NEXT_PUBLIC_SUPABASE_URL'),key=read('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
const runId=crypto.randomUUID().slice(0,8),password=`Inquiry-${crypto.randomUUID()}!`
const make=()=>createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
const psql=(sql)=>{const r=spawnSync('docker',['exec','-i','supabase_db_web','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:120000});if(r.status!==0)throw new Error(r.stderr||r.stdout)}
let ids={}
try{
 const cA=make(),cB=make()
 const sa=await cA.auth.signUp({email:`inq-client-a-${runId}@local.test`,password,options:{data:{full_name:'Inquiry Client A'}}})
 const sb=await cB.auth.signUp({email:`inq-client-b-${runId}@local.test`,password,options:{data:{full_name:'Inquiry Client B'}}})
 if(sa.error||sb.error||!sa.data.user||!sb.data.user)throw new Error('Temporary inquiry users failed')
 ids.a=sa.data.user.id;ids.b=sb.data.user.id
 psql(`begin; update public.profiles set role='client' where id='${ids.a}'; update public.profiles set role='client' where id='${ids.b}'; commit;`)
 await cA.auth.signInWithPassword({email:`inq-client-a-${runId}@local.test`,password})
 await cB.auth.signInWithPassword({email:`inq-client-b-${runId}@local.test`,password})
 const ownSubmit=await cA.rpc('submit_inquiry',{p_full_name:'Inquiry Client A',p_email:`own-${runId}@local.test`,p_contact_number:null,p_event_type:'Birthday',p_message:'Phase6 client ownership acceptance inquiry'})
 if(ownSubmit.error)throw new Error(ownSubmit.error.message)
 const inq=await cA.from('inquiries').select('id,submitter_user_id,email').eq('email',`own-${runId}@local.test`).maybeSingle()
 const cross=await cA.from('inquiries').select('id').neq('submitter_user_id',ids.a)
 const ownRead=!inq.error&&inq.data?.submitter_user_id===ids.a
 const crossRead=!cross.error&&(cross.data||[]).length===0
 console.log(JSON.stringify({role:'Client',operation:'own inquiry read',expected:'Allowed',actual:ownRead?'Allowed':'Denied',pass:ownRead}))
 console.log(JSON.stringify({role:'Client',operation:'another client inquiry read',expected:'Denied',actual:crossRead?'Denied':'Unexpected success',pass:crossRead}))
 if(!ownRead||!crossRead)process.exitCode=2
}catch(e){console.error(e instanceof Error?e.message:'Unknown error');process.exitCode=1}finally{if(ids.a||ids.b)psql(`begin;
 alter table public.inquiry_status_history disable trigger inquiry_status_history_append_only;
 delete from public.inquiry_status_history where inquiry_id in (select id from public.inquiries where email like '%${runId}%');
 delete from public.inquiries where email like '%${runId}%';
 alter table public.inquiry_status_history enable trigger inquiry_status_history_append_only;
 delete from auth.users where id in (${ids.a?`'${ids.a}'`:"''::uuid"},${ids.b?`'${ids.b}'`:"''::uuid"}); commit;`) }
