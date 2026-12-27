import { useEffect, useState } from 'react'
import { DEFINITIONS, GROUPS } from '../face/measure'
import { PILLARS } from '../face/pillars'
import { saveFile } from '../photo/photo'
import { DeleteAccount } from './DeleteAccount'
import { Progress } from './Progress'
import { deleteScan, loadScans, loadThumbnail, type Account, type Scan } from './account'

export const day = (value: string) => new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
export const signed = (value: number, unit = '') => (Math.abs(value) < 0.05 ? 'no change' : `${value > 0 ? '+' : '\u2212'}${unit ? Math.abs(value) : Math.abs(value).toFixed(1)}${unit}`)
export const nameOf = (scan: Scan) => scan.label || day(scan.created_at)
const amount = (value: number, unit: string) => `${value.toFixed(unit === '×' ? 2 : unit === '°' ? 0 : 1)}${unit === '×' ? '' : unit}`

function saveAll(scans: Scan[]) {
  const rows = [
    ['Name', 'Date', 'Compared with', 'Overall', ...PILLARS.map(({ label }) => label), 'Front harmony', 'Side harmony', ...GROUPS.map(({ label }) => `${label}, match %`), ...DEFINITIONS.map((item) => item.label)],
    ...scans.map(({ label, created_at, reference, rating, readings }) => [label, day(created_at), reference === 'male' ? 'men' : 'women', rating.overall, ...PILLARS.map(({ id }) => rating.pillars[id] ?? ''), rating.views.front ?? '', rating.views.side ?? '', ...GROUPS.map(({ id }) => rating.groups[id] ?? ''), ...DEFINITIONS.map(({ id, unit }) => (readings[id] === undefined ? '' : amount(readings[id], unit)))]),
  ]
  // A name that starts like a formula would run in Excel.
  const cell = (value: string | number) => `"${String(value).replace(/^(?=[=+@\t]|-\D)/, "'").replace(/"/g, '""')}"`
  saveFile(new Blob(['\ufeff', rows.map((row) => row.map(cell).join(',')).join('\n')], { type: 'text/csv' }), 'facescore-reports.csv')
}

/** The front photo of a saved report. Private files need the login, so it is fetched and not linked. */
function Thumbnail({ scan }: { scan: Scan }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let gone = false
    let made = ''
    loadThumbnail(scan.id).then((link) => { made = link; if (gone) URL.revokeObjectURL(link); else setUrl(link) }).catch(() => {})
    return () => { gone = true; if (made) URL.revokeObjectURL(made) }
  }, [scan.id])
  return url ? <img src={url} alt="" /> : <span className="blank" />
}

/** Saved reports, each compared with the one before it. */
export function Scans({ account, busy, onOpen, onNew, onDeleted }: { account: Account; busy: boolean; onOpen: (scan: Scan) => void; onNew: () => void; onDeleted: () => void }) {
  const [scans, setScans] = useState<Scan[] | null>(null)
  const [problem, setProblem] = useState('')
  const [asking, setAsking] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const attempt = async (work: () => Promise<void>) => {
    setProblem('')
    try { await work() } catch (error) { setProblem((error as Error).message) }
  }
  useEffect(() => { void attempt(async () => setScans(await loadScans())) }, [])
  const remove = (scan: Scan) => attempt(async () => {
    await deleteScan(scan)
    setAsking(null)
    setScans((all) => all!.filter((item) => item.id !== scan.id))
  })

  return (
    <section className="page scans">
      <div className="scans-top">
        <div><h1>My reports</h1><p className="lead">Kept until you delete them. Only your account can open them.</p></div>
        <div className="row">
          {Boolean(scans?.length) && <button type="button" className="secondary" onClick={() => saveAll(scans!)}>Download numbers for Excel</button>}
          <button type="button" className="primary" onClick={onNew}>Measure again</button>
        </div>
      </div>
      {problem && <p className="notice" role="alert">{problem}</p>}
      {!scans && !problem && <p className="empty">Loading your reports</p>}
      {scans?.length === 0 && <div className="empty"><h2>Nothing saved yet</h2><p>Measure your face, then press Save to my reports at the end. From the second report on, you see your progress here.</p></div>}
      <ul className="report-list">
        {scans?.map((scan, index) => {
          const { rating } = scan
          const before = scans.slice(index + 1).find((other) => other.reference === scan.reference)
          return (
            <li key={scan.id}>
              <div className="report-photo">{scan.photos ? <Thumbnail scan={scan} /> : <span className="blank">Numbers only</span>}</div>
              <strong>{rating.overall.toFixed(1)}</strong>
              <div>
                <h2>{nameOf(scan)}</h2>
                <p>{scan.label && `${day(scan.created_at)}. `}{before ? `Overall ${signed(rating.overall - before.rating.overall)} since ${day(before.created_at)}.` : 'First report.'}</p>
                <dl>{PILLARS.filter(({ id }) => rating.pillars[id] !== undefined).map(({ id, label }) => <div key={id}><dt>{label}</dt><dd>{rating.pillars[id]!.toFixed(1)}</dd></div>)}</dl>
                <details><summary>All {Object.keys(scan.readings).length} values</summary>
                  <ul className="values">{DEFINITIONS.filter(({ id }) => scan.readings[id] !== undefined).map(({ id, label, unit }) => <li key={id}><span>{label}</span><b>{amount(scan.readings[id], unit)}</b></li>)}</ul>
                </details>
              </div>
              {asking === scan.id
                ? <div className="ask"><p>Delete this report{scan.photos && ' and its photos'}?</p><button type="button" className="remove" onClick={() => remove(scan)}>Delete it</button><button type="button" className="secondary" onClick={() => setAsking(null)}>Keep it</button></div>
                : <div className="report-tools">{scan.photos && <button type="button" className="primary" disabled={busy} onClick={() => onOpen(scan)}>Open report</button>}<button type="button" className="text" onClick={() => setAsking(scan.id)}>Delete</button></div>}
            </li>
          )
        })}
      </ul>
      {scans && scans.length > 1 && <Progress scans={scans} />}
      {Boolean(scans?.length) && <p className="small">Small changes between photos are normal. Distance, light and head position move a score by a few tenths.</p>}
      <section className="danger">
        <h2>Your account</h2>
        <p>Signed in as {account.user?.email}.</p>
        <div className="row"><button type="button" className="secondary" onClick={() => account.signOut()}>Sign out</button><button type="button" className="text" disabled={!scans} onClick={() => setLeaving(true)}>Delete my account</button></div>
      </section>
      {leaving && <DeleteAccount account={account} count={scans?.length ?? 0} photos={Boolean(scans?.some((scan) => scan.photos))} onDownload={() => saveAll(scans!)} onDeleted={onDeleted} onClose={() => setLeaving(false)} />}
    </section>
  )
}
