import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Point, Points } from '../face/measure'
import type { PointInfo } from '../face/points'
import type { Box } from '../photo/photo'

type Props = {
  url: string
  alt: string
  width: number
  height: number
  /** The part of the photo to show. */
  crop: Box
  points: Points
  info: PointInfo[]
  /** The point the next tap places. Without it, existing points can be moved. */
  placing?: PointInfo
  onChange: (id: string, point: Point) => void
  onActive?: (id: string | null) => void
}

const LOUPE = 132

export function PointEditor({ url, alt, width, height, crop, points, info, placing, onChange, onActive }: Props) {
  const stage = useRef<SVGSVGElement>(null)
  const grab = useRef<{ id: string; dx: number; dy: number } | null>(null)
  const [active, setActive] = useState<string | null>(null)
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
  const select = (id: string | null) => { setActive(id); onActive?.(id) }

  const start = (event: PointerEvent) => {
    const touch = toPhoto(event)
    if (placing) {
      grab.current = { id: placing.id, dx: 0, dy: 0 }
      onChange(placing.id, limit(touch))
      select(placing.id)
    } else {
      // Points can sit close together, so take the nearest one.
      const [id, point] = info.filter((item) => points[item.id]).map((item): [string, Point] => [item.id, points[item.id]]).reduce((near, item) => (
        Math.hypot(item[1].x - touch.x, item[1].y - touch.y) < Math.hypot(near[1].x - touch.x, near[1].y - touch.y) ? item : near
      ))
      if (Math.hypot(point.x - touch.x, point.y - touch.y) > 26 * unit) return
      grab.current = { id, dx: point.x - touch.x, dy: point.y - touch.y }
      select(id)
    }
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
    select(null)
  }

  const nudge = (event: KeyboardEvent, id: string) => {
    const step = (event.shiftKey ? 10 : 1) * unit
    const [x, y] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key] ?? [0, 0]
    if (!x && !y) return
    event.preventDefault()
    onChange(id, limit({ x: points[id].x + x, y: points[id].y + y }))
  }

  const shown = active ? points[active] : undefined
  const zoom = 3 / unit

  return (
    <div className="stage" style={{ aspectRatio: `${crop[2]} / ${crop[3]}`, maxWidth: `calc(var(--photo-height) * ${crop[2] / crop[3]})` }}>
      <svg
        ref={stage}
        className={placing ? 'placing' : undefined}
        viewBox={crop.join(' ')}
        role="group"
        onPointerDown={placing ? start : undefined}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        tabIndex={placing ? 0 : undefined}
        aria-label={placing ? `Place ${placing.label}. Press Enter to put it in the middle, then use the arrow keys.` : alt}
        onKeyDown={placing ? (event) => {
          if (event.key === 'Enter' && !points[placing.id]) onChange(placing.id, { x: crop[0] + crop[2] / 2, y: crop[1] + crop[3] / 2 })
          else if (points[placing.id]) nudge(event, placing.id)
        } : undefined}
      >
        <image href={url} width={width} height={height} />
        {info.filter((item) => points[item.id]).map((item) => {
          const point = points[item.id]
          const current = item.id === active || item.id === placing?.id
          return (
            <g key={item.id}>
              <circle className={current ? 'dot current' : placing ? 'dot quiet' : 'dot'} cx={point.x} cy={point.y} r={(current ? 6 : 4.5) * unit} strokeWidth={1.5 * unit} />
              {!placing && (
                <circle
                  className="grab" cx={point.x} cy={point.y} r={20 * unit} strokeWidth={3 * unit}
                  tabIndex={0} role="button" aria-label={`Move ${item.label}. Use the arrow keys.`}
                  onPointerDown={start} onFocus={() => onActive?.(item.id)} onKeyDown={(event) => nudge(event, item.id)}
                />
              )}
            </g>
          )
        })}
      </svg>
      {shown && !placing && <p className="point-name" aria-hidden="true">{info.find((item) => item.id === active)?.label}</p>}
      {shown && (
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
