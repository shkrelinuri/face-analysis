import { useState, type ReactNode } from 'react'
import { CROATIA, SOURCES, type Measured, type Reference, type View } from '../face/measure'
import { pull, scale, type Pillar } from '../face/pillars'
import { FRONT_POINTS, SIDE_POINTS } from '../face/points'
import { level } from './PillarRows'
import { Viewer, type Shown } from './Viewer'

type Order = 'body' | 'far' | 'near'
type Props = {
  pillar: Exclude<Pillar, 'features'>
  items: Measured[]
  photos: Record<View, Shown>
  reference: Reference
  start?: string
  locked: (item: Measured) => boolean
  effect: (item: Measured) => number | undefined
  onPass: () => void
  onFix: (view: View, point: string) => void
  children?: ReactNode
}

export const grade = (score: number) => (score >= 75 ? 'good' : score >= 40 ? 'fair' : 'poor')
export const nameOf = (id: string) => [...FRONT_POINTS, ...SIDE_POINTS].find((item) => item.id === id)!.label.toLowerCase()

function verdict(z: number) {
  const size = Math.abs(z)
  return size < 0.5 ? 'About average' : `${size < 1 ? 'A little' : size < 2 ? 'Clearly' : 'Far'} ${z > 0 ? 'above' : 'below'} average`
}

/** Bell-shaped range with the person's value marked. The filled part holds about two thirds of people. */
function Range({ z }: { z: number }) {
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
export function Explore({ pillar, items, photos, reference, start, locked, effect, onPass, onFix, children }: Props) {
  const first = items.find((item) => item.id === start) ?? items.find((item) => !locked(item)) ?? items[0]
  const [order, setOrder] = useState<Order>('body')
  const [chosen, setChosen] = useState(first?.id)
  const [open, setOpen] = useState<string | null>(start ?? null)
  const [look, setLook] = useState<View>(first?.view ?? 'front')
  const [layers, setLayers] = useState(() => new Set(['photo', 'points']))
  /** The measurement under the mouse or in keyboard focus. */
  const [over, setOver] = useState<Measured>()
  const active = over ?? items.find((item) => item.id === chosen && item.view === look && !locked(item))
  const side = over?.view ?? look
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
    setLook(item.view)
  }
  /** Harmony shows how close a value is to the average. The other two show which way it pulls. */
  const mark = (item: Measured) => {
    if (pillar === 'harmony') return <span className={`mark ${grade(item.score!)}`}>{item.score}%</span>
    const score = scale(pull(pillar, item.id, item.z!, reference) ?? 0)
    return <span className={`mark ${level(score)}`}>{score.toFixed(1)}</span>
  }

  return (
    <div className="details">
      <figure>
        <div className="showing">
          <Viewer photo={photos[side]} view={side} active={active} group={items.filter((item) => item.view === side && !locked(item))} layers={layers} move />
          {active && <figcaption><b>{active.label}</b><span>{active.text}</span>{active.z !== undefined && mark(active)}</figcaption>}
        </div>
        <div className="layers">
          <div className="segment" role="group" aria-label="Photo">
            {(['front', 'side'] as const).map((view) => <button key={view} type="button" aria-pressed={side === view} onClick={() => setLook(view)}>{view === 'front' ? 'Front' : 'Side'}</button>)}
          </div>
          {([['photo', 'Photo'], ['points', 'Points'], ['lines', 'All lines'], ...(side === 'front' ? [['mesh', 'Face mesh']] : [])] as [string, string][]).map(([id, label]) => (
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
                {locked(item) ? <span className="unscored">Full report</span> : item.z === undefined ? <span className="unscored">{item.unsure ? 'Check the point' : item.menOnly ? 'Men only' : 'Not scored'}</span> : <><Range z={item.z} />{mark(item)}</>}
              </button>
              {open === item.id && !locked(item) && (
                <div className="more">
                  <p>{item.explain}</p>
                  {effect(item) !== undefined && <p>It {effect(item)! >= 0 ? 'adds' : 'costs'} {Math.abs(effect(item)!).toFixed(2)} of a point overall, next to an ordinary value.</p>}
                  {item.z !== undefined && <p><b>{verdict(item.z)}.</b> Average {item.average}, and about two thirds of people are between {item.range}.{item.croatia && <> The plain study average in <a href={CROATIA.url}>{CROATIA.label}</a> is {item.croatia}.</>}</p>}
                  {item.unsure && <p>Check the {nameOf(item.unsure)} to get a score. <button type="button" className="text" onClick={() => onFix(item.view, item.unsure!)}>Check it now</button></p>}
                  {item.menOnly && <p>The study behind this only measured men, so it is not scored for women.</p>}
                  {!item.source && <p>No study average fits how this is measured from a photo, so it is only shown.</p>}
                  {item.source && <p>Source: <a href={SOURCES[item.source].url}>{SOURCES[item.source].label}</a>{item.derived ? '. The ratio and its spread are worked out from the lengths in the study.' : '.'} The average and range are adjusted for photos.</p>}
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
