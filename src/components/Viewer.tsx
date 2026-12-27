import type { Measured, Point, Points, View } from '../face/measure'
import type { Box, Photo } from '../photo/photo'

export type Shown = Photo & { crop: Box; points: Points; mesh?: Point[] }

/** One measurement on a photo: its lines, its points and its value in a tag. `unit` is the size of one screen pixel. */
export function Mark({ item, points, unit, box }: { item: Measured; points: Points; unit: number; /** Keeps the tag inside. Without it there is no tag. */ box?: Box }) {
  const line = (className: string, thick: number) => item.lines.map(([from, to]) => <line key={className + from + to} className={className} x1={points[from].x} y1={points[from].y} x2={points[to].x} y2={points[to].y} pathLength={1} strokeWidth={thick * unit} />)
  const [a, b] = item.lines[0].map((id) => points[id])
  const [left, top, width] = box ?? [0, 0, 0]
  const wide = (item.text.length * 11 + 22) * unit
  const x = Math.max(left + wide / 2 + 6 * unit, Math.min(left + width - wide / 2 - 6 * unit, (a.x + b.x) / 2))
  const y = Math.max(top + 24 * unit, (a.y + b.y) / 2 - 24 * unit)
  return (
    <g key={item.id}>
      {line('under', 5)}{line('bold', 2.4)}
      {[...new Set(item.lines.flat())].map((id) => <circle key={id} className="dot current" cx={points[id].x} cy={points[id].y} r={4 * unit} strokeWidth={1.2 * unit} />)}
      {box && <g className="tag"><rect x={x - wide / 2} y={y - 16 * unit} width={wide} height={32 * unit} rx={4 * unit} /><text x={x} y={y + 6.5 * unit} fontSize={19 * unit} textAnchor="middle">{item.text}</text></g>}
    </g>
  )
}

/** Moves in on small features, so their lines can be seen. Large ones show the whole photo. */
function closeUp(item: Measured, points: Points, [left, top, width, height]: Box) {
  const used = item.lines.flat().map((id) => points[id])
  const [xs, ys] = [used.map(({ x }) => x), used.map(({ y }) => y)]
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const zoom = Math.max(1, Math.min(2.2, width / ((x2 - x1) * 2 || 1), height / ((y2 - y1) * 2.4 || 1)))
  const place = (middle: number, start: number, size: number) => Math.max(start, Math.min(start + size - size / zoom, middle - size / zoom / 2))
  return { zoom, x: place((x1 + x2) / 2, left, width), y: place((y1 + y2) / 2, top, height) }
}

/** A photo with measuring lines, and the value written next to the one in focus. */
export function Viewer({ photo, view, active, group = [], layers, move = false }: { photo: Shown; view: View; active?: Measured; group?: Measured[]; layers: Set<string>; /** Move in on the measurement in focus. */ move?: boolean }) {
  const spot = move && active ? closeUp(active, photo.points, photo.crop) : { zoom: 1, x: photo.crop[0], y: photo.crop[1] }
  const unit = photo.crop[2] / 420 / spot.zoom
  const seen: Box = [spot.x, spot.y, photo.crop[2] / spot.zoom, photo.crop[3] / spot.zoom]
  const faint = (item: Measured) => item.lines.map(([from, to]) => <line key={item.id + from + to} className="faint" x1={photo.points[from].x} y1={photo.points[from].y} x2={photo.points[to].x} y2={photo.points[to].y} strokeWidth={1.2 * unit} />)
  return (
    <svg className="viewer" viewBox={photo.crop.join(' ')} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${view === 'front' ? 'Front' : 'Side'} photo${active ? ` with ${active.label.toLowerCase()} marked` : ' with its points'}`}>
      <g className="moving" style={{ transform: `translate(${photo.crop[0] - spot.x * spot.zoom}px, ${photo.crop[1] - spot.y * spot.zoom}px) scale(${spot.zoom})` }}>
      {layers.has('photo') && <image href={photo.url} width={photo.width} height={photo.height} />}
      {layers.has('mesh') && photo.mesh?.map((point, index) => <circle key={index} className="mesh" cx={point.x} cy={point.y} r={1.1 * unit} />)}
      {layers.has('lines') && group.flatMap(faint)}
      {layers.has('points') && Object.entries(photo.points).map(([id, point]) => <circle key={id} className="dot" cx={point.x} cy={point.y} r={2.2 * unit} strokeWidth={0.9 * unit} />)}
      {move && active && <rect className="dim" x={photo.crop[0]} y={photo.crop[1]} width={photo.crop[2]} height={photo.crop[3]} />}
      {active && <Mark key={active.id} item={active} points={photo.points} unit={unit} box={seen} />}
      </g>
    </svg>
  )
}
