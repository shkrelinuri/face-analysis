import { useRef, useState, type ReactNode } from 'react'
import { SOURCES, type Measured, type Point, type Reference, type View } from '../face/measure'
import { closeness, pull, scale, typical, type Pillar } from '../face/pillars'
import { FRONT_POINTS, SIDE_POINTS } from '../face/points'
import { level } from './PillarRows'
import { PointEditor } from './PointEditor'
import { Viewer, type Shown } from './Viewer'

const INFO = { front: FRONT_POINTS, side: SIDE_POINTS }

type Order = 'body' | 'far' | 'near'
type Props = {
  pillar: Exclude<Pillar, 'features'>
  items: Measured[]
  photos: Record<View, Shown>
  reference: Reference
  start?: string
  /** The photo that is shown. The list only holds what was measured on it. */
  view: View
  views: View[]
  onView: (view: View) => void
  /** What to watch while points are moved. */
  scores: [string, number | undefined][]
  onMove: (view: View, id: string, point: Point) => void
  onReset: (view: View) => void
  locked: (item: Measured) => boolean
  effect: (item: Measured) => number | undefined
  onPass: () => void
  onFix: (view: View, point: string) => void
  children?: ReactNode
}

export const grade = (score: number) => (score >= 75 ? 'good' : score >= 40 ? 'fair' : 'poor')
export const nameOf = (id: string) => [...FRONT_POINTS, ...SIDE_POINTS].find((item) => item.id === id)!.label.toLowerCase()

export function verdict(z: number) {
  const size = Math.abs(z)
  return size < 0.5 ? 'About average' : `${size < 1 ? 'A little' : size < 2 ? 'Clearly' : 'Far'} ${z > 0 ? 'above' : 'below'} average`
}

/** Bell-shaped range with the person's value marked. The filled part holds about two thirds of people. */
export function Range({ z }: { z: number }) {
  const at = 60 + Math.max(-3, Math.min(3, z)) * 19
  return (
    <svg className="range" viewBox="0 0 120 26" aria-hidden="true">
      <path className="tails" d="M2 23C24 23 34 20 41 13C48 5 54 3 60 3S72 5 79 13C86 20 96 23 118 23Z" />
      <path className="middle" d="M41 13C48 5 54 3 60 3S72 5 79 13V23H41Z" />
      <line x1={at} x2={at} y1="0" y2="26" />
    </svg>
  )
}

