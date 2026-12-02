import fs from 'node:fs'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const envText = fs.readFileSync('.env.local', 'utf8')
const readEnv = (name) => {
  const match = envText.match(new RegExp(`^${name}=(.*)$`, 'm'))
  return match ? match[1].replace(/^['"]|['"]$/g, '') : null
}
const url = readEnv('NEXT_PUBLIC_SUPABASE_URL')
const key = readEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
const runId = crypto.randomUUID().slice(0, 8)
const email = `phase5-anon-${runId}@local.test`
const password = `Phase5-${crypto.randomUUID()}!`

const runPsql = (sql) => {
  const result = spawnSync('docker', ['exec', '-i', 'supabase_db_web', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8', timeout: 120000 })
  if (result.status !== 0) throw new Error(result.stderr || result.stdout)
}

let userId
try {
  const setup = makeSession()
  const signUp = await setup.auth.signUp({ email, password, options: { data: { full_name: 'Phase5 Anonymous Fixture' } } })
  if (signUp.error || !signUp.data.user) throw new Error('Could not create temporary fixture user')
  userId = signUp.data.user.id

  runPsql(`begin; update public.profiles set role='client' where id='${userId}'; insert into public.reservations(user_id,package_id,event_type,event_date,event_time,guest_count,selected_items,equipment,total,status,payment_status) select '${userId}',id,'PHASE5_ANON_${runId}',current_date+30,'18:00',10,'[]'::jsonb,'[]'::jsonb,1000,'pending','unpaid' from public.packages where active=true order by id limit 1; commit;`)

  const reservation = await runPsqlResult(`select id from public.reservations where event_type='PHASE5_ANON_${runId}'`)
  const reservationId = Number(reservation.trim().split('\n')[0])

  const anonymous = makeSession()
  await anonymous.auth.signOut() // Explicitly sign out before reading private reservations
  const session = await anonymous.auth.getSession()
  const claims = await anonymous.auth.getClaims()
  const isAnonymousSession = !session.data.session && !claims.data?.claims

  const { data, error } = await anonymous.from('reservations').select('id').eq('id', reservationId)
  const passed = !error && Array.isArray(data) && data.length === 0
  console.log(JSON.stringify({ role: 'Anonymous', operation: 'read isolated private reservation', expected: 'Denied', actual: passed ? 'Denied' : 'Unexpected success', pass: passed, anonymousSession: isAnonymousSession }))
  if (!passed) process.exitCode = 2
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Unknown verification error')
  process.exitCode = 1
} finally {
  if (userId) {
    runPsql(`begin; delete from public.reservations where event_type like 'PHASE5_ANON_${runId}'; delete from auth.users where id='${userId}'; commit;`)
  }
}

function makeSession() {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
}

function runPsqlResult(sql) {
  const result = spawnSync('docker', ['exec', 'supabase_db_web', 'psql', '-U', 'postgres', '-d', 'postgres', '-Atc', sql], { encoding: 'utf8', timeout: 120000 })
  if (result.status !== 0) throw new Error(result.stderr || result.stdout)
  return result.stdout
}
