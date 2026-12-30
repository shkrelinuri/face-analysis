import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { FrontResult } from '../analysis/detect'
import { isBackground, type Background } from '../face/averages'
import type { Body } from '../face/body'
import type { SideHair } from '../face/hair'
import type { Group, Measured, Points, Reference, View } from '../face/measure'
import { rateSaved, type Extras, type Rating } from '../face/pillars'
import type { Facing } from '../face/profile'
import { shrink, type Photo } from '../photo/photo'

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** Shown on the page, such as "$7.99". The real price is set at the payment company. */
export const PRICE = (import.meta.env.VITE_PRICE as string | undefined) ?? ''
export const accountsOn = Boolean(URL_ && KEY)
/** Without a price everything is open, and signed-in people save for free. */
export const paymentsOn = Boolean(accountsOn && PRICE)

export const FREE_GROUPS: Group[] = ['proportions', 'eyes']

let client: Promise<SupabaseClient> | undefined
const database = () => (client ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(URL_!, KEY!, { auth: { flowType: 'pkce' } })))

/** What a signed-in person has saved. The rating is worked out from the values when it is read. */
export type Scan = { id: string; created_at: string; label: string; reference: Reference; readings: Record<string, number>; photos: boolean; rating: Rating; body: Body; /** Only in the person's own reports, and only when they picked one. */ background?: Background; /** Null in reports from before the skin was read in a new way. */ spots: number | null }
type Kept = Photo & { points: Points; found: Points; hidden: string[]; seen: string[] }
/** What people choose on their profile. `keep` is what happens with a finished report. */
export type Settings = { name: string; /** A report whose front photo is the profile picture. */ picture: string | null; /** A photo of their own, which comes before the report. */ photo: string | null; reference: Reference; keep: 'photos' | 'numbers' | 'ask' }
const STANDARD: Settings = { name: '', picture: null, photo: null, reference: 'male', keep: 'photos' }
export type Report = {
  reference: Reference
  background?: Background
  hair?: number | null
  front: Kept & { result: FrontResult; /** Camera distance in centimeters, when known. */ distance?: number }
  side: Kept & { hair?: SideHair; turned?: boolean; facing?: Facing }
}
export type Celebrity = {
  id: string; name: string; known_for: string; reference: Reference; readings: Record<string, number>
  front_credit: string; side_credit: string; source: string
  cover_credit: string; cover_source: string
  /** `cover` is the picture for lists and the top of the report. The other two are missing once they were taken off the site. */
  spots: number | null; stage: number | null; asymmetry: number | null
  photo: { cover: string; own: boolean } & Partial<Record<View, string>>; rating: Rating; body: Body
}
/** Someone a visitor sent in. Only the owner can load these. */
export type Submission = Pick<Celebrity, 'id' | 'name' | 'known_for' | 'reference' | 'readings' | 'cover_credit' | 'cover_source' | 'rating' | 'body'> & { created_at: string; has_cover: boolean }
type Row = { readings: Record<string, number>; reference: Reference; spots: number | null; stage: number | null; asymmetry: number | null; height_cm: number | null; weight_kg: number | null; body_fat: number | null; background?: string | null }

const here = (mark: string) => `${window.location.origin}${window.location.pathname}?${mark}=1`
/** Opened on the click itself, because browsers block windows that open later. */
const openWindow = () => window.open('', '_blank')

async function call(name: string): Promise<Record<string, string>> {
  const { data: { session } } = await (await database()).auth.getSession()
  if (!session) throw new Error('Sign in first.')
  const response = await fetch(`${URL_}/functions/v1/${name}`, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, apikey: KEY! } })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error ?? 'Something went wrong. Try again in a minute.')
  return body
}

