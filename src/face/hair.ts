import type { Point, Points } from './measure.ts'

/** How sure the hair model is that a spot in the photo is hair, 0 to 1. */
export type HairAt = (x: number, y: number) => number

/** Read from the front. Heights are shares of the distance from brows to chin. */
export type FrontHair = {
  center: number | null
  temples: number | null
  /** The top of the head is in the photo and no hair was found on it. */
  bare?: boolean
  /** How much the hair on top looks like the hair at the sides (1) or like the skin of the forehead (0). Undefined when both look alike. */
  cover?: number
}
/** What else the front photo shows at a spot. */
export type Look = { person: HairAt; color: (x: number, y: number) => number[]; seen: (x: number, y: number) => boolean }
/** Read from the side. Shares of the top and back of the head that show hair. */
export type SideHair = { top: number; back: number }
export type HairReading = { stage: number | null; recession?: number; top?: number; back?: number; note: string }

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

/** Goes up from the brows in several columns and notes where the hair starts in each. */
export function readFrontHair(hair: HairAt, brow: Point, chin: Point, faceWidth: number, look?: Look): FrontHair {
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
  const center = over([-0.06, -0.03, 0, 0.03, 0.06], 3)
  const read = { center, temples: left === null || right === null ? null : (left + right) / 2 }
  if (!look) return read
  const spot = (aside: number, height: number) => [brow.x + up.x * face * height + across.x * faceWidth * aside, brow.y + up.y * face * height + across.y * faceWidth * aside] as const
  let top = 0.2
  while (top < 1.3 && look.person(...spot(0, top)) > 0.5) top += 0.01
  // A cut off or covered head says nothing about the hair.
  const whole = top < 1.3 && look.seen(...spot(0, top + 0.03))
  if (center === null) return { ...read, bare: whole && top < 0.95 }
  const mix = (spots: (readonly [number, number])[]) => [0, 1, 2].map((channel) => middle(spots.map(([x, y]) => look.color(x, y)[channel])))
  const asides = [-0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15]
  const skin = mix(asides.flatMap((aside) => [0.12, 0.17, 0.22].map((height) => spot(aside, Math.min(height, center * 0.6)))))
  const sides = [-1, 1].flatMap((side) => [0.05, 0.12, 0.19, 0.26, 0.33].flatMap((height) => {
    for (let aside = 0.36; aside < 0.75; aside += 0.01) if (hair(...spot(aside * side, height)) > 0.7 && hair(...spot((aside + 0.03) * side, height)) > 0.7) return [spot((aside + 0.015) * side, height)]
    return []
  }))
  const above = asides.flatMap((aside) => [0.25, 0.4, 0.55].map((part) => spot(aside, center + 0.03 + (top - center) * part)))
  if (!whole || sides.length < 4) return read
  const [side, crown] = [mix(sides), mix(above)]
  const apart = side.map((value, channel) => value - skin[channel])
  const length = Math.hypot(...apart)
  // Short hair on dark skin has nearly the same color, so its color says nothing about how thick it is.
  if (length < 35 || skin.reduce((sum, value) => sum + value, 0) / 3 < 125) return read
  return { ...read, cover: crown.reduce((sum, value, channel) => sum + (value - skin[channel]) * apart[channel], 0) / length ** 2 }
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
  const { center = null, temples = null, bare, cover } = front ?? {}
  const seen = { ...side, ...(center !== null && temples !== null ? { recession: temples - center } : {}) }
  if (bare) return { ...seen, stage: 6, note: 'No hair was seen on the top of the head. A shaved head looks the same in a photo and is rated the same, so correct this if you shave.' }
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
  if (center > 0.62) return { ...seen, stage: !side || side.top > 0.6 ? 3 : 5, note: 'The hair starts very far back on the head.' }
  if (cover !== undefined && cover < 0.35) return { ...seen, stage: 4, note: 'The skin shows through the hair on the top.' }
  // Hair in the middle but none above the temples: the corners have gone back.
  if (front && temples === null && center > 0.3) return { ...seen, stage: 3, note: 'The hairline goes far back at the temples.' }
  if (side && side.top < 0.6) return { ...seen, stage: 4, note: 'The hair on the top looks thin or broken up in the side photo.' }
  if (side && side.back < 0.4) return { ...seen, stage: 3, note: 'There is less hair around the crown in the side photo.' }
  const recession = temples === null ? 0 : temples - center
  // Usually the hair starts a little lower at the temples than in the middle.
  if (recession > 0.07 || center > 0.52) return { ...seen, stage: 2, note: recession > 0.07 ? 'The hairline goes clearly back at the temples.' : 'The hairline starts high on the forehead.' }
  if (recession > 0.03) return { ...seen, stage: 1, note: 'The hairline goes back a little at the temples.' }
  return { ...seen, stage: 0, note: side ? 'The hairline is even and there is hair on the top.' : 'The hairline is even.' }
}
