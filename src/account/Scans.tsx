import { useEffect, useState } from 'react'
import { DEFINITIONS, GROUPS } from '../face/measure'
import { deleteScan, loadScans, paymentsOn, type Account, type Scan } from './account'

const day = (value: string) => new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `\u2212${-value}` : 'no change')

/** Saved results, each compared with the one before it. */
export function Scans({ account, onNew }: { account: Account; onNew: () => void }) {
  const [scans, setScans] = useState<Scan[] | null>(null)
  const [problem, setProblem] = useState('')
  const [sure, setSure] = useState(false)
  const attempt = async (work: () => Promise<void>) => {
    setProblem('')
    try { await work() } catch (error) { setProblem((error as Error).message) }
  }
  useEffect(() => { void attempt(async () => setScans(await loadScans())) }, [])

  return (
    <section className="page scans">
      <h1>My results</h1>
      <p className="lead">Only numbers are saved here. Your photos never leave your device.</p>
      {problem && <p className="notice" role="alert">{problem}</p>}
      {!scans && !problem && <p>Loading your results</p>}
      {scans?.length === 0 && <p>No saved results yet. Open a report and press Save to my results.</p>}
      <ul>
        {scans?.map((scan, index) => {
          const before = scans.slice(index + 1).find((other) => other.reference === scan.reference)
          return (
            <li key={scan.id}>
              <strong>{scan.overall}</strong>
              <div>
                <h2>{scan.label || day(scan.created_at)}</h2>
                <p>{scan.label && `${day(scan.created_at)}. `}{before ? `Overall ${signed(scan.overall - before.overall)} since ${day(before.created_at)}.` : 'First result.'}</p>
                <dl>{GROUPS.filter(({ id }) => scan.groups[id] !== undefined).map(({ id, label }) => <div key={id}><dt>{label}</dt><dd>{scan.groups[id]}{before?.groups[id] !== undefined && scan.groups[id] !== before.groups[id] && <span> {signed(scan.groups[id]! - before.groups[id]!)}</span>}</dd></div>)}</dl>
                <details><summary>All {Object.keys(scan.readings).length} values</summary>
                  <ul className="values">{DEFINITIONS.filter(({ id }) => scan.readings[id] !== undefined).map(({ id, label, unit }) => <li key={id}><span>{label}</span><b>{scan.readings[id].toFixed(unit === '×' ? 2 : unit === '°' ? 0 : 1)}{unit === '×' ? '' : unit}</b></li>)}</ul>
                </details>
              </div>
              <button type="button" className="text" onClick={() => attempt(async () => { await deleteScan(scan.id); setScans((all) => all!.filter((item) => item.id !== scan.id)) })}>Delete</button>
            </li>
          )
        })}
      </ul>
      <div className="row"><button type="button" className="primary" onClick={onNew}>Measure again</button></div>
      <p className="small">Small changes between photos are normal. Distance, light and head position move a score by a few points.</p>
      <div className="danger">
        <button type="button" className="text" onClick={() => account.signOut()}>Sign out</button>
        {sure
          ? <p>This deletes your account, your results{paymentsOn && ' and your full access'}. It can't be undone. <button type="button" className="text" onClick={() => attempt(account.remove)}>Delete everything</button> <button type="button" className="text" onClick={() => setSure(false)}>Keep my account</button></p>
          : <button type="button" className="text" onClick={() => setSure(true)}>Delete my account</button>}
      </div>
    </section>
  )
}