export function useAccount() {
  const [user, setUser] = useState<User | null>(null)
  const [pass, setPass] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [ready, setReady] = useState(false)
  const [owner, setOwner] = useState(false)
  /** Null until they are read, so nothing is saved against someone's choice. */
  const [settings, setSettings] = useState<Settings | null>(null)
  const id = useRef<string | undefined>(undefined)

  const check = useCallback(async () => {
    if (!id.current || !paymentsOn) return false
    const { data } = await (await database()).from('purchases').select('order_id').eq('status', 'paid').limit(1)
    const paid = Boolean(data?.length)
    setPass(paid)
    if (paid) setWaiting(false)
    return paid
  }, [])

  useEffect(() => {
    if (!accountsOn) return undefined
    let gone = false
    let stop = () => {}
    // The sign-in button only shows once Google sign-in is switched on in the database settings.
    void fetch(`${URL_}/auth/v1/settings`, { headers: { apikey: KEY! } }).then((response) => response.json()).then((settings) => { if (!gone) setReady(Boolean(settings.external?.google)) }).catch(() => {})
    void database().then((db) => {
      if (gone) return
      const { data } = db.auth.onAuthStateChange((_event, session) => {
        const fresh = id.current !== session?.user.id
        id.current = session?.user.id
        setUser(session?.user ?? null)
        if (!session) { setPass(false); setOwner(false) }
        if (!session || fresh) setSettings(null)
        // Database calls inside this callback would wait for each other.
        window.setTimeout(() => {
          void check()
          if (!session || !fresh) return
          void db.rpc('is_owner').then(({ data: yes }) => setOwner(yes === true))
          void db.from('profiles').select('name, picture, photo, reference, keep').maybeSingle().then(({ data: saved, error }) => { if (!error && id.current === session.user.id) setSettings({ ...STANDARD, ...(saved as Settings | null) }) })
        }, 0)
      })
      stop = () => data.subscription.unsubscribe()
    })
    return () => { gone = true; stop() }
  }, [check])

  // The payment happens in another tab, so look for it until it arrives.
  useEffect(() => {
    if (!waiting) return undefined
    const timer = window.setInterval(() => void check(), 3000)
    const end = window.setTimeout(() => setWaiting(false), 15 * 60_000)
    return () => { window.clearInterval(timer); window.clearTimeout(end) }
  }, [waiting, check])

  /** Signing in and paying open a new tab, so the photos on this page are not lost. */
  const signIn = async () => {
    const tab = openWindow()
    const { data, error } = await (await database()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: here('signin'), skipBrowserRedirect: true } })
    if (error || !data.url) { tab?.close(); throw new Error('Google sign-in could not be opened. Try again in a minute.') }
    if (!tab) throw new Error('Your browser blocked the new tab. Allow pop-ups for this page and try again.')
    tab.location.href = data.url
  }
  const buy = async () => {
    const tab = openWindow()
    try {
      const { url } = await call('checkout')
      if (!tab) throw new Error('Your browser blocked the new tab. Allow pop-ups for this page and try again.')
      tab.location.href = url
      setWaiting(true)
    } catch (error) { tab?.close(); await check(); throw error }
  }
  const signOut = async () => { await (await database()).auth.signOut({ scope: 'local' }) }
  const remove = async () => { await call('delete-account'); await signOut() }
  const change = async (part: Partial<Settings>) => {
    const next = { ...(settings ?? STANDARD), ...part }
    const { error } = await (await database()).from('profiles').upsert({ user_id: await person(), ...next })
    if (error) throw new Error('This was not saved. Try again in a minute.')
    setSettings(next)
  }
  /** Saves the new photo first, so nobody is left without one when something fails. Null takes the photo away. */
  const changePhoto = async (blob: Blob | null, picture = settings?.picture ?? null) => {
    const [mine, old, photo] = [await person(), settings?.photo, blob && crypto.randomUUID()]
    const file = (name: string) => `${mine}/avatar/${name}.jpg`
    if (blob && photo) try { await upload('reports', file(photo), blob) } catch { throw new Error('The photo could not be saved. Try again in a minute.') }
    try { await change({ photo, picture }) } catch (error) {
      if (photo) await (await database()).storage.from('reports').remove([file(photo)]).catch(() => {})
      throw error
    }
    // Everything but the current one, so a file left behind by a lost connection goes too.
    const files = (await database()).storage.from('reports')
    const { data } = await files.list(`${mine}/avatar`)
    const names = (data?.map((item) => `${mine}/avatar/${item.name}`) ?? (old ? [file(old)] : [])).filter((path) => !photo || path !== file(photo))
    if (names.length) await files.remove(names).catch(() => {})
  }
  const name = settings?.name || (user?.user_metadata?.full_name as string | undefined) || user?.email || 'You'

  return { user, name, settings, change, changePhoto, pass, waiting, ready, owner, signIn, signOut, buy, remove, open: !paymentsOn || pass, canSave: Boolean(user) && (!paymentsOn || pass) }
}
export type Account = ReturnType<typeof useAccount>

