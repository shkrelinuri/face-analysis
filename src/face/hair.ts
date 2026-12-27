import type { Point, Points } from './measure.ts'

/** How sure the hair model is that a spot in the photo is hair, 0 to 1. */
export type HairAt = (x: number, y: number) => number

/** Read from the front. Heights are shares of the distance from brows to chin. */
export type FrontHair = { center: number | null; temples: number | null }
/** Read from the side. Shares of the top and back of the head that show hair. */
export type SideHair = { top: number; back: number }
export type HairReading = { stage: number | null; recession?: number; top?: number; back?: number; note: string }

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

/** Goes up from the brows in several columns and notes where the hair starts in each. */
export function readFrontHair(hair: HairAt, brow: Point, chin: Point, faceWidth: number): FrontHair {
  const face = Math.hypot(chin.x - brow.x, chin.y - brow.y)
  const up = { x: (brow.x - chin.x) / face, y: (brow.y - chin.y) / face }
  const across = { x: -up.y, y: up.x }
  const start = (aside: number) => {
    for (let height = 0.1; height < 0.8; height += 0.005) {
      const solid = [0, 0.02, 0.04, 0.06].every((more) => hair(
        brow.x + up.x * face * (height + more) + across.x * faceWidth * aside,
        brow.y + up.y * face * (height + more) + across.y * faceWidth * aside,
      ) > 0.5)
      if (solid) return height
    }
    return null
  }
  const over = (columns: number[], enough: number) => {
    const found = columns.map(start).filter((height): height is number => height !== null)
    return found.length >= enough ? middle(found) : null
  }
  const [left, right] = [over([-0.3, -0.27, -0.24], 2), over([0.24, 0.27, 0.3], 2)]
  return { center: over([-0.06, -0.03, 0, 0.03, 0.06], 3), temples: left === null || right === null ? null : (left + right) / 2 }
}

/** Looks along the outline of the skull, from the hairline over the crown to the back. */
export function readSideHair(hair: HairAt, person: HairAt, points: Points): SideHair {
  const { tragus, crown, occiput, foreheadTop } = points
  const center = { x: tragus.x + (crown.x - tragus.x) * 0.35, y: tragus.y + (crown.y - tragus.y) * 0.35 }
  const angle = (point: Point) => Math.atan2(point.y - center.y, point.x - center.x)
  const turn = (from: number, to: number) => { const by = to - from; return by > Math.PI ? by - 2 * Math.PI : by < -Math.PI ? by + 2 * Math.PI : by }
  const reach = Math.hypot(crown.x - center.x, crown.y - center.y)
  const share = (from: Point, to: Point, skip: number) => {
    const [first, by] = [angle(from), turn(angle(from), angle(to))]
    let hits = 0
    const rays = 24
    for (let ray = 0; ray < rays; ray += 1) {
      const way = first + by * (skip + ((1 - skip) * (ray + 0.5)) / rays)
      const at = (length: number) => [center.x + Math.cos(way) * length, center.y + Math.sin(way) * length] as const
      let edge = reach * 1.7
      while (edge > reach * 0.5 && person(...at(edge)) < 0.5) edge -= reach * 0.01
      // A little inside the edge, where the model is sure about what it sees.
      if ([0.05, 0.09, 0.13].filter((inward) => hair(...at(edge - reach * inward)) > 0.5).length >= 2) hits += 1
    }
    return hits / rays
  }
  // The first part above the forehead point can still be forehead, so it does not count.
  return { top: share(foreheadTop, crown, 0.4), back: share(crown, occiput, 0) }
}

/** Index in the Norwood list, from what both photos show. Null when the hairline is hidden. */
export function hairStage(front: FrontHair | undefined, side: SideHair | undefined): HairReading {
  const { center = null, temples = null } = front ?? {}
  const seen = { ...side, ...(center !== null && temples !== null ? { recession: temples - center } : {}) }
  // A clear hairline in front means the side photo was misread, for example with light hair on a light wall.
  if (side && side.top < 0.2 && (center === null || center > 0.5)) {
    return side.back < 0.4
      ? { ...seen, stage: 6, note: 'No hair was seen on the top or the back. A shaved head looks the same in a photo, so correct this if you shave.' }
      : { ...seen, stage: 5, note: 'No hair was seen on the top. A shaved head looks the same in a photo, so correct this if you shave.' }
  }
  if (side && side.top < 0.2) {
    const alone = hairStage(front, undefined)
    return { ...alone, note: `${alone.note} The hair could not be read in the side photo, so only the front counts.` }
  }
  if (center === null) return { ...seen, stage: null, note: 'The hairline could not be seen in the front photo.' }
  if (center < 0.16) return { ...seen, stage: null, note: 'Hair covers the forehead, so the hairline is hidden. Brush it back for a reading.' }
  if (center > 0.62) return { ...seen, stage: side && side.top > 0.6 ? 3 : 5, note: 'The hair starts very far back on the head.' }
  if (side && side.top < 0.6) return { ...seen, stage: 4, note: 'The hair on the top looks thin or broken up in the side photo.' }
  if (side && side.back < 0.4) return { ...seen, stage: 3, note: 'There is less hair around the crown in the side photo.' }
  const recession = temples === null ? 0 : temples - center
  if (recession > 0.13 || center > 0.52) return { ...seen, stage: 2, note: recession > 0.13 ? 'The hairline goes clearly back at the temples.' : 'The hairline starts high on the forehead.' }
  if (recession > 0.06) return { ...seen, stage: 1, note: 'The hairline goes back a little at the temples.' }
  return { ...seen, stage: 0, note: side ? 'The hairline is even and there is hair on the top.' : 'The hairline is even.' }
}
