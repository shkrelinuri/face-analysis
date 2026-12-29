import { useEffect, useState } from 'react'
import type { Point, Points, View } from '../face/measure'
import type { PointInfo } from '../face/points'
import type { Box, Photo } from '../photo/photo'
import { PointEditor } from './PointEditor'

type Props = {
  view: View
  photo: Photo & { crop: Box; points: Points }
  info: PointInfo[]
  hidden: string[]
  seen: string[]
  onSeen: (ids: string[]) => void
  /** The point to start with, when a report asked to check it. */
  focus?: string
  sample?: { url: string; points: Points; width: number; height: number }
  warnings: string[]
  next: string
  onChange: (id: string, point: Point) => void
  onHidden: (id: string, hidden: boolean) => void
  onReset: () => void
  onFlip?: () => void
  problem: string
  onNext: () => void
  onBack: () => void
}

/** A close look at one point. `size` is the width of the piece that is shown. */
function Close({ label, name, photo, point, size }: { label: string; name: string; photo: Photo; point: Point; size: number }) {
  return (
    <figure>
      <svg viewBox={`${point.x - size / 2} ${point.y - size / 2} ${size} ${size}`} role="img" aria-label={name}>
        <image href={photo.url} width={photo.width} height={photo.height} />
        <circle cx={point.x} cy={point.y} r={size / 24} strokeWidth={size / 65} />
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  )
}

/** One photo with its points. The main button walks through all of them, one by one. */
export function PointStep({ view, photo, info, hidden, seen, onSeen, focus, sample, warnings, next, onChange, onHidden, onReset, onFlip, problem, onNext, onBack }: Props) {
  const left = info.filter(({ id }) => !seen.includes(id))
  const [selected, setSelected] = useState<string | undefined>(focus ?? left[0]?.id)
  const place = info.findIndex(({ id }) => id === selected)
  const item = info[place]
  const missing = info.some(({ id }) => !photo.points[id])
  const own = selected ? photo.points[selected] : undefined
  const example = selected ? sample?.points[selected] : undefined
  const checked = info.length - left.length

  const confirm = () => {
    if (!item) { onNext(); return }
    if (!own) return
    if (!seen.includes(item.id)) onSeen([item.id])
    // The next one that is still open, starting after this one.
    const open = [...info.slice(place + 1), ...info.slice(0, place)].find(({ id }) => !seen.includes(id))
    setSelected(open?.id)
  }
  // Enter confirms the point, unless a button or a box is in focus.
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const { target } = event
      if (event.key !== 'Enter' || event.repeat || event.defaultPrevented || (target instanceof Element && target.closest('button, a, input, select, .placing[tabindex]'))) return
      event.preventDefault()
      confirm()
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  })

  return (
    <section className="points">
      <PointEditor url={photo.url} alt={`Your ${view} photo with ${info.length} points`} width={photo.width} height={photo.height} crop={photo.crop} points={photo.points}
        info={info} selected={selected} seen={seen} onChange={onChange} onSelect={setSelected} />
      <div className="panel">
        <h1>{view === 'front' ? 'Check the front points' : 'Check the side points'}</h1>
        <p className="lead">{missing ? 'The outline of this photo could not be read, so place the points yourself. It takes about a minute.' : `All ${info.length} points were placed for you. Every measurement depends on them.`}</p>
        {!missing && <p className="remind">Check that every point is in the right place, and drag any that is off.</p>}
        <div className="walk">
          <p><b>{item ? `Point ${place + 1} of ${info.length}` : `All ${info.length} points checked`}</b><span>{item ? `${checked} checked` : ''}</span></p>
          <progress max={info.length} value={checked} aria-label="Points checked" />
        </div>
        <div className="focus" aria-live="polite">
          {item && (
            <div className="closeups">
              {own && <Close label="Yours" name={`${item.label} on your photo`} photo={photo} point={own} size={photo.crop[2] * 0.26} />}
              {example && sample && <Close label="Example" name={`Where the ${item.label.toLowerCase()} goes`} photo={sample} point={example} size={sample.width * 0.26} />}
            </div>
          )}
          <div>
            <h2>{item ? item.label : 'Ready to go on'}</h2>
            <p>{item ? `${item.help || 'Drag it to the exact spot'}.` : 'Tap any point to look at it again.'}</p>
            {item && !missing && <label className="tick-row"><input type="checkbox" checked={hidden.includes(item.id)} onChange={(event) => onHidden(item.id, event.target.checked)} />I can't see this spot</label>}
          </div>
        </div>
        {warnings.length > 0 && <ul className="notes">{warnings.map((note) => <li key={note}>{note}</li>)}</ul>}
        <div className="row tools">
          {place !== 0 && <button type="button" className="text" onClick={() => setSelected(info[item ? place - 1 : info.length - 1].id)}>Previous point</button>}
          {!missing && left.length > 0 && <button type="button" className="text" onClick={() => { onSeen(left.map(({ id }) => id)); setSelected(undefined) }}>The rest are right</button>}
          {!missing && <button type="button" className="text" onClick={onReset}>Undo my changes</button>}
          {onFlip && <button type="button" className="text" onClick={onFlip}>The face looks the other way</button>}
        </div>
        {problem && <p className="notice" role="alert">{problem}</p>}
        <div className="row dock">
          <button type="button" className="primary" disabled={Boolean(item) && !own} onClick={confirm}>{!item ? next : left.length === 1 && left[0].id === item.id ? 'This is right' : 'This is right, next point'}</button>
          <button type="button" className="text" onClick={onBack}>Back</button>
        </div>
      </div>
    </section>
  )
}