const round4 = (value: number) => Math.round(value * 10_000) / 10_000
const columns = (measured: Measured[], { marks, hair, asymmetry }: Extras, { height, weight, fat }: Body) => ({
  readings: Object.fromEntries(measured.filter((item) => !item.unsure && Number.isFinite(item.value)).map((item) => [item.id, Math.round(item.value * 100_000) / 100_000])),
  spots: marks ?? null, stage: hair ?? null, asymmetry: asymmetry ?? null, height_cm: height ?? null, weight_kg: weight ?? null, body_fat: fat ?? null,
})
const rated = ({ readings, reference, spots, stage, asymmetry, height_cm, weight_kg, body_fat, background }: Row): { rating: Rating; body: Body } => ({
  rating: rateSaved(readings, reference, { marks: spots ?? undefined, hair: stage ?? undefined, asymmetry: asymmetry ?? undefined }, isBackground(background) ? background : undefined),
  body: { height: height_cm ?? undefined, weight: weight_kg ?? undefined, fat: body_fat ?? undefined },
})
const FILES = ['front.jpg', 'side.jpg', 'report.json'] as const
const paths = (person: string, scan: string) => FILES.map((file) => `${person}/${scan}/${file}`)
const person = async () => {
  const { data: { session } } = await (await database()).auth.getSession()
  if (!session) throw new Error('Sign in first.')
  return session.user.id
}

/** A smaller photo, with its points moved to fit. */
async function pack<T extends Kept>(photo: T) {
  const { blob, width, height, scale } = await shrink(photo)
  const move = (points: Points): Points => Object.fromEntries(Object.entries(points).map(([id, { x, y }]) => [id, { x: round4(x * scale), y: round4(y * scale) }]))
  return { blob, data: { ...photo, blob: undefined, url: '', width, height, points: move(photo.points), found: move(photo.found) } }
}
const upload = async (bucket: string, path: string, body: Blob) => {
  const { error } = await (await database()).storage.from(bucket).upload(path, body, { contentType: body.type })
  if (error) throw error
}

const small = (points: { x: number; y: number; z?: number }[]) => points.map(({ x, y, z }) => ({ x: round4(x), y: round4(y), z: z === undefined ? undefined : round4(z) }))
/** The points and choices of a report as a file, with the two smaller photos they belong to. */
async function packReport(report: Report) {
  const [front, side] = await Promise.all([pack(report.front), pack(report.side)])
  const result = { ...report.front.result, width: front.data.width, height: front.data.height, landmarks: small(report.front.result.landmarks), readings: report.front.result.readings.map(small) }
  const { file: _file, crop: _crop, ...frontData } = front.data as Kept & { file?: File; crop?: unknown }
  const { crop: _side, ...sideData } = side.data as Report['side'] & { crop?: unknown }
  return { front: front.blob, side: side.blob, body: new Blob([JSON.stringify({ reference: report.reference, background: report.background, hair: report.hair, front: { ...frontData, result }, side: sideData })], { type: 'application/json' }) }
}

export type SavedAs = { id: string; photos: boolean }
/**
 * Saves the numbers, and with `photos` also the two photos and the points, in the person's private folder.
 * `saved` is where this report is kept already. Then that one is brought up to date, and no second one is made.
 */
