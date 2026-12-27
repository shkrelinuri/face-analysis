import { useState } from 'react'
import type { Point, Points, View } from '../face/measure'
import type { PointInfo } from '../face/points'
import type { Box, Photo } from '../photo/photo'
import { PointEditor } from './PointEditor'

type Props = {
  view: View
  photo: Photo & { crop: Box; points: Points }
  info: PointInfo[]
  /** Points to look at one by one before going on. */
  check: string[]
  hidden: string[]
  seen: string[]
  onSeen: (id: string) => void
  sample: { url: string; points: Points | null; width: number; height: number }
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

/** One photo with its points. The main button walks through the uncertain ones, then goes on. */
export function PointStep({ view, photo, info, check, hidden, seen, onSeen, sample, warnings, next, onChange, onHidden, onReset, onFlip, problem, onNext, onBack }: Props) {
  const [selected, setSelected] = useState<string | undefined>(check.find((id) => !seen.includes(id)))
  const [every, setEvery] = useState(view === 'side')
  const item = info.find(({ id }) => id === selected)
  const left = check.filter((id) => !seen.includes(id))
  const placed = selected ? Boolean(photo.points[selected]) : true
  const checking = Boolean(selected && left.includes(selected))
  const example = selected ? sample.points?.[selected] : undefined
  const missing = info.some(({ id }) => !photo.points[id])

  const goOn = () => {
    if (!left.length) { onNext(); return }
    if (!checking) { setSelected(left[0]); return }
    onSeen(selected!)
    setSelected(left.find((id) => id !== selected))
  }
  const shown = info.filter(({ id, main }) => every || main || check.includes(id) || id === selected)

  return (
    <section className="points">
      <PointEditor url={photo.url} alt={`Your ${view} photo with ${info.length} points`} width={photo.width} height={photo.height} crop={photo.crop} points={photo.points}
        info={shown} selected={selected} onChange={onChange} onSelect={setSelected} />
      <div className="panel">
        <h1>{view === 'front' ? 'Check the front points' : 'Check the side points'}</h1>
        <p className="lead">{missing ? 'The outline of this photo could not be read, so place the points yourself. It takes about a minute.' : 'The points were placed for you. Drag any that are off. Every measurement depends on them.'}</p>
        <div className="focus" aria-live="polite">
          {example && <svg viewBox={`${example.x - 130} ${example.y - 130} 260 260`} role="img" aria-label="Example of where the point goes"><image href={sample.url} width={sample.width} height={sample.height} /><circle cx={example.x} cy={example.y} r="12" /></svg>}
          <div>
            <h2>{item ? item.label : 'All points checked'}</h2>
            <p>{item ? `${item.help || 'Drag it to the exact spot'}.` : 'Touch any point to see its name, or go on.'}</p>
            {item && !missing && <label className="tick-row"><input type="checkbox" checked={hidden.includes(item.id)} onChange={(event) => onHidden(item.id, event.target.checked)} />I can't see this spot</label>}
          </div>
        </div>
        {check.length > 0 && (
          <ol className="checks">
            {check.map((id) => <li key={id}><button type="button" aria-pressed={id === selected} className={seen.includes(id) ? 'done' : undefined} onClick={() => setSelected(id)}>{info.find((point) => point.id === id)!.label}</button></li>)}
          </ol>
        )}
        {warnings.length > 0 && <ul className="notes">{warnings.map((note) => <li key={note}>{note}</li>)}</ul>}
        <div className="row tools">
          {view === 'front' && <label className="tick-row"><input type="checkbox" checked={every} onChange={(event) => setEvery(event.target.checked)} />Show all {info.length} points</label>}
          {!missing && <button type="button" className="text" onClick={onReset}>Undo my changes</button>}
          {onFlip && <button type="button" className="text" onClick={onFlip}>The face looks the other way</button>}
        </div>
        {problem && <p className="notice" role="alert">{problem}</p>}
        <div className="row dock">
          <button type="button" className="primary" disabled={checking && !placed} onClick={goOn}>{!left.length ? next : checking ? (left.length > 1 ? `This is right, next point` : 'This is right') : `Check ${left.length} more ${left.length === 1 ? 'point' : 'points'}`}</button>
          <button type="button" className="text" onClick={onBack}>Back</button>
        </div>
      </div>
    </section>
  )
}
