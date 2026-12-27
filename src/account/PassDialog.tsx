import { useEffect, useRef, useState } from 'react'
import { DEFINITIONS } from '../face/measure'
import { FREE_GROUPS, PRICE, type Account } from './account'

const LOCKED = DEFINITIONS.filter((item) => !FREE_GROUPS.includes(item.group)).length

export function PassDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [problem, setProblem] = useState('')
  const { user, pass, waiting } = account
  useEffect(() => { dialog.current?.showModal() }, [])
  const attempt = async (work: () => Promise<void>) => {
    setProblem('')
    try { await work() } catch (error) { setProblem((error as Error).message) }
  }
  return (
    <dialog ref={dialog} className="sheet" onClose={onClose} aria-labelledby="pass-title">
      {pass ? (
        <>
          <h2 id="pass-title">You have the full report</h2>
          <p>Every measurement is open, and you can save your reports.</p>
          <button type="button" className="primary" onClick={() => dialog.current?.close()}>Back to my report</button>
        </>
      ) : (
        <>
          <h2 id="pass-title">Full report, {PRICE} once</h2>
          <p>One payment. No subscription, nothing to cancel.</p>
          <ul className="ticks">
            <li>The other {LOCKED} measurements: nose, mouth, jaw, profile and skull</li>
            <li>What lifts and what lowers your score, in full</li>
            <li>Saved reports with photos, so you can compare over time</li>
            <li>As many photos as you want</li>
          </ul>
          {user
            ? <button type="button" className="primary" disabled={waiting} onClick={() => attempt(account.buy)}>{waiting ? 'Waiting for your payment' : `Pay ${PRICE}`}</button>
            : <button type="button" className="primary" onClick={() => attempt(account.signIn)}>Continue with Google</button>}
          <p className="small">{user ? `Signed in as ${user.email}. ` : 'You sign in first, so the purchase stays yours on every device. '}Both open in a new tab, so keep this page open.</p>
        </>
      )}
      {problem && <p className="notice" role="alert">{problem}</p>}
      <button type="button" className="text" onClick={() => dialog.current?.close()}>Close</button>
    </dialog>
  )
}
