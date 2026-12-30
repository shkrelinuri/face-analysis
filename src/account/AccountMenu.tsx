import { useEffect, useRef, useState } from 'react'
import { ReportPhoto } from './ReportPhoto'
import type { Account } from './account'

/** Sign in, or the signed-in person with their profile and sign-out. Always in the top right corner. */
export function AccountMenu({ account, onProfile }: { account: Account; onProfile: (tab: string) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return undefined
    const away = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus() } }
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', key) }
  }, [open])

  if (!account.user) {
    return account.ready ? <button type="button" className="sign-in" onClick={() => account.signIn().catch((error: Error) => window.alert(error.message))}>Sign in</button> : null
  }
  const { name } = account
  const pick = (work: () => void) => { setOpen(false); work() }
  return (
    <div className="account" ref={box}>
      <button type="button" className="person" aria-expanded={open} aria-label={`Your account, ${name}`} onClick={() => setOpen(!open)}><ReportPhoto own={account.settings?.photo} scan={account.settings?.picture} fallback={name[0].toUpperCase()} /></button>
      {open && (
        <div className="menu">
          <p><b>{name}</b><span>{account.user.email}</span></p>
          {[['', 'Profile'], ['reports', 'Reports'], ['progress', 'Progress'], ['settings', 'Settings']].map(([tab, label]) => <button key={tab} type="button" onClick={() => pick(() => onProfile(tab))}>{label}</button>)}
          <button type="button" className="last" onClick={() => pick(() => void account.signOut())}>Sign out</button>
        </div>
      )}
    </div>
  )
}
