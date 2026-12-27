import type { Settings } from './pay.ts'

const need = (name: string) => {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`${name} is not set`)
  return value
}
/** Projects have named keys now. Older ones only have the single legacy key. */
const key = (named: string, legacy: string) => {
  const all = Deno.env.get(named)
  return (all && (JSON.parse(all) as Record<string, string>).default) || need(legacy)
}

export const settings = (): Settings => ({
  supabaseUrl: need('SUPABASE_URL'),
  secretKey: key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'),
  publishableKey: key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'),
  polarToken: need('POLAR_ACCESS_TOKEN'),
  polarProduct: need('POLAR_PRODUCT_ID'),
  polarSecret: need('POLAR_WEBHOOK_SECRET'),
  polarUrl: Deno.env.get('POLAR_API_URL') || 'https://api.polar.sh',
  siteUrl: need('SITE_URL'),
})