export async function saveScan(rating: Rating, measured: Measured[], extras: Extras, body: Body, report: Report, { photos, label, saved }: { photos: boolean; label: string; saved?: SavedAs }): Promise<SavedAs> {
  const db = await database()
  const who = await person()
  const files = db.storage.from('reports')
  const row = { label: label.trim().slice(0, 60), reference: report.reference, overall: Math.round(rating.overall * 10), harmony: Math.round((rating.pillars.harmony ?? 0) * 10), groups: rating.groups, background: report.background ?? null, ...columns(measured, extras, body) }
  if (saved) {
    const { data, error } = await db.from('scans').update(row).eq('id', saved.id).select('id')
    if (error) throw new Error('The report was not saved. Try again in a minute.')
    if (data.length) {
      if (saved.photos) {
        const path = paths(who, saved.id)[2]
        const { body } = await packReport(report)
        await files.remove([path])
        try { await upload('reports', path, body) } catch { throw new Error('The changed points were not saved. Try again in a minute.') }
      }
      return saved
    }
    // Deleted in the meantime, or saved by another account, so it is saved as a new one.
  }
  const { data, error } = await db.from('scans').insert({ ...row, photos }).select('id').single()
  if (error) throw new Error('The report was not saved. Try again in a minute.')
  if (!photos) return { id: data.id, photos }
  try {
    const { front, side, body } = await packReport(report)
    const [one, two, three] = paths(who, data.id)
    await upload('reports', one, front)
    await upload('reports', two, side)
    await upload('reports', three, body)
    return { id: data.id, photos }
  } catch {
    // Half a report is no use, so nothing is left behind.
    await files.remove(paths(who, data.id))
    await db.from('scans').delete().eq('id', data.id)
    throw new Error('The photos could not be saved, so nothing was saved. Try again in a minute. A profile holds up to 60 reports with photos.')
  }
}
export async function renameScan(id: string, label: string) {
  const { data, error } = await (await database()).from('scans').update({ label: label.trim().slice(0, 60) }).eq('id', id).select('id')
  if (error || !data.length) throw new Error('The name was not changed. Try again in a minute.')
}
export async function loadScans(): Promise<Scan[]> {
  const { data, error } = await (await database()).from('scans').select('id, created_at, label, reference, readings, photos, spots, stage, asymmetry, height_cm, weight_kg, body_fat, background').order('created_at', { ascending: false })
  if (error) throw new Error('Your reports could not be loaded. Try again in a minute.')
  // The values are what counts. The scores are worked out again, so reports from before a scoring change still compare.
  return (data as (Omit<Scan, 'rating' | 'body' | 'background'> & Row)[]).map((row) => ({ ...row, ...rated(row), background: isBackground(row.background) ? row.background : undefined }))
}
const fetchFile = async (scan: string, file: string) => {
  const { data, error } = await (await database()).storage.from('reports').download(`${await person()}/${scan}/${file}`)
  if (error || !data) throw new Error('This report could not be opened. Try again in a minute.')
  return data
}
export const loadThumbnail = async (scan: string) => URL.createObjectURL(await fetchFile(scan, 'front.jpg'))
export const loadAvatar = async (photo: string) => URL.createObjectURL(await fetchFile('avatar', `${photo}.jpg`))
export async function openReport(scan: string): Promise<Report> {
  const [front, side, data] = await Promise.all(FILES.map((file) => fetchFile(scan, file)))
  return unpack(front, side, await data.text())
}
function unpack(front: Blob, side: Blob, text: string): Report {
  const report = JSON.parse(text) as Report
  return { ...report, front: { ...report.front, blob: front, url: URL.createObjectURL(front) }, side: { ...report.side, blob: side, url: URL.createObjectURL(side) } }
}
export async function deleteScan({ id, photos }: SavedAs) {
  const db = await database()
  // Photos first: a file without its row would be out of the person's sight.
  if (photos) {
    const { error } = await db.storage.from('reports').remove(paths(await person(), id))
    if (error) throw new Error('This report could not be deleted. Try again in a minute.')
  }
  const { error } = await db.from('scans').delete().eq('id', id)
  if (error) throw new Error('This report could not be deleted. Try again in a minute.')
}

