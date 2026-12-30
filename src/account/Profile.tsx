import { useEffect, useState } from 'react'
import { combined, rateBody } from '../face/body'
import { DEFINITIONS, GROUPS } from '../face/measure'
import { PILLARS } from '../face/pillars'
import { PillarRows } from '../components/PillarRows'
import { saveFile } from '../photo/photo'
import { DeleteAccount } from './DeleteAccount'
import { Compare, ofScan, ofStar } from './Compare'
import { Timeline } from './Progress'
import { PhotoDialog } from './PhotoDialog'
import { ReportPhoto } from './ReportPhoto'
import { deleteScan, loadScans, renameScan, type Account, type Celebrity, type Scan, type Settings } from './account'
import { amount, day, nameOf, signed } from './words'

export type Theme = 'light' | 'dark' | 'system'
const TABS = [['', 'Overview'], ['reports', 'Reports'], ['progress', 'Progress'], ['settings', 'Settings']] as const

function saveAll(scans: Scan[]) {
  const rows = [
    ['Name', 'Date', 'Compared with', 'Overall', ...PILLARS.map(({ label }) => label), 'Front harmony', 'Side harmony', 'Height, cm', 'Weight, kg', 'Body fat, %', ...GROUPS.map(({ label }) => `${label}, match %`), ...DEFINITIONS.map((item) => item.label)],
    ...scans.map(({ label, created_at, reference, rating, readings, body }) => [label, day(created_at), reference === 'male' ? 'men' : 'women', rating.overall, ...PILLARS.map(({ id }) => rating.pillars[id] ?? ''), rating.views.front ?? '', rating.views.side ?? '', body.height ?? '', body.weight ?? '', body.fat ?? '', ...GROUPS.map(({ id }) => rating.groups[id] ?? ''), ...DEFINITIONS.map(({ id, unit }) => (readings[id] === undefined ? '' : amount(readings[id], unit)))]),
  ]
  // A name that starts like a formula would run in Excel.
  const cell = (value: string | number) => `"${String(value).replace(/^(?=[=+@\t]|-\D)/, "'").replace(/"/g, '""')}"`
  saveFile(new Blob(['\ufeff', rows.map((row) => row.map(cell).join(',')).join('\n')], { type: 'text/csv' }), 'facescore-reports.csv')
}

type Props = { account: Account; stars: Celebrity[]; tab?: string; busy: boolean; theme: Theme; onTheme: (theme: Theme) => void; onTab: (tab: string) => void; onOpen: (scan: Scan) => void; onNew: () => void; onGone: (scan: string) => void; onDeleted: () => void }

