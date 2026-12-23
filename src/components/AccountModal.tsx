import { useEffect, useRef, useState } from 'react'
import { ArrowRight, LoaderCircle, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

export type AccountMode = 'login' | 'signup' | 'code' | 'forgot' | 'new-password'
type Props = { initialMode: AccountMode; initialMessage?: string; onClose: () => void }

const HEADINGS: Record<AccountMode, [string, string]> = {
  login: ['Good to have', 'you here.'],
  signup: ['Start your', 'account.'],
  code: ['Verify your', 'email.'],
  forgot: ['Reset your', 'password.'],
  'new-password': ['Choose a new', 'password.'],
}
const ACTIONS: Record<AccountMode, string> = {
  login: 'Log in',
  signup: 'Create account',
  code: 'Verify email',
  forgot: 'Send reset link',
  'new-password': 'Save password',
}

export function AccountModal({ initialMode, initialMessage = '', onClose }: Props) {
  const [mode, setMode] = useState(initialMode)
  const [message, setMessage] = useState(initialMessage)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const dialogRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key !== 'Tab') return
      const items = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input')
      if (!items?.length) return
      const first = items[0], last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [onClose])

  useEffect(() => { dialogRef.current?.querySelector('input')?.focus() }, [mode])

  const change = (next: AccountMode, text = '') => {
    setMode(next)
    setMessage(text)
    setCode('')
  }

  const run = async (task: (client: NonNullable<typeof supabase>) => Promise<void>) => {
    setMessage('')
    if (!supabase) {
      setMessage('Accounts are not available right now.')
      return
    }
    setBusy(true)
    try {
      await task(supabase)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void run(async ({ auth }) => {
      if (mode === 'login') {
        const { error } = await auth.signInWithPassword({ email, password })
        if (error) throw error
        onClose()
      } else if (mode === 'signup') {
        const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } })
        if (error) throw error
        if (data.session) onClose()
        else change('code', `Check your email for a confirmation code or link sent to ${email}.`)
      } else if (mode === 'code') {
        const { data, error } = await auth.verifyOtp({ email, token: code.trim(), type: 'email' })
        if (error) throw error
        if (data.session) onClose()
        else change('login', 'Email verified. Log in to continue.')
      } else if (mode === 'forgot') {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
        if (error) throw error
        setMessage(`If ${email} has an account, a reset link is on its way. Check your spam folder too.`)
      } else {
        const { error } = await auth.updateUser({ password })
        if (error) throw error
        onClose()
      }
    })
  }

  const resend = () => run(async ({ auth }) => {
    const { error } = await auth.resend({ type: 'signup', email })
    if (error) throw error
    setMessage(`We sent another code to ${email}. Check your spam folder too.`)
  })

  const choosing = mode === 'signup' || mode === 'new-password'
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="account-title" ref={dialogRef}>
        <button className="modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button>
        <div className="eyebrow"><span className="eyebrow-dot" /> FACESCORE ACCOUNT</div>
        <h2 id="account-title">{HEADINGS[mode][0]}<br /><em>{HEADINGS[mode][1]}</em></h2>
        <form onSubmit={submit}>
          {mode === 'code' && <>
            <label htmlFor="email-code">Code sent to {email}</label>
            <input id="email-code" type="text" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(event) => setCode(event.target.value)} />
          </>}
          {(mode === 'login' || mode === 'signup' || mode === 'forgot') && <>
            <label htmlFor="email">Email address</label>
            <input id="email" type="email" autoComplete="email" required placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
          </>}
          {(mode === 'login' || choosing) && <>
            <label htmlFor="password">{mode === 'new-password' ? 'New password' : 'Password'}</label>
            <input id="password" type="password" autoComplete={choosing ? 'new-password' : 'current-password'} required minLength={choosing ? 8 : undefined} placeholder={choosing ? 'At least 8 characters' : ''} value={password} onChange={(event) => setPassword(event.target.value)} />
          </>}
          <button className="button button-dark modal-submit" type="submit" disabled={busy}>
            {busy ? <>Please wait <LoaderCircle className="spin" size={15} /></> : <>{ACTIONS[mode]} <ArrowRight size={15} /></>}
          </button>
        </form>
        <div className="account-actions">
          {mode === 'login' && <>
            <button type="button" className="account-switch" onClick={() => change('forgot')}>Forgot your password?</button>
            <button type="button" className="account-switch" onClick={() => change('signup')}>New to FaceScore? Create an account</button>
          </>}
          {mode === 'signup' && <button type="button" className="account-switch" onClick={() => change('login')}>Already have an account? Log in</button>}
          {mode === 'code' && <button type="button" className="account-switch" onClick={resend} disabled={busy}>Resend code</button>}
          {(mode === 'code' || mode === 'forgot') && <button type="button" className="account-switch" onClick={() => change('login')}>Back to log in</button>}
        </div>
        {message && <p className="integration-note" role="status">{message}</p>}
        {mode === 'signup' && <p className="modal-footnote">You may need to confirm your email before logging in.</p>}
        {mode === 'code' && <p className="modal-footnote">You can also use the link in the email.</p>}
      </section>
    </div>
  )
}
