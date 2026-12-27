import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { rateSaved, type Group, type Measured, type Rating, type Reference } from '../face/measure'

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

export type Scan = {
  id: string; created_at: string; label: string; reference: Reference; overall: number; harmony: number; skin: number | null; hair: number | null
  groups: Partial<Record<Group, number>>; readings: Record<string, number>
  front?: number; side?: number
}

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
        id.current = session?.user.id
        setUser(session?.user ?? null)
        if (!session) setPass(false)
        // Database calls inside this callback would wait for each other.
        window.setTimeout(() => void check(), 0)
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

  return { user, pass, waiting, ready, signIn, signOut, buy, remove, open: !paymentsOn || pass, canSave: Boolean(user) && (!paymentsOn || pass) }
}
export type Account = ReturnType<typeof useAccount>

/** Saves numbers only. Photos and points stay on the device. */
export async function saveScan(rating: Rating, measured: Measured[], reference: Reference, label: string) {
  const { error } = await (await database()).from('scans').insert({
    label: label.trim().slice(0, 60), reference, overall: rating.overall, harmony: rating.harmony, skin: rating.skin ?? null, hair: rating.hair ?? null,
    groups: rating.groups, readings: Object.fromEntries(measured.filter((item) => !item.unsure && Number.isFinite(item.value)).map((item) => [item.id, Math.round(item.value * 1000) / 1000])),
  })
  if (error) throw new Error('The result was not saved. Try again in a minute.')
}
export async function loadScans(): Promise<Scan[]> {
  const { data, error } = await (await database()).from('scans').select('*').order('created_at', { ascending: false })
  if (error) throw new Error('Your results could not be loaded. Try again in a minute.')
  // The values are what counts. The scores are worked out again, so results from before a scoring change still compare.
  return (data as Scan[]).map((scan) => {
    const { overall, harmony, groups, front, side } = rateSaved(scan.readings, scan.reference, scan.skin ?? undefined, scan.hair ?? undefined)
    return { ...scan, overall, harmony, groups, front, side }
  })
}
export async function deleteScan(id: string) {
  const { error } = await (await database()).from('scans').delete().eq('id', id)
  if (error) throw new Error('This result could not be deleted.')
}
