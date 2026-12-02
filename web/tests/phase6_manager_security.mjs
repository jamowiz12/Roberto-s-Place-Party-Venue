import fs from 'node:fs'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const envText = fs.readFileSync('.env.local','utf8')
const readEnv=(name)=>{const m=envText.match(new RegExp(`^${name}=(.*)$`,'m'));return m?m[1].replace(/^['"]|['"]$/g,''):null}
const url=readEnv('NEXT_PUBLIC_SUPABASE_URL'), key=readEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
const runId=crypto.randomUUID().slice(0,8), password=`Phase6-${crypto.randomUUID()}!`
const roleEmails={administrator:`phase6-admin-${runId}@local.test`,manager:`phase6-manager-${runId}@local.test`,inventory:`phase6-inventory-${runId}@local.test`,clientA:`phase6-client-a-${runId}@local.test`,clientB:`phase6-client-b-${runId}@local.test`}
const make=()=>createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
const matrix=[]
const record=(role,operation,expected,actual,pass)=>matrix.push({role,operation,expected,actual,pass})
let users={}, proofPathA, reservationA, reservationB, inquiryA, paymentA

const runPsql=(sql)=>{const r=spawnSync('docker',['exec','-i','supabase_db_web','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:120000});if(r.status!==0)throw new Error(r.stderr||r.stdout)}

const cleanup=()=>{const ids=Object.values(users).filter(Boolean).map(u=>`'${u.id}'`).join(',');runPsql(`begin;
 alter table public.inquiry_status_history disable trigger inquiry_status_history_append_only;
 alter table public.reservation_status_history disable trigger reservation_status_history_append_only;
 alter table public.reservation_payment_audit disable trigger reservation_payment_audit_append_only;
 delete from public.inquiry_status_history where inquiry_id in (select id from public.inquiries where email like '%${runId}%');
 delete from public.inquiries where email like '%${runId}%';
 delete from public.reservation_status_history where reservation_id in (select id from public.reservations where event_type like 'PHASE6_%_${runId}');
 delete from public.reservation_payment_audit where reservation_id in (select id from public.reservations where event_type like 'PHASE6_%_${runId}');
 delete from public.reservation_payments where reservation_id in (select id from public.reservations where event_type like 'PHASE6_%_${runId}');
 delete from public.reservations where event_type like 'PHASE6_%_${runId}';
 alter table public.inquiry_status_history enable trigger inquiry_status_history_append_only;
 alter table public.reservation_status_history enable trigger reservation_status_history_append_only;
 alter table public.reservation_payment_audit enable trigger reservation_payment_audit_append_only;
 ${ids?`delete from auth.users where id in (${ids});`:''}
 delete from auth.users where email like 'phase6-%@local.test'; commit;`) }

try{
 for(const [key,email] of Object.entries(roleEmails)){const c=make();const s=await c.auth.signUp({email,password,options:{data:{full_name:`Phase6 ${key}`}}});if(s.error||!s.data.user)throw new Error(`User setup failed: ${key}`);users[key]={id:s.data.user.id,client:c}}
 const ids=Object.fromEntries(Object.entries(users).map(([k,v])=>[k,v.id]))
 runPsql(`begin;
 update public.profiles set role='administrator' where id='${ids.administrator}';
 update public.profiles set role='manager' where id='${ids.manager}';
 update public.profiles set role='inventory' where id='${ids.inventory}';
 update public.profiles set role='client' where id='${ids.clientA}';
 update public.profiles set role='client' where id='${ids.clientB}';
 insert into public.reservations(user_id,package_id,event_type,event_date,event_time,expected_end_time,guest_count,selected_items,equipment,total,status,payment_status)
 select '${ids.clientA}',id,'PHASE6_RES_A_${runId}',current_date+40,'10:00','12:00',10,'[]'::jsonb,'[]'::jsonb,1000,'pending','unpaid' from public.packages where active=true order by id limit 1;
 insert into public.reservations(user_id,package_id,event_type,event_date,event_time,expected_end_time,guest_count,selected_items,equipment,total,status,payment_status)
 select '${ids.clientB}',id,'PHASE6_RES_B_${runId}',current_date+40,'11:00','12:00',10,'[]'::jsonb,'[]'::jsonb,1000,'pending','unpaid' from public.packages where active=true order by id limit 1;
 insert into public.reservation_payments(reservation_id,customer_id,amount,payment_method,payment_type,status,request_key)
 select r.id,'${ids.clientA}',500,'cash','down_payment','pending_verification','${crypto.randomUUID()}' from public.reservations r where r.event_type='PHASE6_RES_A_${runId}';
 insert into public.inquiries(full_name,email,contact_number,event_type,message,status)
 values('Phase6 Client A','phase6-client-a-${runId}@local.test','09170000000','Birthday','Phase6 isolated inquiry','New');
 commit;`)

 for(const [key,email] of Object.entries(roleEmails)){const s=await users[key].client.auth.signInWithPassword({email,password});if(s.error)throw new Error(`Sign-in failed: ${key}`)}
 const admin=users.administrator.client,manager=users.manager.client,inventory=users.inventory.client,clientA=users.clientA.client,clientB=users.clientB.client

 const mRes=await manager.from('reservations').select('id,event_type,status').like('event_type',`PHASE6_%_${runId}`)
 reservationA=(mRes.data||[]).find(r=>r.event_type===`PHASE6_RES_A_${runId}`)
 reservationB=(mRes.data||[]).find(r=>r.event_type===`PHASE6_RES_B_${runId}`)
 if(!reservationA||!reservationB)throw new Error('Reservation fixtures missing')

 const mPay=await manager.from('reservation_payments').select('id,reservation_id,status').eq('reservation_id',reservationA.id)
 paymentA=(mPay.data||[])[0]

 const inquiry=await manager.from('inquiries').select('id,email,status').eq('email',`phase6-client-a-${runId}@local.test`).maybeSingle()
 inquiryA=inquiry.data

 // Reservation viewing and denial boundaries.
 const adminRead=await admin.from('reservations').select('id').eq('id',reservationA.id)
 record('Administrator','view reservation summary','Allowed',adminRead.error?'Denied':'Allowed',!adminRead.error)
 const clientACross=await clientA.from('reservations').select('id').eq('id',reservationB.id)
 record('Client A','read another client reservation','Denied',clientACross.data?.length?'Unexpected success':'Denied',clientACross.data?.length===0)

 const adminApprove=await admin.rpc('manage_reservation_status',{p_reservation_id:reservationA.id,p_status:'approved',p_reason:'Denied test',p_expected_end_time:'12:00'})
 record('Administrator','approve reservation','Denied',adminApprove.error?'Denied':'Unexpected success',!!adminApprove.error)
 const inventoryApprove=await inventory.rpc('manage_reservation_status',{p_reservation_id:reservationA.id,p_status:'approved',p_reason:'Denied test',p_expected_end_time:'12:00'})
 record('Inventory','approve reservation','Denied',inventoryApprove.error?'Denied':'Unexpected success',!!inventoryApprove.error)
 const clientApprove=await clientA.rpc('manage_reservation_status',{p_reservation_id:reservationA.id,p_status:'approved',p_reason:'Denied test',p_expected_end_time:'12:00'})
 record('Client','approve reservation','Denied',clientApprove.error?'Denied':'Unexpected success',!!clientApprove.error)

 // Manager rejection and approval.
 const managerReject=await manager.rpc('manage_reservation_status',{p_reservation_id:reservationA.id,p_status:'rejected',p_reason:'Phase6 security rejection test',p_expected_end_time:null})
 record('Manager','reject reservation with reason','Allowed',managerReject.error?'Denied':'Allowed',!managerReject.error)

 // Recreate one pending isolated reservation for overlap/concurrency test.
 runPsql(`begin; insert into public.reservations(user_id,package_id,event_type,event_date,event_time,expected_end_time,guest_count,selected_items,equipment,total,status,payment_status) select '${ids.clientA}',id,'PHASE6_RES_C_${runId}',current_date+41,'09:00','11:00',10,'[]'::jsonb,'[]'::jsonb,1000,'approved','unpaid' from public.packages where active=true order by id limit 1; insert into public.reservations(user_id,package_id,event_type,event_date,event_time,expected_end_time,guest_count,selected_items,equipment,total,status,payment_status) select '${ids.clientB}',id,'PHASE6_RES_D_${runId}',current_date+41,'10:00','12:00',10,'[]'::jsonb,'[]'::jsonb,1000,'pending','unpaid' from public.packages where active=true order by id limit 1; commit;`)
 const c=await manager.from('reservations').select('id,event_type,status').like('event_type',`PHASE6_RES_%_${runId}`).limit(20)
 const overlapD=(c.data||[]).find(r=>r.event_type===`PHASE6_RES_D_${runId}`)
 if(overlapD){const overlap=await manager.rpc('manage_reservation_status',{p_reservation_id:overlapD.id,p_status:'approved',p_reason:'Overlap test',p_expected_end_time:'12:00'});record('Manager','approve overlapping reservation','Denied',overlap.error?'Denied':'Unexpected success',!!overlap.error)}

 // Payment Manager-only boundaries.
 const adminVerify=await admin.rpc('verify_reservation_payment',{p_payment_id:paymentA?.id,p_decision:'verified',p_reason:'Denied test'})
 record('Administrator','verify payment','Denied',adminVerify.error?'Denied':'Unexpected success',!!adminVerify.error)
 const inventoryVerify=await inventory.rpc('verify_reservation_payment',{p_payment_id:paymentA?.id,p_decision:'verified',p_reason:'Denied test'})
 record('Inventory','verify payment','Denied',inventoryVerify.error?'Denied':'Unexpected success',!!inventoryVerify.error)
 const clientVerify=await clientA.rpc('verify_reservation_payment',{p_payment_id:paymentA?.id,p_decision:'verified',p_reason:'Denied test'})
 record('Client','verify payment','Denied',clientVerify.error?'Denied':'Unexpected success',!!clientVerify.error)
 const managerPaymentReject=await manager.rpc('verify_reservation_payment',{p_payment_id:paymentA?.id,p_decision:'rejected',p_reason:'Phase6 payment rejection test'})
 record('Manager','reject payment with reason','Allowed',managerPaymentReject.error?'Denied':'Allowed',!managerPaymentReject.error)

 const adminRecord=await admin.rpc('record_admin_reservation_payment',{p_reservation_id:reservationB.id,p_amount:null,p_payment_type:'down_payment',p_payment_method:'cash',p_reference_number:'P6-DENIED',p_reason:'Denied test',p_request_key:crypto.randomUUID()})
 record('Administrator','record in-person payment','Denied',adminRecord.error?'Denied':'Unexpected success',!!adminRecord.error)

 // Inquiry ownership and updates.
 const clientBCross=await clientB.from('inquiries').select('id').eq('id',inquiryA?.id)
 record('Client B','read another client inquiry','Denied',clientBCross.data?.length?'Unexpected success':'Denied',clientBCross.data?.length===0)
 const clientUpdate=await clientA.rpc('manager_update_inquiry',{p_inquiry_id:inquiryA?.id,p_status:'Closed',p_internal_notes:'Denied',p_reason:'Denied test'})
 record('Client','update inquiry','Denied',clientUpdate.error?'Denied':'Unexpected success',!!clientUpdate.error)
 const inventoryUpdate=await inventory.rpc('manager_update_inquiry',{p_inquiry_id:inquiryA?.id,p_status:'Closed',p_internal_notes:'Denied',p_reason:'Denied test'})
 record('Inventory','update inquiry','Denied',inventoryUpdate.error?'Denied':'Unexpected success',!!inventoryUpdate.error)
 const adminUpdate=await admin.rpc('manager_update_inquiry',{p_inquiry_id:inquiryA?.id,p_status:'Closed',p_internal_notes:'Denied',p_reason:'Denied test'})
 record('Administrator','update inquiry','Denied',adminUpdate.error?'Denied':'Unexpected success',!!adminUpdate.error)
 const managerUpdate=await manager.rpc('manager_update_inquiry',{p_inquiry_id:inquiryA?.id,p_status:'In Progress',p_internal_notes:'Phase6 Manager note',p_reason:'Security verification'})
 record('Manager','update inquiry status','Allowed',managerUpdate.error?'Denied':'Allowed',!managerUpdate.error)

 // Anonymous inquiry validation.
 const anonymous=make()
 const anonValid=await anonymous.rpc('submit_inquiry',{p_full_name:'Anonymous Visitor',p_email:`anon-${runId}@local.test`,p_contact_number:null,p_event_type:'Birthday',p_message:'Phase6 valid anonymous inquiry'})
 record('Anonymous','submit valid inquiry','Allowed',anonValid.error?'Denied':'Allowed',!anonValid.error)
 const anonInvalid=await anonymous.rpc('submit_inquiry',{p_full_name:'A',p_email:'invalid',p_contact_number:null,p_event_type:null,p_message:'short'})
 record('Anonymous','submit invalid inquiry','Denied',anonInvalid.error?'Denied':'Unexpected success',!!anonInvalid.error)

 // Proof and acknowledgment Storage privacy.
 proofPathA=`${ids.clientA}/payments/phase6-proof-${runId}.pdf`
 const proofUpload=await clientA.storage.from('payment-receipts').upload(proofPathA,Buffer.from('%PDF-1.4\nPhase6 test'),{contentType:'application/pdf',upsert:false})
 record('Client A','upload own proof','Allowed',proofUpload.error?'Denied':'Allowed',!proofUpload.error)
 const crossProof=await clientB.storage.from('payment-receipts').createSignedUrl(proofPathA,300)
 record('Client B','read another proof','Denied',crossProof.error?'Denied':'Unexpected success',!!crossProof.error)
 const managerProof=await manager.storage.from('payment-receipts').createSignedUrl(proofPathA,300)
 record('Manager','read proof','Allowed',managerProof.error?'Denied':'Allowed',!managerProof.error)
 const adminProof=await admin.storage.from('payment-receipts').createSignedUrl(proofPathA,300)
 record('Administrator','read proof','Denied',adminProof.error?'Denied':'Unexpected success',!!adminProof.error)
 const inventoryProof=await inventory.storage.from('payment-receipts').createSignedUrl(proofPathA,300)
 record('Inventory','read proof','Denied',inventoryProof.error?'Denied':'Unexpected success',!!inventoryProof.error)

 const adminAck=await admin.storage.from('payment-receipts').createSignedUrl(`${ids.clientA}/acknowledgments/phase6-${runId}.txt`,300)
 record('Administrator','read acknowledgment','Denied',adminAck.error?'Denied':'Unexpected success',!!adminAck.error)

 console.log(JSON.stringify(matrix,null,2))
 if(matrix.some(row=>!row.pass))process.exitCode=2
}catch(error){console.error(error instanceof Error?error.message:'Unknown verification error');process.exitCode=1}finally{cleanup()}