const starPhoto = (id: string, file: string) => `${URL_}/storage/v1/object/public/celebrities/${id}/${file}`
/** Read without the login code, so visitors don't have to download it. */
export async function loadCelebrities(): Promise<Celebrity[]> {
  if (!accountsOn) return []
  const response = await fetch(`${URL_}/rest/v1/celebrities?select=*&order=created_at.desc&limit=500`, { headers: { apikey: KEY! } })
  if (!response.ok) throw new Error('The celebrities could not be loaded. Try again in a minute.')
  return ((await response.json()) as (Omit<Celebrity, 'rating' | 'photo' | 'body'> & Row & { cover: string | null; measured_shown: boolean })[]).map((row) => ({
    ...row, ...rated(row),
    photo: { cover: starPhoto(row.id, row.cover ?? 'front.jpg'), own: Boolean(row.cover), ...(row.measured_shown ? { front: starPhoto(row.id, 'front.jpg'), side: starPhoto(row.id, 'side.jpg') } : {}) },
  }))
}
export type CelebrityText = Pick<Celebrity, 'name' | 'known_for' | 'front_credit' | 'side_credit' | 'source'>
type Picture = { blob: Blob; credit: { text: string; page: string } }
const coverName = () => `cover-${Date.now()}.jpg`
/** Adds someone with a free cover photo. The two measured photos are not uploaded at all. */
export async function addWithCover({ name, known_for }: Pick<Celebrity, 'name' | 'known_for'>, measured: Measured[], extras: Extras, body: Body, reference: Reference, { blob, credit }: Picture) {
  const db = await database()
  // A new name each time, because browsers keep the old picture of the same name.
  const cover = coverName()
  const { data, error } = await db.from('celebrities').insert({ name: name.trim(), known_for, reference, ...columns(measured, extras, body), cover, cover_credit: credit.text, cover_source: credit.page, measured_shown: false }).select('id').single()
  if (error) throw new Error('Not added. Fill in the name, or sign in again and try once more.')
  try { await upload('celebrities', `${data.id}/${cover}`, blob) } catch {
    await deleteCelebrity(data.id)
    throw new Error('The photo could not be added. Try again in a minute.')
  }
}
export async function addCelebrity(text: CelebrityText, measured: Measured[], extras: Extras, body: Body, reference: Reference, photos: Record<View, Photo>) {
  const db = await database()
  const [front, side] = await Promise.all([shrink(photos.front, 1000), shrink(photos.side, 1000)])
  const { data, error } = await db.from('celebrities').insert({ ...text, reference, ...columns(measured, extras, body) }).select('id').single()
  if (error) throw new Error('Not added. Fill in the name and both photo credits, and start the link with https://.')
  try {
    await upload('celebrities', `${data.id}/front.jpg`, front.blob)
    await upload('celebrities', `${data.id}/side.jpg`, side.blob)
  } catch {
    await deleteCelebrity(data.id)
    throw new Error('The photos could not be added. Try again in a minute.')
  }
}
export async function deleteCelebrity(id: string) {
  const db = await database()
  const { data: files } = await db.storage.from('celebrities').list(id)
  if (files?.length) await db.storage.from('celebrities').remove(files.map(({ name }) => `${id}/${name}`))
  const { error } = await db.from('celebrities').delete().eq('id', id)
  if (error) throw new Error('Not deleted. Try again in a minute.')
}
/** Measures someone again. The page keeps its photo and its address. */
export async function updateCelebrity(id: string, measured: Measured[], extras: Extras, body: Body, reference: Reference) {
  const { data, error } = await (await database()).from('celebrities').update({ reference, ...columns(measured, extras, body) }).eq('id', id).select('id')
  if (error || !data?.length) throw new Error('The scores were not changed. Sign in again and try once more.')
}

