import { Check as CheckIcon, CircleAlert, LoaderCircle, OctagonX } from 'lucide-react'
import type { Photo } from '../types'

const ICONS = { good: CheckIcon, warn: CircleAlert, bad: OctagonX }

function Checks({ title, photo }: { title: string; photo: Photo }) {
  return (
    <div className="check-card">
      <h3>{title}</h3>
      {photo.checking
        ? <p className="check-loading"><LoaderCircle className="spin" size={16} /> Checking the photo. The first time takes a little longer.</p>
        : photo.checks.length > 0
          ? <ul>{photo.checks.map((check) => {
            const Icon = ICONS[check.level]
            return <li key={check.text} className={`check-${check.level}`}><Icon size={16} aria-hidden="true" /><span>{check.text}</span></li>
          })}</ul>
          : <p className="check-loading">Automatic checks aren't available in this browser. You can still continue.</p>}
    </div>
  )
}

/** Feedback that is worked out on the user's device, before any photo is sent. */
export function PhotoResults({ front, side }: { front: Photo | null; side: Photo | null }) {
  if (!front && !side) return null
  const m = front?.measurements
  return (
    <div className="photo-results" aria-live="polite">
      {front && <Checks title="Front photo" photo={front} />}
      {side && <Checks title="Profile photo" photo={side} />}
      {m && (
        <div className="check-card measure-card">
          <h3>Your measurements</h3>
          <dl>
            <div><dt>Left and right sides match</dt><dd>{m.symmetry.toFixed(1)}%</dd></div>
            <div><dt>Brow to nose, nose to chin</dt><dd>{Math.round(m.middleShare)}% / {100 - Math.round(m.middleShare)}%</dd></div>
            <div><dt>Space between the eyes</dt><dd>{m.eyeSpacing.toFixed(2)} eye widths</dd></div>
            <div><dt>Face length to width</dt><dd>{m.lengthRatio.toFixed(2)} to 1</dd></div>
          </dl>
          <p>Estimates from one photo. They change with the lens, the angle and your expression. Every face is a little uneven, and there is no "right" number.</p>
        </div>
      )}
      <p className="on-device">These checks run on your device. Nothing has been sent.</p>
    </div>
  )
}
