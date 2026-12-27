import type { Measured, Point, Points, View } from '../face/measure'
import type { Box } from '../photo/photo'
import { Mark, type Shown } from './Viewer'

const BOX: Box = [175, 88, 1215, 762]
const [FRONT, SIDE] = ['./samples/front-cut.webp', './samples/side-cut.webp']

/** The sample from the front and the side on one drawing, scaled so brows and chin sit on the same lines. */
export function HeroFaces({ sample, active }: { sample: Record<View, Shown>; active: Record<View, Measured | undefined> }) {
  const [front, side] = [sample.front.points, sample.side.points]
  const scale = (front.chin.y - front.glabella.y) / (side.menton.y - side.glabella.y)
  const move = { x: 694 - side.noseTip.x * scale, y: front.glabella.y - side.glabella.y * scale }
  const placed: Points = Object.fromEntries(Object.entries(side).map(([id, point]: [string, Point]) => [id, { x: point.x * scale + move.x, y: point.y * scale + move.y }]))
  const levels = [front.glabella.y, front.noseBase.y, front.chin.y]
  return (
    <svg className="hero-drawing" viewBox={BOX.join(' ')} preserveAspectRatio="xMidYMax meet" role="img" aria-label="The same head from the front and the side, with measuring lines">
      {levels.map((y) => <line key={y} className="level" x1="120" x2="2000" y1={y} y2={y} />)}
      <image href={FRONT} width="900" height="960" />
      <image href={SIDE} width="900" height="960" transform={`translate(${move.x} ${move.y}) scale(${scale})`} />
      {levels.map((y) => <line key={y} className="level over" x1="120" x2="2000" y1={y} y2={y} />)}
      {active.front && <Mark key={active.front.id} item={active.front} points={front} unit={1.7} />}
      {active.side && <Mark key={active.side.id} item={active.side} points={placed} unit={1.7} />}
    </svg>
  )
}
