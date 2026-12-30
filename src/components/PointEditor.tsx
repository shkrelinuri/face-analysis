import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Measured, Point, Points } from '../face/measure'
import type { PointInfo } from '../face/points'
import type { Box } from '../photo/photo'
import { Mark } from './Viewer'

type Props = {
  url: string
  alt: string
  width: number
  height: number
  /** The part of the photo to show. */
  crop: Box
  points: Points
  info: PointInfo[]
  /** The point in focus. A tap on an empty spot moves it there. */
  selected?: string
  /** Points that were confirmed already. */
  seen: string[]
  /** Draws its lines, so they move along with the points. */
  measurement?: Measured
  /** Drawn thin, to see what hangs on a point. */
  others?: Measured[]
  onChange: (id: string, point: Point) => void
  onSelect: (id: string) => void
}

const LOUPE = 132

export function PointEditor({ url, alt, width, height, crop, points, info, selected, seen, measurement, others = [], onChange, onSelect }: Props) {
  const stage = useRef<SVGSVGElement>(null)
  const grab = useRef<{ id: string; dx: number; dy: number } | null>(null)
  const [held, setHeld] = useState(false)
  const [unit, setUnit] = useState(1)

  // Photo pixels per screen pixel, so points keep their size on any screen.
  useEffect(() => {
    const element = stage.current!
    const observer = new ResizeObserver(() => setUnit(crop[2] / element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [crop])

  const toPhoto = (event: PointerEvent): Point => {
    const box = stage.current!.getBoundingClientRect()
    return { x: crop[0] + ((event.clientX - box.left) / box.width) * crop[2], y: crop[1] + ((event.clientY - box.top) / box.height) * crop[3] }
  }
  const limit = (point: Point) => ({ x: Math.max(crop[0], Math.min(crop[0] + crop[2], point.x)), y: Math.max(crop[1], Math.min(crop[1] + crop[3], point.y)) })

  const start = (event: PointerEvent) => {
    const touch = toPhoto(event)
    // Points can sit close together, so take the nearest one.
    const near = info.filter((item) => points[item.id]).map((item) => ({ id: item.id, point: points[item.id], far: Math.hypot(points[item.id].x - touch.x, points[item.id].y - touch.y) })).sort((a, b) => a.far - b.far)[0]
    if (near && near.far <= 24 * unit) {
      grab.current = { id: near.id, dx: near.point.x - touch.x, dy: near.point.y - touch.y }
      onSelect(near.id)
    } else if (selected) {
      grab.current = { id: selected, dx: 0, dy: 0 }
      onChange(selected, limit(touch))
    } else return
    setHeld(true)
    event.preventDefault()
    stage.current!.setPointerCapture(event.pointerId)
  }
  const move = (event: PointerEvent) => {
    if (!grab.current) return
    const touch = toPhoto(event)
    onChange(grab.current.id, limit({ x: touch.x + grab.current.dx, y: touch.y + grab.current.dy }))
  }
  const end = () => {
    grab.current = null
    setHeld(false)
  }

  const nudge = (event: KeyboardEvent, id: string) => {
    const step = (event.shiftKey ? 10 : 1) * unit
    const [x, y] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key] ?? [0, 0]
    if (!x && !y) return
    event.preventDefault()
    onChange(id, limit({ x: points[id].x + x, y: points[id].y + y }))
  }

  const shown = selected ? points[selected] : undefined
  const zoom = 3 / unit

  return (
    <div className="stage" style={{ aspectRatio: `${crop[2]} / ${crop[3]}`, maxWidth: `calc(var(--photo-height) * ${crop[2] / crop[3]})` }}>
      <svg
        ref={stage}
        className="placing"
        viewBox={crop.join(' ')}
        role="group"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        tabIndex={selected && !points[selected] ? 0 : undefined}
        aria-label={selected && !points[selected] ? 'Press Enter to put the point in the middle, then use the arrow keys.' : alt}
        onKeyDown={(event) => { if (event.key === 'Enter' && selected && !points[selected]) onChange(selected, { x: crop[0] + crop[2] / 2, y: crop[1] + crop[3] / 2 }) }}
      >
        <image href={url} width={width} height={height} />
        <g className="held">
          {others.flatMap((item) => item.lines.map(([from, to]) => <line key={item.id + from + to} className="faint" x1={points[from].x} y1={points[from].y} x2={points[to].x} y2={points[to].y} strokeWidth={unit} />))}
          {measurement && <Mark item={measurement} points={points} unit={unit} />}
        </g>
        {info.filter((item) => points[item.id]).map((item) => {
          const point = points[item.id]
          const current = item.id === selected
          return (
            <g key={item.id}>
              {current && <circle className="halo" cx={point.x} cy={point.y} r={15 * unit} strokeWidth={2 * unit} />}
              <circle className={current ? 'dot current' : seen.includes(item.id) ? 'dot done' : 'dot'} cx={point.x} cy={point.y} r={(current ? 5.5 : 4) * unit} strokeWidth={1.4 * unit} />
              <circle
                className="grab" cx={point.x} cy={point.y} r={16 * unit} strokeWidth={3 * unit}
                tabIndex={0} role="button" aria-label={`Move ${item.label}. Use the arrow keys.`}
                onFocus={() => onSelect(item.id)} onKeyDown={(event) => nudge(event, item.id)}
              />
            </g>
          )
        })}
      </svg>
      {shown && <p className="point-name" aria-hidden="true">{info.find((item) => item.id === selected)?.label}</p>}
      {shown && held && (
        <div
          className={`loupe${shown.x < crop[0] + crop[2] / 2 ? ' right' : ''}`}
          aria-hidden="true"
          style={{
            backgroundImage: `url("${url}")`,
            backgroundSize: `${width * zoom}px ${height * zoom}px`,
            backgroundPosition: `${LOUPE / 2 - shown.x * zoom}px ${LOUPE / 2 - shown.y * zoom}px`,
          }}
        />
      )}
    </div>
  )
}
