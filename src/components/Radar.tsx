import { GROUPS, type Group } from '../face/measure'

export const radarPoint = (index: number, share: number, radius: number): [number, number] => {
  const angle = (index / GROUPS.length) * 2 * Math.PI - Math.PI / 2
  return [Math.cos(angle) * radius * share, Math.sin(angle) * radius * share]
}
const ring = (share: number) => GROUPS.map((_, index) => radarPoint(index, share, 100).join(',')).join(' ')

/** The category scores as one shape. The dashed ring is where a typical face lands. */
export function Radar({ groups, chosen, onChoose }: { groups: Partial<Record<Group, number>>; chosen?: Group; onChoose: (group: Group) => void }) {
  return (
    <svg className="radar" viewBox="-204 -138 408 276" role="group" aria-label="Harmony by category">
      {[0.25, 0.5, 0.75, 1].map((share) => <polygon key={share} className="ring" points={ring(share)} />)}
      {GROUPS.map((_, index) => { const [x, y] = radarPoint(index, 1, 100); return <line key={index} className="ring" x2={x} y2={y} /> })}
      <polygon className="typical" points={ring(0.77)} />
      <polygon className="shape" points={GROUPS.map(({ id }, index) => radarPoint(index, (groups[id] ?? 0) / 100, 100).join(',')).join(' ')} />
      {GROUPS.map(({ id, label }, index) => {
        const [x, y] = radarPoint(index, index ? 1.1 : 1.17, 100)
        const anchor = Math.abs(x) < 12 ? 'middle' : x > 0 ? 'start' : 'end'
        const [dx, dy] = radarPoint(index, (groups[id] ?? 0) / 100, 100)
        return (
          <g key={id} role="button" tabIndex={0} aria-pressed={chosen === id} className="axis" onClick={() => onChoose(id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onChoose(id) } }}>
            <circle className="corner-dot" cx={dx} cy={dy} r="4" />
            <rect x={anchor === 'middle' ? x - 48 : anchor === 'start' ? x - 6 : x - 90} y={y - 22} width="96" height="38" fill="transparent" />
            <text x={x} y={y - 6} textAnchor={anchor}>{label}</text>
            <text className="number" x={x} y={y + 11} textAnchor={anchor}>{groups[id] === undefined ? 'n/a' : `${groups[id]}%`}</text>
          </g>
        )
      })}
    </svg>
  )
}
