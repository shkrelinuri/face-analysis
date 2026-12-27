import { useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

type Written = { summary: string; strengths: string[]; suggestions: string[] }

/** Optional: feedback written by OpenAI. This one does upload the photo, so it asks first. */
export default function WrittenReport({ file }: { file: File }) {
  const [session, setSession] = useState<Session | null>(null)
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [written, setWritten] = useState<Written | null>(null)

  useEffect(() => {
    if (!supabase) return undefined
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!supabase) return null
  const auth = supabase.auth

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const account = { email: String(form.get('email')), password: String(form.get('password')) }
    setBusy(true)
    setMessage('')
    const { data, error } = mode === 'login'
      ? await auth.signInWithPassword(account)
      : await auth.signUp({ ...account, options: { emailRedirectTo: window.location.href } })
    setBusy(false)
    if (error) setMessage(error.message)
    else if (!data.session) setMessage('Open the link in your email to confirm the account, then log in.')
  }

  const request = async () => {
    setBusy(true)
    setMessage('')
    try {
      const body = new FormData()
      body.append('photo', file)
      body.append('consent', 'true')
      body.append('adult', 'true')
      const response = await fetch(`${import.meta.env.VITE_API_URL || ''}/api/analyze`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session?.access_token}` },
        body,
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      setWritten(result)
    } catch (error) {
      setMessage(error instanceof Error && error.message ? error.message : 'The report could not be written. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="written">
      <h3>Written feedback</h3>
      {written ? (
        <>
          <p>{written.summary}</p>
          <ul>{[...written.strengths, ...written.suggestions].map((item) => <li key={item}>{item}</li>)}</ul>
        </>
      ) : session ? (
        <>
          <label className="consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />The person in the photo is 18 or older and agrees to sending it to OpenAI.</label>
          <div className="actions">
            <button type="button" className="primary" disabled={busy || !consent} onClick={request}>{busy ? 'Writing' : 'Send photo and get feedback'}</button>
            <button type="button" className="secondary" onClick={() => void auth.signOut()}>Log out</button>
          </div>
        </>
      ) : (
        <>
          <p>Log in to get feedback written by OpenAI. This is the only part that uploads your photo, and it asks you first.</p>
          <form onSubmit={signIn}>
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
            <button className="primary" disabled={busy}>{mode === 'login' ? 'Log in' : 'Create account'}</button>
            <button type="button" className="plain" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>{mode === 'login' ? 'Create an account instead' : 'Log in instead'}</button>
          </form>
        </>
      )}
      {message && <p className="notice" role="status">{message}</p>}
    </section>
  )
}