/** Everything that belongs to one person: their latest score, all saved reports, progress and settings. */
export function Profile({ account, stars, tab = '', busy, theme, onTheme, onTab, onOpen, onNew, onGone, onDeleted }: Props) {
  const [scans, setScans] = useState<Scan[] | null>(null)
  const [problem, setProblem] = useState('')
  const [leaving, setLeaving] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const attempt = async (work: () => Promise<void>) => {
    setProblem('')
    try { await work() } catch (error) { setProblem((error as Error).message) }
  }
  useEffect(() => { void attempt(async () => setScans(await loadScans())) }, [])
  const { settings, change } = account
  const set = (part: Partial<Settings>) => attempt(() => change(part))
  const remove = (scan: Scan) => attempt(async () => {
    await deleteScan(scan)
    onGone(scan.id)
    if (settings?.picture === scan.id) void change({ picture: null }).catch(() => {})
    setScans((all) => all!.filter((item) => item.id !== scan.id))
  })
  const rename = (scan: Scan, label: string) => attempt(async () => {
    await renameScan(scan.id, label)
    setScans((all) => all!.map((item) => (item.id === scan.id ? { ...item, label: label.trim() } : item)))
  })
  const shown = TABS.some(([id]) => id === tab) ? tab : ''
  const latest = scans?.[0]
  const picture = settings?.picture ?? scans?.find((scan) => scan.photos)?.id

  return (
    <section className="page profile">
      <header className="profile-top">
        <button type="button" className="change-photo" aria-label="Change profile picture" disabled={!settings} onClick={() => setChoosing(true)}>
          <span className="avatar"><ReportPhoto own={settings?.photo} scan={picture} fallback={account.name[0].toUpperCase()} /></span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5h3.2l1.6-2.5h6.4l1.6 2.5H20v10H4zM12 16.4a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z" /></svg>
        </button>
        <div>
          <h1>{account.name}</h1>
          <p>{scans ? `${scans.length} ${scans.length === 1 ? 'report' : 'reports'}` : 'Loading your reports'}{account.user?.created_at && `, member since ${new Date(account.user.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`}</p>
        </div>
        <button type="button" className="primary" onClick={onNew}>New report</button>
      </header>
      <nav className="underline-tabs" aria-label="Profile">
        {TABS.map(([id, label]) => <button key={id} type="button" aria-current={shown === id ? 'page' : undefined} onClick={() => onTab(id)}>{label}</button>)}
      </nav>
      {problem && <p className="notice" role="alert">{problem}</p>}

      {shown !== 'settings' && scans?.length === 0 && (
        <div className="empty"><h2>No reports yet</h2><p>Add a front and a side photo. The finished report is saved here{settings?.keep === 'ask' ? ' when you press Save' : ' by itself'}, and from the second one on you see your progress.</p><button type="button" className="primary" onClick={onNew}>Make my first report</button></div>
      )}
      {shown === '' && latest && <Overview scans={scans!} busy={busy} onOpen={onOpen} onTab={onTab} />}
      {shown === 'reports' && Boolean(scans?.length) && (
        <ul className="report-list">{scans!.map((scan, index) => <Row key={scan.id} scan={scan} before={scans!.slice(index + 1).find((other) => other.reference === scan.reference)} busy={busy} onOpen={onOpen} onRename={rename} onRemove={remove} />)}</ul>
      )}
      {shown === 'progress' && Boolean(scans?.length) && (
        <>
          {scans!.length > 1
            ? <div className="card"><h2>Overall score over time</h2><Timeline scans={scans!} /></div>
            : <div className="empty"><h2>One more report to go</h2><p>Progress needs two reports. Take the next photos from the same distance and in the same light, so the change you see is real.</p></div>}
          {scans!.length + stars.length > 1 && <Compare title={stars.length ? 'Compare reports and celebs' : 'Compare two reports'} items={[...scans!.map(ofScan), ...stars.map(ofStar)]} />}
          <p className="small">Small changes between photos are normal. Distance, light and head position move a score by a few tenths.</p>
        </>
      )}
      {shown === 'settings' && (settings
        ? <SettingsPanel account={account} settings={settings} scans={scans ?? []} theme={theme} onTheme={onTheme} onChange={set} onDownload={() => saveAll(scans ?? [])} onPhoto={() => setChoosing(true)} onLeave={() => setLeaving(true)} />
        : <p className="empty">Loading your settings</p>)}
      {choosing && settings && <PhotoDialog account={account} settings={settings} scans={scans ?? []} current={picture} onClose={() => setChoosing(false)} />}
      {leaving && <DeleteAccount account={account} count={scans?.length ?? 0} photos={Boolean(scans?.some((scan) => scan.photos))} onDownload={() => saveAll(scans!)} onDeleted={onDeleted} onClose={() => setLeaving(false)} />}
    </section>
  )
}

