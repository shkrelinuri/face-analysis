// Everything the three functions do, written against plain fetch so it can be tested without a server.

export type Settings = {
  supabaseUrl: string
  secretKey: string
  publishableKey: string
  polarToken: string
  polarProduct: string
  polarSecret: string
  /** https://api.polar.sh, or https://sandbox-api.polar.sh for test payments. */
  polarUrl: string
  /** The page people come from and go back to. */
  siteUrl: string
}
type User = { id: string; email?: string }

const headers = (settings: Settings) => ({
  'Access-Control-Allow-Origin': new URL(settings.siteUrl).origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
})
const answer = (settings: Settings, status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...headers(settings), 'Content-Type': 'application/json' } })

/** Asks Supabase who the session belongs to. Never trusts an id sent by the page. */
async function whoIs(request: Request, settings: Settings): Promise<User | null> {
  const session = request.headers.get('authorization')
  if (!session?.startsWith('Bearer ')) return null
  const response = await fetch(`${settings.supabaseUrl}/auth/v1/user`, { headers: { Authorization: session, apikey: settings.publishableKey } })
  if (!response.ok) return null
  const user = (await response.json()) as User
  return user.id ? user : null
}

/** New secret keys go in the apikey header only. The old ones are tokens and are needed in both. */
const admin = ({ secretKey }: Settings): Record<string, string> => (secretKey.startsWith('sb_') ? { apikey: secretKey } : { apikey: secretKey, Authorization: `Bearer ${secretKey}` })

const database = (settings: Settings, path: string, init: RequestInit = {}) => fetch(`${settings.supabaseUrl}/rest/v1/${path}`, {
  ...init,
  headers: { ...admin(settings), 'Content-Type': 'application/json', ...init.headers },
})

