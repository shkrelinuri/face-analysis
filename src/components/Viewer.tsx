import type { Measured, Point, Points, View } from '../face/measure'
import type { Box, Photo } from '../photo/photo'

export type Shown = Photo & { crop: Box; points: Points; mesh?: Point[] }

/** A photo with measuring lines, and the value written next to the one in focus. */
export function Viewer({ photo, view, active, group = [], layers }: { photo: Shown; view: View; active?: Measured; group?: Measured[]; layers: Set<string> }) {
  const [left, top, width] = photo.crop
  const unit = width / 420
  const draw = (item: Measured, className: string) => item.lines.map(([from, to]) => {
    const [a, b] = [photo.points[from], photo.points[to]]
    return <line key={item.id + from + to} className={className} x1={a.x} y1={a.y} x2={b.x} y2={b.y} pathLength={1} strokeWidth={(className === 'faint' ? 1.2 : className === 'under' ? 5 : 2.4) * unit} />
  })
  const tag = active && (() => {
    const [from, to] = active.lines[0]
    const [a, b] = [photo.points[from], photo.points[to]]
    const wide = (active.text.length * 11 + 22) * unit
    const x = Math.max(left + wide / 2 + 6 * unit, Math.min(left + width - wide / 2 - 6 * unit, (a.x + b.x) / 2))
    const y = Math.max(top + 24 * unit, (a.y + b.y) / 2 - 24 * unit)
    return <g className="tag"><rect x={x - wide / 2} y={y - 16 * unit} width={wide} height={32 * unit} rx={16 * unit} /><text x={x} y={y + 6.5 * unit} fontSize={19 * unit} textAnchor="middle">{active.text}</text></g>
  })()
  return (
    <svg className="viewer" viewBox={photo.crop.join(' ')} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${view === 'front' ? 'Front' : 'Side'} photo${active ? ` with ${active.label.toLowerCase()} marked` : ' with its points'}`}>
      {layers.has('photo') && <image href={photo.url} width={photo.width} height={photo.height} />}
      {layers.has('mesh') && photo.mesh?.map((point, index) => <circle key={index} className="mesh" cx={point.x} cy={point.y} r={1.1 * unit} />)}
      {layers.has('lines') && group.flatMap((item) => draw(item, 'faint'))}
      {layers.has('points') && Object.entries(photo.points).map(([id, point]) => <circle key={id} className="dot" cx={point.x} cy={point.y} r={2.2 * unit} strokeWidth={0.9 * unit} />)}
      {active && <g key={active.id}>{draw(active, 'under')}{draw(active, 'bold')}{[...new Set(active.lines.flat())].map((id) => <circle key={id} className="dot current" cx={photo.points[id].x} cy={photo.points[id].y} r={4 * unit} strokeWidth={1.2 * unit} />)}{tag}</g>}
    </svg>
  )
}
