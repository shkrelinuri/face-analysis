import type { Scan } from './account'
import { day, nameOf } from './words'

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
