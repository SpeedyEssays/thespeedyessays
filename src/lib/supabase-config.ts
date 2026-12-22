export const useSupabase = import.meta.env.MODE === 'cloudflare'
export const writersWaveDeployment = import.meta.env.VITE_WRITERSWAVE_DEPLOYMENT === 'true'

export function supabaseConfig() {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) throw new Error(writersWaveDeployment
    ? 'Writer accounts are not configured.'
    : 'Customer accounts are not configured.')
  return { url, key }
}
