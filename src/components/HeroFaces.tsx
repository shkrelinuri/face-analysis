import { useId } from 'react'
import type { Measured, Point, Points, Reference, View } from '../face/measure'
import type { Box } from '../photo/photo'
import { Mark, type Shown } from './Viewer'

export type Faces = Record<Reference, Record<View, Shown>>

/** Brow and chin of all four photos sit on these heights, so the lines run through both pictures. */
const [BROW, CHIN] = [475, 1066]
const TILES: Record<View, Box> = { front: [0, 97, 760, 1068], side: [784, 0, 1130, 1165] }
const WHO: Reference[] = ['male', 'female']

/** Puts a photo at the right size and place, and moves its points along. */
function place({ points }: Shown, view: View) {
  const scale = (CHIN - BROW) / ((view === 'front' ? points.chin : points.menton).y - points.glabella.y)
  const [left, , width] = TILES[view]
  const x = view === 'front' ? left + width / 2 - points.glabella.x * scale : left + 72 - points.noseTip.x * scale
  const y = BROW - points.glabella.y * scale
  const placed: Points = Object.fromEntries(Object.entries(points).map(([id, point]: [string, Point]) => [id, { x: point.x * scale + x, y: point.y * scale + y }]))
  return { placed, transform: `translate(${x} ${y}) scale(${scale})` }
}

/** A man or a woman from the front and the side, with the measurements drawn on top. */
export function HeroFaces({ faces, who, active }: { faces: Faces; who: Reference; active: Record<View, Measured | undefined> }) {
  const id = useId()
  return (
    <svg className="hero-drawing" viewBox="0 0 1914 1165" role="img" aria-label={`The same ${who === 'male' ? 'man' : 'woman'} from the front and the side, with measuring lines`}>
      {(['front', 'side'] as const).map((view) => {
        const [x, y, width, height] = TILES[view]
        const item = active[view]
        return (
          <g key={view} clipPath={`url(#${id + view})`}>
            <clipPath id={id + view}><rect x={x} y={y} width={width} height={height} rx="34" /></clipPath>
            {WHO.map((one) => { const photo = faces[one][view]; return <image key={one} className={one === who ? 'hero-photo picked' : 'hero-photo'} href={photo.url} width={photo.width} height={photo.height} transform={place(photo, view).transform} /> })}
            {[BROW, place(faces[who][view], view).placed.noseBase.y, CHIN].map((level, index) => <line key={index} className="level" x1={x} x2={x + width} y1={level} y2={level} />)}
            {item && <Mark key={who + item.id} item={item} points={place(faces[who][view], view).placed} unit={2.3} />}
          </g>
        )
      })}
    </svg>
  )
}