function Overview({ scans, busy, onOpen, onTab }: { scans: Scan[]; busy: boolean; onOpen: (scan: Scan) => void; onTab: (tab: string) => void }) {
  const [latest] = scans
  // Only reports compared with the same people say something about each other.
  const alike = scans.filter((scan) => scan.reference === latest.reference)
  const best = alike.reduce((top, scan) => (scan.rating.overall > top.rating.overall ? scan : top))
  const first = alike[alike.length - 1]
  const facts: [string, string, string][] = [
    ['Best score', best.rating.overall.toFixed(1), nameOf(best)],
    ['Since the first', alike.length > 1 ? signed(latest.rating.overall - first.rating.overall) : 'n/a', alike.length > 1 ? day(first.created_at) : 'Needs two reports'],
    ['Harmony, front and side', `${latest.rating.views.front?.toFixed(1) ?? 'n/a'} / ${latest.rating.views.side?.toFixed(1) ?? 'n/a'}`, 'Latest report'],
    ['With height and build', combined(latest.rating.overall, rateBody(latest.body, latest.reference), latest.reference)?.toFixed(1) ?? 'n/a', latest.body.height ? 'Latest report' : 'Add them in a report'],
  ]
  return (
    <>
      <div className="card latest">
        <div className="latest-photo"><ReportPhoto scan={latest.photos ? latest.id : null} fallback="Numbers only" /></div>
        <div className="latest-score">
          <p>Latest report</p>
          <strong>{latest.rating.overall.toFixed(1)}</strong>
          <p>{nameOf(latest)}{latest.label && `, ${day(latest.created_at)}`}</p>
          {latest.photos && <button type="button" className="secondary" disabled={busy} onClick={() => onOpen(latest)}>{busy ? 'Opening' : 'Open report'}</button>}
        </div>
        <PillarRows pillars={latest.rating.pillars} ahead={latest.rating.ahead} reference={latest.reference} />
      </div>
      <dl className="facts">{facts.map(([label, value, note]) => <div key={label} className="card"><dt>{label}</dt><dd>{value}</dd><small>{note}</small></div>)}</dl>
      {scans.length > 1 && <div className="card"><div className="head-row"><h2>Overall score over time</h2><button type="button" className="text" onClick={() => onTab('progress')}>Compare reports</button></div><Timeline scans={scans} /></div>}
    </>
  )
}

function Row({ scan, before, busy, onOpen, onRename, onRemove }: { scan: Scan; before?: Scan; busy: boolean; onOpen: (scan: Scan) => void; onRename: (scan: Scan, label: string) => void; onRemove: (scan: Scan) => void }) {
  const [mode, setMode] = useState<'name' | 'delete' | ''>('')
  const [label, setLabel] = useState(scan.label)
  const { rating } = scan
  return (
    <li className="card">
      <div className="report-photo"><ReportPhoto scan={scan.photos ? scan.id : null} fallback="Numbers only" /></div>
      <div className="report-text">
        {mode === 'name'
          ? <form className="row" onSubmit={(event) => { event.preventDefault(); onRename(scan, label); setMode('') }}><input type="text" autoFocus maxLength={60} aria-label="Name of the report" placeholder="Before haircut" value={label} onChange={(event) => setLabel(event.target.value)} /><button type="submit" className="secondary">Save name</button></form>
          : <h2>{nameOf(scan)}</h2>}
        <p>{scan.label && `${day(scan.created_at)}. `}{before ? `Overall ${signed(rating.overall - before.rating.overall)} since ${nameOf(before)}.` : 'First report.'}</p>
        <dl>{PILLARS.filter(({ id }) => rating.pillars[id] !== undefined).map(({ id, label: name }) => <div key={id}><dt>{name}</dt><dd>{rating.pillars[id]!.toFixed(1)}</dd></div>)}</dl>
        <details><summary>All {Object.keys(scan.readings).length} values</summary>
          <ul className="values">{DEFINITIONS.filter(({ id }) => scan.readings[id] !== undefined).map(({ id, label: name, unit }) => <li key={id}><span>{name}</span><b>{amount(scan.readings[id], unit)}</b></li>)}</ul>
        </details>
      </div>
      <strong>{rating.overall.toFixed(1)}</strong>
      {mode === 'delete'
        ? <div className="report-tools"><p>Delete this report{scan.photos && ' and its photos'}?</p><button type="button" className="remove" onClick={() => onRemove(scan)}>Delete it</button><button type="button" className="secondary" onClick={() => setMode('')}>Keep it</button></div>
        : <div className="report-tools">{scan.photos && <button type="button" className="secondary" disabled={busy} onClick={() => onOpen(scan)}>Open report</button>}<button type="button" className="text" onClick={() => setMode(mode ? '' : 'name')}>Rename</button><button type="button" className="text" onClick={() => setMode('delete')}>Delete</button></div>}
    </li>
  )
}

