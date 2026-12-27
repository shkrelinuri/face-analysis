import { useState } from 'react'
import { GROUPS } from '../face/measure'
import { day, nameOf, signed } from './Scans'
import type { Scan } from './account'

const [W, H, SIDE, TOP] = [640, 300, 78, 34]

/** The overall score over time, and two results next to each other. */
export function Progress({ scans }: { scans: Scan[] }) {
  const old = [...scans].reverse()
  const [from, setFrom] = useState(old[0].id)
  const [to, setTo] = useState(scans[0].id)
  const [a, b] = [scans.find(({ id }) => id === from) ?? old[0], scans.find(({ id }) => id === to) ?? scans[0]]
  const values = old.map((scan) => scan.overall)
  // At least 20 points high, so a change of one or two points does not look like a jump.
  const middle = (Math.max(...values) + Math.min(...values)) / 2
  const half = Math.max(10, (Math.max(...values) - Math.min(...values)) / 2 + 4)
  const [low, high] = [Math.max(0, middle - half), Math.min(100, middle + half)]
  const at = (index: number) => ({ x: SIDE + (index / (old.length - 1)) * (W - SIDE - 34), y: TOP + ((high - values[index]) / (high - low)) * (H - TOP * 2) })
  const every = Math.ceil(old.length / 8)
  const pick = (label: string, value: string, change: (id: string) => void) => <label className="pick">{label} <select value={value} onChange={(event) => change(event.target.value)}>{scans.map((scan) => <option key={scan.id} value={scan.id}>{nameOf(scan)}, {scan.overall}</option>)}</select></label>
  const rows: [string, number | null | undefined, number | null | undefined][] = [['Overall', a.overall, b.overall], ['Front', a.front, b.front], ['Side', a.side, b.side], ...GROUPS.map(({ id, label }): [string, number | undefined, number | undefined] => [label, a.groups[id], b.groups[id]]), ['Skin clearness', a.skin, b.skin], ['Hair', a.hair, b.hair]]

  return (
    <div className="progress">
      <figure>
        <h2>Overall score over time</h2>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Overall score from ${values[0]} on ${day(old[0].created_at)} to ${values[values.length - 1]} on ${day(scans[0].created_at)}`}>
          {[low, middle, high].map((value) => { const y = TOP + ((high - value) / (high - low)) * (H - TOP * 2); return <g key={value}><line className="grid" x1={SIDE - 30} x2={W - 4} y1={y} y2={y} /><text className="tick-text" x={SIDE - 40} y={y + 5} textAnchor="end">{Math.round(value)}</text></g> })}
          <polyline points={old.map((_, index) => `${at(index).x},${at(index).y}`).join(' ')} />
          {old.map((scan, index) => <g key={scan.id}><circle cx={at(index).x} cy={at(index).y} r="7" /><title>{nameOf(scan)}: {scan.overall}</title>{((old.length - 1 - index) % every === 0) && <text x={at(index).x} y={at(index).y - 16} textAnchor="middle">{scan.overall}</text>}</g>)}
        </svg>
        <figcaption><span>{day(old[0].created_at)}</span><span>{day(scans[0].created_at)}</span></figcaption>
      </figure>
      <div>
        <h2>Compare two results</h2>
        <div className="row">{pick('From', a.id, setFrom)}{pick('to', b.id, setTo)}</div>
        {a.reference !== b.reference && <p className="small">One was compared with men and the other with women, so the scores don't match up well.</p>}
        <table>
          <thead><tr><th scope="col">Category</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Change</th></tr></thead>
          <tbody>{rows.map(([label, x, y]) => <tr key={label}><th scope="row">{label}</th><td>{x ?? 'none'}</td><td>{y ?? 'none'}</td><td>{x == null || y == null ? '' : x === y ? '0' : <b className={y > x ? 'up' : 'down'}>{signed(y - x)}</b>}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  )
}
