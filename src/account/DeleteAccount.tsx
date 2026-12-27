import { useEffect, useRef, useState } from 'react'
import { paymentsOn, type Account } from './account'

const WORD = 'DELETE'
const WAIT = 5

/** Three steps, so nobody loses their reports by one wrong tap. */
export function DeleteAccount({ account, count, photos, onDownload, onDeleted, onClose }: { account: Account; count: number; photos: boolean; onDownload: () => void; onDeleted: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState(1)
  const [typed, setTyped] = useState('')
  const [left, setLeft] = useState(WAIT)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => {
    if (step !== 3 || !left) return undefined
    const timer = window.setTimeout(() => setLeft(left - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [step, left])

  const remove = async () => {
    setBusy(true)
    setProblem('')
    try { await account.remove(); onDeleted() } catch (error) { setProblem((error as Error).message); setBusy(false) }
  }
  const keep = <button type="button" className="primary" disabled={busy} onClick={() => dialog.current?.close()}>Keep my account</button>

  return (
    <dialog ref={dialog} className="sheet delete" onClose={onClose} onCancel={(event) => { if (busy) event.preventDefault() }} aria-labelledby="delete-title">
      <p className="count">Step {step} of 3</p>
      {step === 1 && (
        <>
          <h2 id="delete-title">Delete your account?</h2>
          <p>This removes {account.user?.email} from FaceScore, with:</p>
          <ul>
            <li>{count === 0 ? 'No saved reports, you have none' : count === 1 ? 'Your 1 saved report' : `All ${count} saved reports`}{photos && ', with every photo in them'}</li>
            {paymentsOn && account.pass && <li>Your full report access. You would have to pay again</li>}
            <li>Your sign-in. Your Google account itself is not touched</li>
          </ul>
          {count > 0 && <button type="button" className="secondary" onClick={onDownload}>Download my numbers first</button>}
          {keep}
          <button type="button" className="text" onClick={() => setStep(2)}>Go on with deleting</button>
        </>
      )}
      {step === 2 && (
        <form onSubmit={(event) => { event.preventDefault(); if (typed.trim().toUpperCase() === WORD) { setLeft(WAIT); setStep(3) } }}>
          <h2 id="delete-title">Type {WORD} to go on</h2>
          <p>It can't be undone, and there is no copy to bring back.</p>
          <input type="text" autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-labelledby="delete-title" value={typed} onChange={(event) => setTyped(event.target.value)} />
          <button type="submit" className="secondary" disabled={typed.trim().toUpperCase() !== WORD}>Go on</button>
          {keep}
        </form>
      )}
      {step === 3 && (
        <>
          <h2 id="delete-title">Last check</h2>
          <p>When you press the red button, your account{count > 0 && ` and ${count === 1 ? 'your report' : `${count} reports`}`} are gone for good.</p>
          <button type="button" className="remove" disabled={left > 0 || busy} onClick={remove}>{busy ? 'Deleting your account' : left ? `Delete my account (${left})` : 'Delete my account'}</button>
          {keep}
        </>
      )}
      {problem && <p className="notice" role="alert">{problem}</p>}
    </dialog>
  )
}
