import { useEffect, useState } from 'react'
import { DEFINITIONS, GROUPS } from '../face/measure'
import { saveFile } from '../photo/photo'
import { DeleteAccount } from './DeleteAccount'
import { Progress } from './Progress'
import { deleteScan, loadScans, type Account, type Scan } from './account'

export const day = (value: string) => new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
export const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `\u2212${-value}` : 'no change')
export const nameOf = (scan: Scan) => scan.label || day(scan.created_at)
const amount = (value: number, unit: string) => `${value.toFixed(unit === '×' ? 2 : unit === '°' ? 0 : 1)}${unit === '×' ? '' : unit}`

function saveAll(scans: Scan[]) {
  const rows = [
    ['Name', 'Date', 'Compared with', 'Overall', 'Front', 'Side', 'Skin', 'Hair', ...GROUPS.map((group) => group.label), ...DEFINITIONS.map((item) => item.label)],
    ...scans.map((scan) => [scan.label, day(scan.created_at), scan.reference === 'male' ? 'men' : 'women', scan.overall, scan.front ?? '', scan.side ?? '', scan.skin ?? '', scan.hair ?? '', ...GROUPS.map(({ id }) => scan.groups[id] ?? ''), ...DEFINITIONS.map(({ id, unit }) => (scan.readings[id] === undefined ? '' : amount(scan.readings[id], unit)))]),
  ]
  // A name that starts like a formula would run in Excel.
  const cell = (value: string | number) => `"${String(value).replace(/^(?=[=+@\t]|-\D)/, "'").replace(/"/g, '""')}"`
  saveFile(new Blob(['\ufeff', rows.map((row) => row.map(cell).join(',')).join('\n')], { type: 'text/csv' }), 'facescore-results.csv')
}

/** Saved results, each compared with the one before it. */
export function Scans({ account, onNew, onDeleted }: { account: Account; onNew: () => void; onDeleted: () => void }) {
  const [scans, setScans] = useState<Scan[] | null>(null)
  const [problem, setProblem] = useState('')
  const [asking, setAsking] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const attempt = async (work: () => Promise<void>) => {
    setProblem('')
    try { await work() } catch (error) { setProblem((error as Error).message) }
  }
  useEffect(() => { void attempt(async () => setScans(await loadScans())) }, [])
  const remove = (id: string) => attempt(async () => {
    await deleteScan(id)
    setAsking(null)
    setScans((all) => all!.filter((item) => item.id !== id))
  })

  return (
    <section className="page scans">
      <div className="scans-top">
        <div><h1>My results</h1><p className="lead">Only numbers are saved here. Your photos never leave your device.</p></div>
        <div className="row">
          {Boolean(scans?.length) && <button type="button" className="secondary" onClick={() => saveAll(scans!)}>Download all for Excel</button>}
          <button type="button" className="primary" onClick={onNew}>Measure again</button>
        </div>
      </div>
      {problem && <p className="notice" role="alert">{problem}</p>}
      {!scans && !problem && <p className="empty">Loading your results</p>}
      {scans?.length === 0 && <div className="empty"><h2>Nothing saved yet</h2><p>Measure your face, then press Save to my results at the end of the report. From the second result on, you see your progress here.</p></div>}
      {scans && scans.length > 1 && <Progress scans={scans} />}
      <ul>
        {scans?.map((scan, index) => {
          const before = scans.slice(index + 1).find((other) => other.reference === scan.reference)
          return (
            <li key={scan.id}>
              <strong>{scan.overall}</strong>
              <div>
                <h2>{nameOf(scan)}</h2>
                <p>{scan.label && `${day(scan.created_at)}. `}{before ? `Overall ${signed(scan.overall - before.overall)} since ${day(before.created_at)}.` : 'First result.'}</p>
                <p className="both">Front <b>{scan.front ?? 'n/a'}</b> Side <b>{scan.side ?? 'n/a'}</b></p>
                <dl>{GROUPS.filter(({ id }) => scan.groups[id] !== undefined).map(({ id, label }) => <div key={id}><dt>{label}</dt><dd>{scan.groups[id]}{before?.groups[id] !== undefined && scan.groups[id] !== before.groups[id] && <span> {signed(scan.groups[id]! - before.groups[id]!)}</span>}</dd></div>)}</dl>
                <details><summary>All {Object.keys(scan.readings).length} values</summary>
                  <ul className="values">{DEFINITIONS.filter(({ id }) => scan.readings[id] !== undefined).map(({ id, label, unit }) => <li key={id}><span>{label}</span><b>{amount(scan.readings[id], unit)}</b></li>)}</ul>
                </details>
              </div>
              {asking === scan.id
                ? <div className="ask"><p>Delete this result?</p><button type="button" className="remove" onClick={() => remove(scan.id)}>Delete it</button><button type="button" className="secondary" onClick={() => setAsking(null)}>Keep it</button></div>
                : <button type="button" className="text" onClick={() => setAsking(scan.id)}>Delete</button>}
            </li>
          )
        })}
      </ul>
      <p className="small">Small changes between photos are normal. Distance, light and head position move a score by a few points.</p>
      <section className="danger">
        <h2>Your account</h2>
        <p>Signed in as {account.user?.email}.</p>
        <div className="row"><button type="button" className="secondary" onClick={() => account.signOut()}>Sign out</button><button type="button" className="text" disabled={!scans} onClick={() => setLeaving(true)}>Delete my account</button></div>
      </section>
      {leaving && <DeleteAccount account={account} count={scans?.length ?? 0} onDownload={() => saveAll(scans!)} onDeleted={onDeleted} onClose={() => setLeaving(false)} />}
    </section>
  )
}
