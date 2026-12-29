import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import type { Settings } from '../supabase/functions/_shared/pay.ts'
import { clean, sendCelebrity } from '../supabase/functions/_shared/send.ts'

const settings: Settings = { supabaseUrl: 'https://db.test', secretKey: 'sb_secret', publishableKey: 'x', polarToken: '', polarProduct: '', polarSecret: '', polarUrl: '', siteUrl: 'https://site.test/facescore/' }
const readings = Object.fromEntries(Array.from({ length: 60 }, (_, index) => [`value${String.fromCharCode(97 + (index % 26))}${String.fromCharCode(97 + Math.floor(index / 26))}`, index]))
const good = { name: 'Jane Star', known_for: 'Actor', reference: 'female', readings, spots: 0.01 }
const real = globalThis.fetch
afterEach(() => { globalThis.fetch = real })

function serve(waiting: number, mine: number, storage = 200) {
  const calls: { url: string; method: string; body?: BodyInit | null }[] = []
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, method: init.method ?? 'GET', body: init.body })
    if (url.includes('/storage/')) return new Response('{}', { status: storage })
    if (init.method === 'POST') return new Response(JSON.stringify([{ id: 'new-id' }]), { status: 201 })
    return new Response('[]', { status: 200, headers: { 'content-range': `0-0/${url.includes('sender=') ? mine : waiting}` } })
  }) as typeof fetch
  return calls
}
const picture = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1, 2])], { type: 'image/jpeg' })
function request(data: unknown = good, change: (form: FormData) => void = () => {}) {
  const form = new FormData()
  form.set('data', JSON.stringify(data))
  form.set('front', picture)
  form.set('side', picture)
  form.set('report', new Blob(['{"front":{}}']))
  change(form)
  return new Request('https://fn.test', { method: 'POST', body: form, headers: { 'x-forwarded-for': '1.2.3.4' } })
}

test('a complete report is saved with its photos, and nothing goes into the public table', async () => {
  const calls = serve(3, 0)
  assert.equal((await sendCelebrity(request(), settings)).status, 200)
  assert.equal(calls.filter(({ url, method }) => method === 'POST' && url.includes('/storage/v1/object/submissions/new-id/')).length, 3)
  assert.ok(calls.every(({ url }) => !url.includes('celebrities')))
  const row = JSON.parse(String(calls.find(({ url, method }) => method === 'POST' && url.includes('/rest/'))!.body))
  assert.ok(row.sender.length === 24 && !JSON.stringify(row).includes('1.2.3.4'), 'the address itself is not kept')
})

test('only expected values get through', () => {
  const row = clean({ ...good, name: ' <b>Jane</b>\n Star ', id: 'x', measured_shown: true, sender: 'me', height_cm: 900, cover_source: 'javascript:alert(1)', cover_credit: 'x', readings: { ...readings, 'bad key': 1, text: 'a', huge: 1e99 } }) as Record<string, unknown>
  assert.equal(row.name, 'b Jane /b Star')
  assert.deepEqual(Object.keys(row).filter((id) => ['id', 'measured_shown', 'sender', 'cover_source', 'cover_credit'].includes(id)), [])
  assert.equal(row.height_cm, null)
  assert.equal(Object.keys(row.readings as object).length, 60)
  assert.equal(typeof clean({ ...good, readings: { a: 1 } }), 'string')
  assert.equal(typeof clean({ ...good, name: '' }), 'string')
})

test('floods, programs and wrong files are stopped', async () => {
  serve(3, 5)
  assert.equal((await sendCelebrity(request(), settings)).status, 429)
  serve(150, 0)
  assert.equal((await sendCelebrity(request(), settings)).status, 429)
  let calls = serve(0, 0)
  assert.equal((await sendCelebrity(request(good, (form) => form.set('website', 'spam')), settings)).status, 200)
  assert.equal(calls.length, 0)
  assert.equal((await sendCelebrity(request(good, (form) => form.set('front', new Blob(['<script>']))), settings)).status, 400)
  assert.equal((await sendCelebrity(request(good, (form) => form.delete('side')), settings)).status, 400)
  assert.equal((await sendCelebrity(request(good, (form) => form.set('side', new Blob([new Uint8Array(800 * 1024)]))), settings)).status, 413)
  calls = serve(0, 0, 500)
  assert.equal((await sendCelebrity(request(), settings)).status, 502)
  assert.ok(calls.some(({ url, method }) => method === 'DELETE' && url.includes('/rest/v1/submissions')), 'nothing is left behind')
})
