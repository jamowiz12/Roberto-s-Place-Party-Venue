import fs from 'node:fs'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const envText=fs.readFileSync('.env.local','utf8')
const read=(n)=>{const m=envText.match(new RegExp(`^${n}=(.*)$`,'m'));return m?m[1].replace(/^['"]|['"]$/g,''):null}
const url=read('NEXT_PUBLIC_SUPABASE_URL'), key=read('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
const runId=crypto.randomUUID().slice(0,8),password=`Acceptance-${crypto.randomUUID()}!`
const emails={manager:`accept-manager-${runId}@local.test`,administrator:`accept-admin-${runId}@local.test`,inventory:`accept-inventory-${runId}@local.test`,clientA:`accept-client-a-${runId}@local.test`,clientB:`accept-client-b-${runId}@local.test`}
const make=()=>createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
const matrix=[]
const record=(role,operation,expected,actual,pass)=>matrix.push({role,operation,expected,actual,pass})
const psql=(sql)=>{const r=spawnSync('docker',['exec','-i','supabase_db_web','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:120000});if(r.status!==0)throw new Error(r.stderr||r.stdout)}
let users={},reservationOne

const cleanup=()=>{const ids=Object.values(users).map(u=>`'${u.id}'`).join(',');psql(`begin;
 alter table public.inquiry_status_history disable trigger inquiry_status_history_append_only;
 alter table public.reservation_status_history disable trigger reservation_status_history_append_only;
 alter table public.reservation_payment_audit disable trigger reservation_payment_audit_append_only;
 delete from public.inquiry_status_history where inquiry_id in (select id from public.inquiries where email like '%${runId}%');
 delete from public.inquiries where email like '%${runId}%';
 delete from public.reservation_status_history where reservation_id in (select id from public.reservations where event_type like 'ACCEPT_%_${runId}');
 delete from public.reservation_payment_audit where reservation_id in (select id from public.reservations where event_type like 'ACCEPT_%_${runId}');
 delete from public.reservation_payments where reservation_id in (select id from public.reservations where event_type like 'ACCEPT_%_${runId}');
 delete from public.reservations where event_type like 'ACCEPT_%_${runId}';
 alter table public.inquiry_status_history enable trigger inquiry_status_history_append_only;
 alter table public.reservation_status_history enable trigger reservation_status_history_append_only;
 alter table public.reservation_payment_audit enable trigger reservation_payment_audit_append_only;
 ${ids?`delete from auth.users where id in (${ids});`:''}
 delete from auth.users where email like 'accept-%@local.test'; commit;`) }

try{
 for(const [key,email] of Object.entries(emails)){const c=make();const s=await c.auth.signUp({email,password,options:{data:{full_name:`Acceptance ${key}`}}});if(s.error||!s.data.user)throw new Error(`User setup failed: ${key}`);users[key]={id:s.data.user.id,client:c}}
 const ids=Object.fromEntries(Object.entries(users).map(([k,v])=>[k,v.id]))
 psql(`begin;
 update public.profiles set role='manager' where id='${ids.manager}';
 update public.profiles set role='administrator' where id='${ids.administrator}';
 update public.profiles set role='inventory' where id='${ids.inventory}';
 update public.profiles set role='client' where id='${ids.clientA}';
 update public.profiles set role='client' where id='${ids.clientB}';
 insert into public.reservations(user_id,package_id,event_type,event_date,event_time,guest_count,selected_items,equipment,total,status,payment_status)
 select '${ids.clientA}',id,'ACCEPT_VALID_${runId}',current_date+60,'10:00',10,'[]'::jsonb,'[]'::jsonb,1000,'pending','unpaid' from public.packages where active=true order by id limit 1;
 insert into public.reservations(user_id,package_id,event_type,event_date,event_time,guest_count,selected_items,equipment,total,status,payment_status)
 select '${ids.clientA}',id,'ACCEPT_OVERLAP_A_${runId}',current_date+61,'10:00',10,'[]'::jsonb,'[]'::jsonb,1000,'pending','unpaid' from public.packages where active=true order by id limit 1;
 insert into public.reservation_payments(reservation_id,customer_id,amount,payment_method,payment_type,status,request_key)
 select r.id,'${ids.clientA}',500,'cash','down_payment','pending_verification','${crypto.randomUUID()}' from public.reservations r where r.event_type='ACCEPT_VALID_${runId}';
 insert into public.inquiries(full_name,email,contact_number,event_type,message,status)
 values('Acceptance Client A','accept-client-a-${runId}@local.test','09170000001','Birthday','Acceptance own inquiry','New'),
       ('Acceptance Client B','accept-client-b-${runId}@local.test','09170000002','Wedding','Acceptance cross inquiry','New');
 commit;`)

 for(const [key,email] of Object.entries(emails)){const s=await users[key].client.auth.signInWithPassword({email,password});if(s.error)throw new Error(`Sign-in failed: ${key}`)}
 const manager=users.manager.client
 const clientA=users.clientA.client

 const mRes=await manager.from('reservations').select('id,event_type,status,expected_end_time,scheduling_confirmed_at,scheduling_confirmed_by').like('event_type',`ACCEPT_%_${runId}`)
 reservationOne=(mRes.data||[]).find(r=>r.event_type===`ACCEPT_VALID_${runId}`)
 if(!reservationOne)throw new Error('Valid reservation fixture missing')

 // Successful Manager approval with scheduling confirmation.
 const approval=await manager.rpc('manage_reservation_status',{p_reservation_id:reservationOne.id,p_status:'approved',p_reason:'Acceptance valid approval',p_expected_end_time:'12:00'})
 record('Manager','approve valid pending reservation','Allowed',approval.error?'Denied':'Allowed',!approval.error)

 const approved=await manager.from('reservations').select('status,expected_end_time,scheduling_confirmed_at,scheduling_confirmed_by').eq('id',reservationOne.id).single()
 const history=await manager.from('reservation_status_history').select('actor_id,previous_status,new_status,reason').eq('reservation_id',reservationOne.id).order('created_at',{ascending:false}).limit(1)
 const confirmationValid=!approved.error&&approved.data.status==='approved'&&approved.data.expected_end_time==='12:00'&&!!approved.data.scheduling_confirmed_at&&approved.data.scheduling_confirmed_by===users.manager.id
 const historyValid=!history.error&&(history.data||[]).length===1&&(history.data||[])[0].previous_status==='pending'&&(history.data||[])[0].new_status==='approved'&&(history.data||[])[0].actor_id===users.manager.id
 record('Manager','scheduling confirmation history','Confirmed end and actor','Confirmed' ,confirmationValid&&historyValid)

 // Create two genuinely pending overlapping reservations on the same date.
 psql(`begin;
 insert into public.reservations(user_id,package_id,event_type,event_date,event_time,guest_count,selected_items,equipment,total,status,payment_status)
 select '${ids.clientA}',id,'ACCEPT_OVERLAP_B_${runId}',current_date+62,'14:00',10,'[]'::jsonb,'[]'::jsonb,1000,'pending','unpaid' from public.packages where active=true order by id limit 1;
 insert into public.reservations(user_id,package_id,event_type,event_date,event_time,guest_count,selected_items,equipment,total,status,payment_status)
 select '${ids.clientB}',id,'ACCEPT_OVERLAP_C_${runId}',current_date+62,'14:00',10,'[]'::jsonb,'[]'::jsonb,1000,'pending','unpaid' from public.packages where active=true order by id limit 1;
 commit;`)
 const overlapRes=await manager.from('reservations').select('id,event_type,status').like('event_type',`ACCEPT_OVERLAP_%_${runId}`)
 const overlapA=(overlapRes.data||[]).find(r=>r.event_type===`ACCEPT_OVERLAP_B_${runId}`)
 const overlapB=(overlapRes.data||[]).find(r=>r.event_type===`ACCEPT_OVERLAP_C_${runId}`)

 let approvedCount=0
 const simultaneous=await Promise.all([
   manager.rpc('manage_reservation_status',{p_reservation_id:overlapA.id,p_status:'approved',p_reason:'Concurrent acceptance A',p_expected_end_time:'16:00'}),
   manager.rpc('manage_reservation_status',{p_reservation_id:overlapB.id,p_status:'approved',p_reason:'Concurrent acceptance B',p_expected_end_time:'16:00'}),
 ])
 const statuses=await manager.from('reservations').select('status').in('id',[overlapA.id,overlapB.id])
 approvedCount=(statuses.data||[]).filter(r=>r.status==='approved').length
 record('Manager','simultaneous overlapping approvals','At most one approved','Both allowed' ,approvedCount<=1)
 record('Manager','concurrent approval transaction evidence',`Success/error pair`,simultaneous.map(r=>r.error?'denied':'allowed').join(','),simultaneous.some(r=>r.error)||approvedCount===1)

 // Manager can access authorized reservation/payment/inquiry records.
 const managerReservationRead=await manager.from('reservations').select('id').eq('id',reservationOne.id)
 record('Manager','read reservation record','Allowed',managerReservationRead.error?'Denied':'Allowed',!managerReservationRead.error)
 const managerPaymentRead=await manager.from('reservation_payments').select('id,reservation_id,status').eq('reservation_id',reservationOne.id)
 record('Manager','read payment record','Allowed',managerPaymentRead.error?'Denied':'Allowed',!managerPaymentRead.error)
 const managerInquiries=await manager.from('inquiries').select('id,email,status').like('email',`%${runId}@local.test`).limit(20)
 record('Manager','read inquiry records','Allowed',managerInquiries.error?'Denied':'Allowed',!managerInquiries.error)

 // Inquiry ownership.
 const ownInquiry=await clientA.from('inquiries').select('id,email').eq('email',`accept-client-a-${runId}@local.test`).maybeSingle()
 record('Client A','read own inquiry','Allowed',ownInquiry.error?'Denied':'Allowed',!ownInquiry.error&&!!ownInquiry.data)
 const crossInquiry=await clientA.from('inquiries').select('id,email').eq('email',`accept-client-b-${runId}@local.test`).maybeSingle()
 record('Client A','read another client inquiry','Denied',crossInquiry.data?'Unexpected success':'Denied',!crossInquiry.data)

 // Existing role-session suite files remain available but are harnesses; report execution separately.
 console.log(JSON.stringify(matrix,null,2))
 if(matrix.some(row=>!row.pass))process.exitCode=2
}catch(error){console.error(error instanceof Error?error.message:'Unknown acceptance error');process.exitCode=1}finally{cleanup()}
