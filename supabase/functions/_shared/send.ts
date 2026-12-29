// Takes in celebrities that visitors measured, with or without an account. Nothing here becomes public:
// it waits in a private table until the owner of the site approves it.
import type { Settings } from './pay.ts'

const FILES = ['front', 'side', 'report', 'cover'] as const
const LARGEST = 700 * 1024
/** For each sender in a day, and for the whole waiting list, so nobody can fill the storage. */
const [EACH_DAY, WAITING] = [5, 150]
const LIMITS: Record<string, [number, number]> = { spots: [0, 1], stage: [0, 6], asymmetry: [0, 100], height_cm: [120, 230], weight_kg: [30, 250], body_fat: [2, 65] }

const text = (value: unknown, longest: number) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, longest) : '')

/** Only what is expected, in the expected shape. Everything else is dropped. */
export function clean(raw: unknown): Record<string, unknown> | string {
  if (!raw || typeof raw !== 'object') return 'This report could not be read.'
  const data = raw as Record<string, unknown>
  const name = text(data.name, 80)
  if (name.length < 2) return 'Fill in the name.'
  if (data.reference !== 'male' && data.reference !== 'female') return 'This report could not be read.'
  const values = data.readings && typeof data.readings === 'object' ? Object.entries(data.readings as object).filter(([id, value]) => /^[a-zA-Z]{2,24}$/.test(id) && typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 10_000) : []
  if (values.length < 40 || values.length > 120) return 'Finish the report first, with both photos and all points.'
  const row: Record<string, unknown> = { name, known_for: text(data.known_for, 160), reference: data.reference, readings: Object.fromEntries(values) }
  for (const [id, [low, high]] of Object.entries(LIMITS)) {
    const value = data[id]
    row[id] = typeof value === 'number' && value >= low && value <= high ? value : null
  }
  const source = text(data.cover_source, 400)
  // The library is Wikimedia Commons, so no other address can come from an honest page.
  if (/^https:\/\/commons\.wikimedia\.org\/\S+$/.test(source)) { row.cover_source = source; row.cover_credit = text(data.cover_credit, 200) }
  return row
}

const isPicture = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff

export async function sendCelebrity(request: Request, settings: Settings): Promise<Response> {
  const headers = { 'Access-Control-Allow-Origin': new URL(settings.siteUrl).origin, 'Access-Control-Allow-Headers': 'apikey, authorization, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return answer(405, { error: 'Use POST.' })
  if (Number(request.headers.get('content-length') ?? 0) > LARGEST * 4 + 40_000) return answer(413, { error: 'The photos are too large.' })

  let form: FormData
  let raw: unknown
  try {
    form = await request.formData()
    raw = JSON.parse(String(form.get('data')))
  } catch { return answer(400, { error: 'This report could not be read.' }) }
  // A field that people never see. Only programs fill it in.
  if (form.get('website')) return answer(200, { sent: true })
  const row = clean(raw)
  if (typeof row === 'string') return answer(400, { error: row })

  const files: [string, Uint8Array][] = []
  for (const name of FILES) {
    const file = form.get(name)
    if (!(file instanceof Blob)) { if (name === 'cover') continue; return answer(400, { error: 'Both photos are needed, so the points can be checked.' }) }
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (bytes.length > LARGEST) return answer(413, { error: 'The photos are too large.' })
    if (name === 'report') { try { JSON.parse(new TextDecoder().decode(bytes)) } catch { return answer(400, { error: 'This report could not be read.' }) } } else if (!isPicture(bytes)) return answer(400, { error: 'The photos could not be read.' })
    files.push([name, bytes])
  }
  row.has_cover = Boolean(row.cover_credit) && files.some(([name]) => name === 'cover')

  // New secret keys go in the apikey header only. The old ones are tokens and are needed in both.
  const { secretKey, supabaseUrl } = settings
  const admin: Record<string, string> = secretKey.startsWith('sb_') ? { apikey: secretKey } : { apikey: secretKey, Authorization: `Bearer ${secretKey}` }
  const database = (path: string, init: RequestInit = {}) => fetch(`${supabaseUrl}/rest/v1/submissions${path}`, { ...init, headers: { ...admin, 'Content-Type': 'application/json', ...init.headers } })
  const mark = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${secretKey}|${request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'}`))
  row.sender = [...new Uint8Array(mark)].slice(0, 12).map((byte) => byte.toString(16).padStart(2, '0')).join('')
  const count = async (query: string) => {
    const response = await database(`?select=id&limit=1${query}`, { headers: { Prefer: 'count=exact' } })
    if (!response.ok) throw new Error('count')
    return Number(response.headers.get('content-range')?.split('/')[1] ?? NaN)
  }
  try {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString()
    const [mine, all] = await Promise.all([count(`&sender=eq.${row.sender}&created_at=gte.${since}`), count('')])
    if (!(mine < EACH_DAY)) return answer(429, { error: 'You sent the most for one day. Thank you! Try again tomorrow.' })
    if (!(all < WAITING)) return answer(429, { error: 'The waiting list is full right now. Try again in a few days.' })
  } catch { return answer(502, { error: 'This could not be sent. Try again in a minute.' }) }

  const saved = await database('', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) })
  if (!saved.ok) { console.error('Submission refused', saved.status, await saved.text()); return answer(502, { error: 'This could not be sent. Try again in a minute.' }) }
  const [{ id }] = (await saved.json()) as { id: string }[]
  const path = (name: string) => `submissions/${id}/${name === 'report' ? 'report.json' : `${name}.jpg`}`
  const stored = await Promise.all(files.map(([name, bytes]) => fetch(`${supabaseUrl}/storage/v1/object/${path(name)}`, { method: 'POST', headers: { ...admin, 'Content-Type': name === 'report' ? 'application/json' : 'image/jpeg' }, body: bytes as BodyInit })))
  if (stored.some((response) => !response.ok)) {
    // Half a report is no use, so nothing is left behind.
    await fetch(`${supabaseUrl}/storage/v1/object/submissions`, { method: 'DELETE', headers: { ...admin, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: files.map(([name]) => path(name).slice('submissions/'.length)) }) })
    await database(`?id=eq.${id}`, { method: 'DELETE' })
    return answer(502, { error: 'The photos could not be sent. Try again in a minute.' })
  }
  return answer(200, { sent: true })
}