const KEEP: [Settings['keep'], string, string][] = [
  ['photos', 'Automatically, with photos', 'Open any report again later. Both photos are stored in your private folder.'],
  ['numbers', 'Automatically, numbers only', 'Follow your progress. No photo leaves your device.'],
  ['ask', 'Only when I press Save', 'Nothing is saved until you decide.'],
]

function SettingsPanel({ account, settings, scans, theme, onTheme, onChange, onDownload, onPhoto, onLeave }: { account: Account; settings: Settings; scans: Scan[]; theme: Theme; onTheme: (theme: Theme) => void; onChange: (part: Partial<Settings>) => Promise<void>; onDownload: () => void; onPhoto: () => void; onLeave: () => void }) {
  const [name, setName] = useState(settings.name)
  const picture = settings.picture ?? scans.find((scan) => scan.photos)?.id
  return (
    <div className="settings">
      <section>
        <div><h2>Name</h2><p>Only you see it.</p></div>
        <form className="row" onSubmit={(event) => { event.preventDefault(); void onChange({ name: name.trim() }) }}>
          <input type="text" maxLength={40} aria-label="Name" autoComplete="nickname" placeholder={account.name} value={name} onChange={(event) => setName(event.target.value)} />
          <button type="submit" className="secondary" disabled={name.trim() === settings.name}>Save name</button>
        </form>
      </section>
      <section>
        <div><h2>Profile picture</h2><p>Only you see it.</p></div>
        <div className="row photo-row"><span className="avatar"><ReportPhoto own={settings.photo} scan={picture} fallback={account.name[0].toUpperCase()} /></span><button type="button" className="secondary" onClick={onPhoto}>Change picture</button></div>
      </section>
      <section>
        <div><h2>Saving reports</h2><p>What happens when a report is finished.</p></div>
        <div className="options" role="radiogroup" aria-label="Saving reports">{KEEP.map(([id, title, text]) => <label key={id}><input type="radio" name="keep" checked={settings.keep === id} onChange={() => void onChange({ keep: id })} /><span><b>{title}</b>{text}</span></label>)}</div>
      </section>
      <section>
        <div><h2>Compare me with</h2><p>Chosen for you when you start a new report.</p></div>
        <div className="segment" role="radiogroup" aria-label="Compare me with">{([['male', 'Men'], ['female', 'Women']] as const).map(([id, label]) => <label key={id}><input type="radio" name="compare" checked={settings.reference === id} onChange={() => void onChange({ reference: id })} />{label}</label>)}</div>
      </section>
      <section>
        <div><h2>Appearance</h2><p>On this device.</p></div>
        <div className="segment" role="radiogroup" aria-label="Appearance">{([['system', 'Same as device'], ['light', 'Light'], ['dark', 'Dark']] as const).map(([id, label]) => <label key={id}><input type="radio" name="appearance" checked={theme === id} onChange={() => onTheme(id)} />{label}</label>)}</div>
      </section>
      <section>
        <div><h2>Your data</h2><p>Every value of every report, as a table for Excel.</p></div>
        <div className="row"><button type="button" className="secondary" disabled={!scans.length} onClick={onDownload}>Download my numbers</button></div>
      </section>
      <section>
        <div><h2>Account</h2><p>Signed in as {account.user?.email}</p></div>
        <div className="row"><button type="button" className="secondary" onClick={() => void account.signOut()}>Sign out</button><button type="button" className="text danger" onClick={onLeave}>Delete my account</button></div>
      </section>
    </div>
  )
}
