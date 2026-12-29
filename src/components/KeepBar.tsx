import { useEffect, useState } from 'react'
import { paymentsOn, type Account } from '../account/account'

export type Keep = { state: 'no' | 'soon' | 'busy' | 'yes'; label: string; problem: string; onSave: () => void; onRename: (label: string) => void; onDiscard: () => void }

/** One line under the score: where this report is kept, its name, and how to take it out again. */
export function KeepBar({ keep, account, onProfile }: { keep: Keep; account: Account; onProfile: (tab?: string) => void }) {
  const { state, label, problem, onSave, onRename, onDiscard } = keep
  const [name, setName] = useState(label)
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState('')
  useEffect(() => setName(label), [label])
  if (!account.user) {
    if (!account.ready) return null
    return (
      <section className="keep-bar">
        <p><b>Keep this report</b><span>Sign in and it is saved to your profile, so you can follow your progress.</span></p>
        <button type="button" className="primary" onClick={() => account.signIn().catch((error: Error) => setFailed(error.message))}>Sign in with Google</button>
        {failed && <p className="notice" role="alert">{failed}</p>}
      </section>
    )
  }
  if (!account.canSave) return paymentsOn ? <section className="keep-bar"><p><b>Not saved</b><span>With the full report you can also save it and compare over time.</span></p></section> : null
  return (
    <section className="keep-bar">
      <p role="status">
        <b>{problem ? 'Not saved' : state === 'yes' ? 'Saved to your profile' : state === 'no' ? 'Not saved' : 'Saving to your profile'}</b>
        <span>{problem || (state === 'yes' ? (account.settings?.keep === 'numbers' ? 'Numbers only. Your photos stayed on this device.' : 'Only you can open it. Changes are saved too.') : state === 'no' ? 'This report is only on this device.' : 'This takes a few seconds.')}</span>
      </p>
      {state === 'yes' && !asking && (
        <>
          <form onSubmit={(event) => { event.preventDefault(); onRename(name) }}>
            <input type="text" aria-label="Name of this report" maxLength={60} value={name} placeholder="Give it a name" onChange={(event) => setName(event.target.value)} onBlur={() => { if (name.trim() !== label.trim()) onRename(name) }} />
          </form>
          <button type="button" className="secondary" onClick={() => onProfile()}>See my profile</button>
          <button type="button" className="text" onClick={() => setAsking(true)}>Don't keep it</button>
        </>
      )}
      {asking && <><button type="button" className="remove" disabled={state === 'busy'} onClick={() => { setAsking(false); onDiscard() }}>Delete it from my profile</button><button type="button" className="secondary" onClick={() => setAsking(false)}>Keep it</button></>}
      {(state === 'no' || problem) && state !== 'busy' && <button type="button" className="primary" onClick={onSave}>{problem ? 'Try again' : 'Save to my profile'}</button>}
    </section>
  )
}