/** Starts a payment for the signed-in person and returns the address of the payment page. */
export async function checkout(request: Request, settings: Settings): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: headers(settings) })
  if (request.method !== 'POST') return answer(settings, 405, { error: 'Use POST.' })
  if (!settings.polarToken || !settings.polarProduct) return answer(settings, 503, { error: 'Payments are not open yet.' })
  const user = await whoIs(request, settings)
  if (!user) return answer(settings, 401, { error: 'Sign in first.' })

  const paid = await database(settings, `purchases?select=order_id&status=eq.paid&user_id=eq.${encodeURIComponent(user.id)}&limit=1`)
  if (!paid.ok) return answer(settings, 502, { error: 'The account could not be checked. Try again in a minute.' })
  if (((await paid.json()) as unknown[]).length) return answer(settings, 409, { error: 'This account already has full access.' })

  const back = new URL(settings.siteUrl)
  back.searchParams.set('paid', '1')
  const response = await fetch(`${settings.polarUrl}/v1/checkouts/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${settings.polarToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ products: [settings.polarProduct], external_customer_id: user.id, customer_email: user.email, success_url: back.href }),
  })
  if (!response.ok) {
    console.error('Polar refused the checkout', response.status, await response.text())
    return answer(settings, 502, { error: 'The payment page could not be opened. You were not charged.' })
  }
  const { url } = (await response.json()) as { url: string }
  return answer(settings, 200, { url })
}

const bytes = (text: string) => new TextEncoder().encode(text)
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))

/** Standard Webhooks: HMAC-SHA256 over "id.time.body", with the part of the secret after "whsec_" as the key. */
export async function isSigned(request: Request, body: string, secret: string, now = Date.now()): Promise<boolean> {
  const [id, time, signatures] = ['webhook-id', 'webhook-timestamp', 'webhook-signature'].map((name) => request.headers.get(name))
  if (!id || !time || !signatures || Math.abs(now / 1000 - Number(time)) > 300 || !Number(time)) return false
  let raw: Uint8Array
  try { raw = fromBase64(secret.replace(/^whsec_/, '')) } catch { return false }
  const key = await crypto.subtle.importKey('raw', raw as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  for (const signature of signatures.split(' ')) {
    const [version, value] = signature.split(',')
    if (version !== 'v1' || !value) continue
    try { if (await crypto.subtle.verify('HMAC', key, fromBase64(value) as BufferSource, bytes(`${id}.${time}.${body}`))) return true } catch { /* not base64 */ }
  }
  return false
}

type Order = {
  id: string; status: string; paid?: boolean; product_id: string | null; total_amount?: number; currency?: string
  customer?: { external_id?: string | null }
}
const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Polar calls this after a payment or a refund. It is the only thing that can give or take away access. */
export async function webhook(request: Request, settings: Settings): Promise<Response> {
  if (request.method !== 'POST') return answer(settings, 405, { error: 'Use POST.' })
  if (!settings.polarSecret || !settings.polarProduct) return answer(settings, 503, { error: 'Payments are not open yet.' })
  const body = await request.text()
  if (!(await isSigned(request, body, settings.polarSecret))) return answer(settings, 401, { error: 'Wrong signature.' })

  const { type, data } = JSON.parse(body) as { type: string; data: Order }
  const ignored = () => answer(settings, 200, { ignored: true })
  if (type !== 'order.paid' && type !== 'order.refunded') return ignored()
  const user = data.customer?.external_id
  if (data.product_id !== settings.polarProduct || !user || !USER_ID.test(user)) return ignored()

  // A partial refund keeps access. Only a full one ends it.
  const refunded = data.status === 'refunded'
  if (type === 'order.refunded' && !refunded) return ignored()
  const saved = await database(settings, 'purchases?on_conflict=order_id', {
    method: 'POST',
    // A late or repeated "paid" must not undo a refund, so it only adds a new row.
    headers: { Prefer: `resolution=${refunded ? 'merge' : 'ignore'}-duplicates,return=minimal` },
    body: JSON.stringify({ order_id: data.id, user_id: user, status: refunded ? 'refunded' : 'paid', amount: data.total_amount ?? 0, currency: data.currency ?? 'usd', updated_at: new Date().toISOString() }),
  })
  if (saved.ok) return answer(settings, 200, { saved: true })
  const problem = (await saved.json().catch(() => ({}))) as { code?: string }
  // 23503: the account was deleted. Trying again will not help.
  if (problem.code === '23503') return ignored()
  console.error('The purchase was not saved', saved.status, problem)
  return answer(settings, 500, { error: 'Not saved.' })
}

type Listed = { name: string }
/** Deletes every saved photo of one person. Returns false when some could still be there. */
async function deletePhotos(settings: Settings, person: string): Promise<boolean> {
  const storage = (path: string, method: string, body: unknown) => fetch(`${settings.supabaseUrl}/storage/v1/object/${path}`, { method, headers: { ...admin(settings), 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const [list, own] = await Promise.all([`${person}/`, `${person}/avatar/`].map((prefix) => storage('list/reports', 'POST', { prefix, limit: 1000 })))
  if (!list.ok || !own.ok) return false
  const pictures = ((await own.json()) as Listed[]).map(({ name }) => `${person}/avatar/${name}`)
  const files = ((await list.json()) as Listed[]).filter(({ name }) => name !== 'avatar').flatMap(({ name }) => ['front.jpg', 'side.jpg', 'report.json'].map((file) => `${person}/${name}/${file}`)).concat(pictures)
  return !files.length || (await storage('reports', 'DELETE', { prefixes: files })).ok
}

/** Deletes the account with everything saved in it. */
export async function deleteAccount(request: Request, settings: Settings): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: headers(settings) })
  if (request.method !== 'POST') return answer(settings, 405, { error: 'Use POST.' })
  const user = await whoIs(request, settings)
  if (!user) return answer(settings, 401, { error: 'Sign in first.' })
  // Photos first. If that fails the account stays, so the person can try again.
  if (!(await deletePhotos(settings, user.id))) return answer(settings, 502, { error: 'Your photos could not be deleted, so the account is still there. Try again in a minute.' })
  const response = await fetch(`${settings.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(user.id)}`, { method: 'DELETE', headers: admin(settings) })
  return response.ok ? answer(settings, 200, { deleted: true }) : answer(settings, 502, { error: 'The account could not be deleted. Try again in a minute.' })
}
