import { useId } from 'react'
import type { Shown } from './Viewer'

/** Each half of the face mirrored onto the other side, next to the real photo. */
export function Halves({ photo, asymmetry }: { photo: Shown; asymmetry: number }) {
  const id = useId()
  const { points, url, width, height } = photo
  const [, top, wide, tall] = photo.crop
  // The middle line runs from between the brows to the nose base. The chin and mouth can be off to one side.
  const [high, low] = [points.glabella, points.noseBase]
  const turn = (Math.atan2(low.x - high.x, low.y - high.y) * 180) / Math.PI
  const middle = high.x
  const size = Math.min(wide, tall * 0.8)
  const view = [middle - size / 2, top, size, size * 1.25].join(' ')
  const picture = <image href={url} width={width} height={height} transform={`rotate(${turn} ${high.x} ${high.y})`} />
  const flip = `matrix(-1 0 0 1 ${2 * middle} 0)`
  const half = (side: 'left' | 'right') => (
    <>
      <clipPath id={id + side}><rect x={side === 'left' ? middle - size : middle - width / 900} y={top - tall} width={size + width / 900} height={tall * 4} /></clipPath>
      <g clipPath={`url(#${id + side})`}>{picture}</g>
      <g transform={flip}><g clipPath={`url(#${id + side})`}>{picture}</g></g>
    </>
  )
  return (
    <section className="halves">
      <h2>Each half, mirrored</h2>
      <p className="small">The left and right half of the photo, each made into a whole face. The more they differ from each other, the less even the face is. This photo has a left-right difference of {asymmetry.toFixed(1)}%. Light from one side and a turned head make it look bigger.</p>
      <div>
        <figure><svg viewBox={view} role="img" aria-label="Left half of the photo, mirrored">{half('left')}</svg><figcaption>Left half twice</figcaption></figure>
        <figure><svg viewBox={view} role="img" aria-label="The photo as it is">{picture}</svg><figcaption>The photo</figcaption></figure>
        <figure><svg viewBox={view} role="img" aria-label="Right half of the photo, mirrored">{half('right')}</svg><figcaption>Right half twice</figcaption></figure>
      </div>
    </section>
  )
}
