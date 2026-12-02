import fs from 'node:fs'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const envText=fs.readFileSync('.env.local','utf8')
const read=(n)=>{const m=envText.match(new RegExp(`^${n}=(.*)$`,'m'));return m?m[1].replace(/^['"]|['"]$/g,''):null}
const url=read('NEXT_PUBLIC_SUPABASE_URL'),key=read('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
const runId=crypto.randomUUID().slice(0,8),password=`P6D-${crypto.randomUUID()}!`
const emails={manager:`phase6diag-manager-${runId}@local.test`,client:`phase6diag-client-${runId}@local.test`}
const make=()=>createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
const psql=(sql)=>{const r=spawnSync('docker',['exec','-i','supabase_db_web','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:120000});if(r.status!==0)throw new Error(r.stderr||r.stdout)}
let ids={}
try{
 for(const [k,e] of Object.entries(emails)){const c=make();const s=await c.auth.signUp({email:e,password,options:{data:{full_name:`Phase6 diag ${k}`}}});if(s.error||!s.data.user)throw new Error(s.error?.message||`setup ${k}`);ids[k]={id:s.data.user.id,client:c}}
 psql(`begin; update public.profiles set role='manager' where id='${ids.manager.id}'; update public.profiles set role='client' where id='${ids.client.id}'; insert into public.reservations(user_id,package_id,event_type,event_date,event_time,guest_count,selected_items,equipment,total,status,payment_status) select '${ids.client.id}',id,'PHASE6DIAG_${runId}',current_date+50,'18:00',10,'[]'::jsonb,'[]'::jsonb,1000,'pending','unpaid' from public.packages where active=true order by id limit 1; insert into public.reservation_payments(reservation_id,customer_id,amount,payment_method,payment_type,status,request_key) select r.id,'${ids.client.id}',500,'cash','down_payment','pending_verification','${crypto.randomUUID()}' from public.reservations r where r.event_type='PHASE6DIAG_${runId}'; commit;`)
 await ids.manager.client.auth.signInWithPassword({email:emails.manager,password})
 const res=await ids.manager.client.from('reservations').select('id').eq('event_type',`PHASE6DIAG_${runId}`).single()
 const pay=await ids.manager.client.from('reservation_payments').select('id,status').eq('reservation_id',res.data.id).single()
 const result=await ids.manager.client.rpc('verify_reservation_payment',{p_payment_id:pay.data.id,p_decision:'rejected',p_reason:'Phase6 diagnostic rejection'})
 console.log(JSON.stringify({reservationId:res.data.id,paymentId:pay.data.id,paymentStatus:pay.data.status,error:result.error?.message||null,success:!result.error}))
}catch(e){console.error(e instanceof Error?e.message:'Unknown error');process.exitCode=1}finally{
 if(ids.client||ids.manager){psql(`begin; alter table public.reservation_status_history disable trigger reservation_status_history_append_only; alter table public.reservation_payment_audit disable trigger reservation_payment_audit_append_only; delete from public.reservation_payment_audit where reservation_id in (select id from public.reservations where event_type like 'PHASE6DIAG_%'); delete from public.reservation_payments where reservation_id in (select id from public.reservations where event_type like 'PHASE6DIAG_%'); delete from public.reservations where event_type like 'PHASE6DIAG_%'; alter table public.reservation_status_history enable trigger reservation_status_history_append_only; alter table public.reservation_payment_audit enable trigger reservation_payment_audit_append_only; delete from auth.users where email like 'phase6diag-%@local.test'; commit;`)}
}
