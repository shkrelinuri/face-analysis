import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { afterEach, test } from 'node:test'
import { checkout, deleteAccount, isSigned, webhook, type Settings } from '../supabase/functions/_shared/pay.ts'

const KEY = Buffer.from('a-test-secret-that-is-long-enough')
const settings: Settings = {
  supabaseUrl: 'https://db.test', secretKey: 'sb_secret', publishableKey: 'sb_publishable', polarToken: 'token', polarProduct: 'product-1',
  polarSecret: `whsec_${KEY.toString('base64')}`, polarUrl: 'https://polar.test', siteUrl: 'https://site.test/facescore/',
}
const USER = '00000000-0000-4000-8000-00000000000a'
type Call = { url: string; method: string; headers: Record<string, string>; body: any }
const real = globalThis.fetch
afterEach(() => { globalThis.fetch = real })

/** Answers requests by the start of their address and remembers what was asked. */
function serve(answers: Record<string, [number, unknown]>) {
  const calls: Call[] = []
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, method: init.method ?? 'GET', headers: init.headers as Record<string, string>, body: init.body && JSON.parse(String(init.body)) })
    const found = Object.keys(answers).find((start) => url.startsWith(start))
    assert.ok(found, `unexpected request to ${url}`)
    const [status, body] = answers[found]
    return new Response(status === 204 ? null : JSON.stringify(body), { status })
  }) as typeof fetch
  return calls
}
const post = (headers: Record<string, string> = {}, body = '') => new Request('https://fn.test', { method: 'POST', headers, body })
const signedIn = { authorization: 'Bearer session' }

test('checkout needs a real session', async () => {
  serve({ 'https://db.test/auth': [401, {}] })
  assert.equal((await checkout(post(), settings)).status, 401)
  assert.equal((await checkout(post(signedIn), settings)).status, 401)
})

test('checkout uses the id from the session, and the fixed product', async () => {
  const calls = serve({ 'https://db.test/auth': [200, { id: USER, email: 'a@b.c' }], 'https://db.test/rest': [200, []], 'https://polar.test': [201, { url: 'https://polar.test/pay' }] })
  const response = await checkout(post(signedIn, JSON.stringify({ user_id: 'someone-else', product: 'cheaper' })), settings)
  assert.deepEqual(await response.json(), { url: 'https://polar.test/pay' })
  assert.deepEqual(calls.at(-1)!.body, { products: ['product-1'], external_customer_id: USER, customer_email: 'a@b.c', success_url: 'https://site.test/facescore/?paid=1' })
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://site.test')
})

test('nobody pays twice', async () => {
  const calls = serve({ 'https://db.test/auth': [200, { id: USER }], 'https://db.test/rest': [200, [{ order_id: 'o1' }]] })
  assert.equal((await checkout(post(signedIn), settings)).status, 409)
  assert.ok(calls.every((call) => !call.url.startsWith('https://polar.test')))
})

test('nothing opens before payments are set up', async () => {
  serve({})
  const closed = { ...settings, polarToken: '', polarProduct: '', polarSecret: '' }
  assert.equal((await checkout(post(signedIn), closed)).status, 503)
  assert.equal((await webhook(event('order.paid', {}), closed)).status, 503)
})

function event(type: string, data: object, { key = KEY, age = 0 } = {}) {
  const body = JSON.stringify({ type, data: { id: 'o1', status: 'paid', product_id: 'product-1', total_amount: 799, currency: 'usd', customer: { external_id: USER }, ...data } })
  const time = String(Math.floor(Date.now() / 1000) - age)
  const signature = createHmac('sha256', key).update(`m1.${time}.${body}`).digest('base64')
  return post({ 'webhook-id': 'm1', 'webhook-timestamp': time, 'webhook-signature': `v1,wrong v1,${signature}` }, body)
}

test('only signed and recent messages count', async () => {
  const check = async (request: Request) => isSigned(request, await request.clone().text(), settings.polarSecret)
  assert.equal(await check(event('order.paid', {})), true)
  assert.equal(await check(event('order.paid', {}, { key: Buffer.from('another secret') })), false)
  assert.equal(await check(event('order.paid', {}, { age: 900 })), false)
  assert.equal(await check(post({}, '{}')), false)
  serve({})
  assert.equal((await webhook(event('order.paid', {}, { key: Buffer.from('another secret') }), settings)).status, 401)
})

test('a payment gives access and a full refund ends it', async () => {
  const calls = serve({ 'https://db.test/rest': [201, null] })
  assert.equal((await webhook(event('order.paid', {}), settings)).status, 200)
  assert.equal(calls[0].body.status, 'paid')
  assert.equal(calls[0].body.user_id, USER)
  assert.match(calls[0].headers.Prefer, /ignore-duplicates/)
  await webhook(event('order.refunded', { status: 'refunded' }), settings)
  assert.equal(calls[1].body.status, 'refunded')
  assert.match(calls[1].headers.Prefer, /merge-duplicates/)
})

test('partial refunds, other products and unknown customers change nothing', async () => {
  const calls = serve({})
  for (const request of [event('order.refunded', { status: 'partially_refunded' }), event('order.paid', { product_id: 'other' }), event('order.paid', { customer: { external_id: null } }), event('order.created', {})]) {
    assert.deepEqual(await (await webhook(request, settings)).json(), { ignored: true })
  }
  assert.equal(calls.length, 0)
})

test('a purchase that was not saved asks Polar to try again', async () => {
  serve({ 'https://db.test/rest': [503, {}] })
  assert.equal((await webhook(event('order.paid', {}), settings)).status, 500)
  serve({ 'https://db.test/rest': [409, { code: '23503' }] })
  assert.equal((await webhook(event('order.paid', {}), settings)).status, 200)
})

test('people can only delete their own account, photos first', async () => {
  const all = {
    'https://db.test/auth/v1/user': [200, { id: USER }], 'https://db.test/auth/v1/admin': [200, {}],
    'https://db.test/storage/v1/object/list/reports': [200, [{ name: 'scan-1' }, { name: 'avatar' }]], 'https://db.test/storage/v1/object/reports': [200, []],
  } satisfies Parameters<typeof serve>[0]
  const calls = serve(all)
  assert.equal((await deleteAccount(post(signedIn, JSON.stringify({ id: 'someone-else' })), settings)).status, 200)
  assert.deepEqual(calls.map(({ url }) => url.replace('https://db.test', '')), ['/auth/v1/user', '/storage/v1/object/list/reports', '/storage/v1/object/list/reports', '/storage/v1/object/reports', `/auth/v1/admin/users/${USER}`])
  assert.deepEqual(calls.slice(1, 3).map(({ body }) => (body as { prefix: string }).prefix), [`${USER}/`, `${USER}/avatar/`])
  // The test server gives the same list for both folders.
  assert.deepEqual((calls[3].body as { prefixes: string[] }).prefixes, [...['front.jpg', 'side.jpg', 'report.json'].map((file) => `scan-1/${file}`), 'avatar/scan-1', 'avatar/avatar'].map((file) => `${USER}/${file}`))
})

test('the account stays when its photos could not be deleted', async () => {
  const calls = serve({ 'https://db.test/auth/v1/user': [200, { id: USER }], 'https://db.test/storage/v1/object/list/reports': [500, {}] })
  assert.equal((await deleteAccount(post(signedIn, '{}'), settings)).status, 502)
  assert.equal(calls.length, 3)
})