/** Sends a report to the owner of the site. Works without an account. */
export async function sendCelebrity(text: Pick<Celebrity, 'name' | 'known_for'>, measured: Measured[], extras: Extras, body: Body, report: Report, cover: Picture | undefined, trap: string) {
  const { front, side, body: data } = await packReport({ ...report, background: undefined, front: { ...report.front, credit: undefined } as Report['front'], side: { ...report.side, credit: undefined } as Report['side'] })
  const form = new FormData()
  form.set('data', JSON.stringify({ ...text, reference: report.reference, ...columns(measured, extras, body), cover_credit: cover?.credit.text, cover_source: cover?.credit.page }))
  form.set('front', front)
  form.set('side', side)
  form.set('report', data)
  if (cover) form.set('cover', cover.blob)
  if (trap) form.set('website', trap)
  const response = await fetch(`${URL_}/functions/v1/send-celebrity`, { method: 'POST', headers: { apikey: KEY! }, body: form }).catch(() => undefined)
  if (!response?.ok) throw new Error((await response?.json().catch(() => ({})))?.error ?? 'This could not be sent. Check your connection and try again.')
}
export async function loadSubmissions(): Promise<Submission[]> {
  const { data, error } = await (await database()).from('submissions').select('id, created_at, name, known_for, reference, readings, spots, stage, asymmetry, height_cm, weight_kg, body_fat, has_cover, cover_credit, cover_source').order('created_at')
  if (error) throw new Error('The waiting list could not be loaded. Try again in a minute.')
  return (data as (Omit<Submission, 'rating' | 'body'> & Row)[]).map((row) => ({ ...row, ...rated(row) }))
}
const sentFile = async (id: string, file: string) => {
  const { data, error } = await (await database()).storage.from('submissions').download(`${id}/${file}`)
  if (error || !data) throw new Error('This report could not be opened. Try again in a minute.')
  return data
}
export const sentPhoto = async (id: string, file: 'front' | 'side' | 'cover') => URL.createObjectURL(await sentFile(id, `${file}.jpg`))
export async function openSubmission({ id }: Submission): Promise<Report> {
  const [front, side, data] = await Promise.all(['front.jpg', 'side.jpg', 'report.json'].map((file) => sentFile(id, file)))
  return unpack(front, side, await data.text())
}
export async function deleteSubmission(id: string) {
  const db = await database()
  const { error: left } = await db.storage.from('submissions').remove(['front.jpg', 'side.jpg', 'report.json', 'cover.jpg'].map((file) => `${id}/${file}`))
  const { error } = left ? { error: left } : await db.from('submissions').delete().eq('id', id)
  if (error) throw new Error('This could not be deleted. Try again in a minute.')
}
/** Publishes what a visitor sent, with the cover they picked from the library. */
export async function approveSubmission(sent: Submission) {
  const db = await database()
  const cover = coverName()
  const { data: row, error: unread } = await db.from('submissions').select('name, known_for, reference, readings, spots, stage, asymmetry, height_cm, weight_kg, body_fat, cover_credit, cover_source').eq('id', sent.id).single()
  if (unread) throw new Error('This report could not be opened. Try again in a minute.')
  const picture = await sentFile(sent.id, 'cover.jpg')
  const { data, error } = await db.from('celebrities').insert({ ...row, cover, measured_shown: false }).select('id').single()
  if (error) throw new Error('Not added. Sign in again and try once more.')
  try { await upload('celebrities', `${data.id}/${cover}`, new Blob([picture], { type: 'image/jpeg' })) } catch {
    await deleteCelebrity(data.id)
    throw new Error('The photo could not be added. Try again in a minute.')
  }
  await deleteSubmission(sent.id)
}
/** Changes only the picture. The measurements and the scores stay as they are. */
export async function changeCover(id: string, picture: Blob, credit: { text: string; page: string }, keepMeasured: boolean) {
  const db = await database()
  const bucket = db.storage.from('celebrities')
  const cover = coverName()
  try { await upload('celebrities', `${id}/${cover}`, picture) } catch { throw new Error('The photo could not be saved. Try again in a minute.') }
  const { data, error } = await db.from('celebrities').update({ cover, cover_credit: credit.text, cover_source: credit.page, measured_shown: keepMeasured }).eq('id', id).select('id')
  if (error || !data?.length) {
    await bucket.remove([`${id}/${cover}`])
    throw new Error('The cover was not changed. Sign in again and try once more.')
  }
  const { data: files, error: unread } = await bucket.list(id)
  const old = files?.map(({ name }) => name).filter((name) => name !== cover && (!keepMeasured || name.startsWith('cover-'))) ?? []
  const { error: left } = old.length ? await bucket.remove(old.map((name) => `${id}/${name}`)) : { error: null }
  if (unread || left) throw new Error('The new cover is on, but the old photos are still stored. Change the cover once more to delete them.')
}
