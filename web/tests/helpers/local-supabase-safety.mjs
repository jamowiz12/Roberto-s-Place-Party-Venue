import { assertAcceptanceEnvironment } from '../../supabase-acceptance/safety.mjs'

export function assertLocalSupabaseSafety() {
  return assertAcceptanceEnvironment()
}