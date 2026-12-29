import { useState } from 'react'
import { GROUPS } from '../face/measure'
import { PILLARS } from '../face/pillars'
import type { Scan } from './account'
import { day, nameOf, signed } from './words'

const [H, SIDE, TOP] = [260, 52, 34]

/** The overall score of every report, from the first to the latest. */
export function Timeline({ scans }: { scans: Scan[] }) {
  // Drawn narrower on a phone, so the numbers stay readable.
  const W = window.innerWidth < 700 ? 400 : 960
  const old = [...scans].reverse()
  const values = old.map((scan) => scan.rating.overall)
  // At least 2 points high, so a small change does not look like a jump.
  const middle = (Math.max(...values) + Math.min(...values)) / 2
  const half = Math.max(1, (Math.max(...values) - Math.min(...values)) / 2 + 0.4)
  const [low, high] = [Math.max(0, middle - half), Math.min(10, middle + half)]
  const at = (index: number) => ({ x: SIDE + (index / (old.length - 1)) * (W - SIDE - 30), y: TOP + ((high - values[index]) / (high - low)) * (H - TOP * 2) })
  const every = Math.ceil(old.length / (W < 700 ? 4 : 8))
  const line = old.map((_, index) => `${at(index).x},${at(index).y}`).join(' ')
  return (
    <figure className="timeline">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Overall score from ${values[0]} on ${day(old[0].created_at)} to ${values[values.length - 1]} on ${day(scans[0].created_at)}`}>
        {[low, middle, high].map((value) => { const y = TOP + ((high - value) / (high - low)) * (H - TOP * 2); return <g key={value}><line className="grid" x1={SIDE - 10} x2={W} y1={y} y2={y} /><text className="tick-text" x={SIDE - 18} y={y + 5} textAnchor="end">{value.toFixed(1)}</text></g> })}
        <polyline points={line} />
        {old.map((scan, index) => <g key={scan.id}><circle cx={at(index).x} cy={at(index).y} r="5.5" /><title>{nameOf(scan)}: {scan.rating.overall.toFixed(1)}</title>{((old.length - 1 - index) % every === 0) && <text x={at(index).x} y={at(index).y - 14} textAnchor="middle">{scan.rating.overall.toFixed(1)}</text>}</g>)}
      </svg>
      <figcaption><span>{day(old[0].created_at)}</span><span>{day(scans[0].created_at)}</span></figcaption>
    </figure>
  )
}

/** Two reports next to each other. */
export function Compare({ scans }: { scans: Scan[] }) {
  const [from, setFrom] = useState(scans[scans.length - 1].id)
  const [to, setTo] = useState(scans[0].id)
  const [a, b] = [scans.find(({ id }) => id === from) ?? scans[scans.length - 1], scans.find(({ id }) => id === to) ?? scans[0]]
  const pick = (label: string, value: string, change: (id: string) => void) => <label className="pick">{label} <select value={value} onChange={(event) => change(event.target.value)}>{scans.map((scan) => <option key={scan.id} value={scan.id}>{nameOf(scan)}, {scan.rating.overall.toFixed(1)}</option>)}</select></label>
  type Row = [label: string, from: number | undefined, to: number | undefined, unit: '' | '%']
  const rows: Row[] = [['Overall', a.rating.overall, b.rating.overall, ''], ...PILLARS.map(({ id, label }): Row => [label, a.rating.pillars[id], b.rating.pillars[id], '']), ['Front harmony', a.rating.views.front, b.rating.views.front, ''], ['Side harmony', a.rating.views.side, b.rating.views.side, ''], ...GROUPS.map(({ id, label }): Row => [label, a.rating.groups[id], b.rating.groups[id], '%'])]
  const show = (value: number | undefined, unit: Row[3]) => (value === undefined ? 'none' : unit ? `${value}%` : value.toFixed(1))
  return (
    <div className="card compare">
      <div className="head-row"><h2>Compare two reports</h2><div className="row">{pick('From', a.id, setFrom)}{pick('to', b.id, setTo)}</div></div>
      {a.reference !== b.reference && <p className="small">One was compared with men and the other with women, so the scores don't match up well.</p>}
      <table>
        <thead><tr><th scope="col">Category</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Change</th></tr></thead>
        <tbody>{rows.map(([label, x, y, unit]) => <tr key={label}><th scope="row">{label}</th><td>{show(x, unit)}</td><td>{show(y, unit)}</td><td>{x === undefined || y === undefined ? '' : x === y ? '0' : <b className={y > x ? 'up' : 'down'}>{signed(y - x, unit)}</b>}</td></tr>)}</tbody>
      </table>
    </div>
  )
}