/** The photo with its lines, next to a list of measurements. */
export function Explore({ pillar, items, photos, reference, start, view, views, scores, locked, effect, onPass, onFix, onView, onMove, onReset, children }: Props) {
  const [order, setOrder] = useState<Order>('body')
  const [chosen, setChosen] = useState(start)
  const [open, setOpen] = useState<string | null>(start ?? null)
  const [layers, setLayers] = useState(() => new Set(['photo', 'lines']))
  const [moving, setMoving] = useState(false)
  const [held, setHeld] = useState<string>()
  const figure = useRef<HTMLElement>(null)
  /** The measurement under the mouse or in keyboard focus. */
  const [over, setOver] = useState<Measured>()
  const active = over ?? items.find((item) => item.id === chosen && item.view === view && !locked(item))
  const shown = order === 'body' ? items : [...items].sort((a, b) => {
    const [x, y] = [a, b].map((item) => (item.z === undefined ? (order === 'far' ? -1 : 99) : Math.abs(item.z)))
    return order === 'far' ? y - x : x - y
  })
  const toggle = (layer: string) => setLayers((value) => { const next = new Set(value); if (!next.delete(layer)) next.add(layer); return next })
  const choose = (item: Measured) => {
    if (locked(item)) { onPass(); return }
    setOver(undefined)
    setChosen(item.id)
    setOpen(open === item.id ? null : item.id)
  }
  /** Harmony shows how close a value is to the average. The other two show which way it pulls. */
  const mark = (item: Measured) => {
    if (pillar === 'harmony') { const match = Math.round(closeness(item, reference)); return <span className={`mark ${grade(match)}`}>{match}%</span> }
    const score = (pillar === 'dimorphism' ? typical : scale)(pull(pillar, item.id, item.z!, reference) ?? 0)
    return <span className={`mark ${level(score)}`}>{score.toFixed(1)}</span>
  }

  return (
    <div className="details">
      <figure ref={figure} className={moving ? 'moving' : undefined}>
        {moving ? (
          <>
            <PointEditor url={photos[view].url} alt={`Your ${view} photo with its points`} width={photos[view].width} height={photos[view].height} crop={photos[view].crop} points={photos[view].points}
              info={INFO[view]} selected={held} seen={[]} measurement={active} others={items.filter((item) => !locked(item))} onSelect={setHeld} onChange={(id, point) => onMove(view, id, point)} />
            <p className="live" aria-live="polite">{scores.map(([name, value]) => <span key={name}>{name} <b>{value?.toFixed(1) ?? 'n/a'}</b></span>)}</p>
            <p className="small">Drag any point. The scores change right away.</p>
          </>
        ) : (
          <div className="showing">
            <Viewer photo={photos[view]} view={view} active={active} group={items.filter((item) => !locked(item))} layers={layers} move />
            {active && <figcaption><b>{active.label}</b><span>{active.text}</span>{active.z !== undefined && mark(active)}</figcaption>}
          </div>
        )}
        <div className="layers">
          <div className="segment" role="group" aria-label="Photo">
            {(['front', 'side'] as const).map((id) => <button key={id} type="button" aria-pressed={view === id} disabled={!views.includes(id)} onClick={() => { setHeld(undefined); onView(id) }}>{id === 'front' ? 'Front' : 'Side'}</button>)}
          </div>
          <button type="button" className={moving ? 'primary small-button' : 'secondary small-button'} onClick={() => { setMoving(!moving); setHeld(active?.lines[0][0]); if (!moving) window.requestAnimationFrame(() => figure.current?.scrollIntoView({ block: 'start' })) }}>{moving ? 'Done' : 'Move points'}</button>
          {moving && <button type="button" className="text" onClick={() => onReset(view)}>Undo my changes</button>}
          {!moving && ([['photo', 'Photo'], ['points', 'Points'], ['lines', 'All lines'], ...(view === 'front' ? [['mesh', 'Face mesh']] : [])] as [string, string][]).map(([id, label]) => (
            <label key={id}><input type="checkbox" checked={layers.has(id)} onChange={() => toggle(id)} />{label}</label>
          ))}
        </div>
      </figure>
      <div>
        <div className="controls">
          <label className="pick">Sort <select value={order} onChange={(event) => setOrder(event.target.value as Order)}><option value="body">by face part</option><option value="far">furthest from average</option><option value="near">closest to average</option></select></label>
          {children}
        </div>
        <p className="small legend">{pillar === 'harmony' ? 'The last number is the match with the average. 100% is exactly average.' : '5.0 is average. Higher is ' + (pillar === 'angularity' ? 'sharper.' : `more typical of ${reference === 'male' ? 'men' : 'women'}.`)}</p>
        <ul className="measures">
          {shown.map((item) => (
            <li key={item.id} className={locked(item) ? 'locked' : item.id === chosen ? 'chosen' : undefined}>
              <button type="button" aria-expanded={open === item.id} onPointerEnter={(event) => { if (event.pointerType === 'mouse' && !locked(item)) setOver(item) }} onPointerLeave={() => setOver(undefined)} onClick={() => choose(item)}>
                <span className="name">{item.label}</span>
                <span className="value">{locked(item) ? '' : item.text}</span>
                {locked(item) ? <span className="unscored">Full report</span> : item.z === undefined ? <span className="unscored">{item.unsure ? 'Check the point' : 'Not scored'}</span> : <><Range z={item.z} />{mark(item)}</>}
              </button>
              {open === item.id && !locked(item) && (
                <div className="more">
                  <p>{item.explain}</p>
                  {effect(item) !== undefined && <p>It {effect(item)! >= 0 ? 'adds' : 'costs'} {Math.abs(effect(item)!).toFixed(2)} of a point overall, next to an ordinary value.</p>}
                  {item.z !== undefined && <p><b>{verdict(item.z)}.</b> Average {item.average}, and about two thirds of people are between {item.range}.</p>}
                  {item.unsure && <p>Check the {nameOf(item.unsure)} to get a score. <button type="button" className="text" onClick={() => onFix(item.view, item.unsure!)}>Check it now</button></p>}
                  {!item.source && <p>This says the same as another value or is hard to read from a photo, so it is only shown.</p>}
                  {item.source && <p>Source: <a href={SOURCES[item.source].url}>{SOURCES[item.source].label}</a>.</p>}
                  {item.wobble && <p>Repeated readings of this photo differ by about {item.wobble}.</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
