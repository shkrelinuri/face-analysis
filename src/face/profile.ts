import { headFrame, type Point, type Points } from './measure.ts'
import { SIDE_INNER, innerPoints } from './points.ts'

// Finds profile points on the outline of a head seen from the side. The outline is exact, but it can't tell a
// collar from a chin or see the ear. So a small network (sidenet.ts) says roughly where every point is, and the
// outline then places the ones that lie on it.

/** How much of each pixel belongs to the person, 0 to 1. */
export type PersonMask = { data: ArrayLike<number>; width: number; height: number; /** The photo itself at the same size, RGBA. */ image?: ArrayLike<number> }

const add = (a: Point, b: Point, times = 1) => ({ x: a.x + b.x * times, y: a.y + b.y * times })
const minus = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y })
const size = (a: Point) => Math.hypot(a.x, a.y)

/** Keeps the largest connected area, so people or objects in the background don't join the outline. */
function largestArea(mask: PersonMask) {
  const { data, width, height } = mask
  const area = new Int32Array(width * height)
  const queue = new Int32Array(width * height)
  let best = 0
  let bestSize = 0
  let label = 0
  for (let start = 0; start < area.length; start += 1) {
    if (area[start] || data[start] < 0.5) continue
    label += 1
    let head = 0
    let tail = 0
    queue[tail++] = start
    area[start] = label
    while (head < tail) {
      const index = queue[head++]
      const x = index % width
      for (const next of [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, index - width, index + width]) {
        if (next < 0 || next >= area.length || area[next] || data[next] < 0.5) continue
        area[next] = label
        queue[tail++] = next
      }
    }
    if (tail > bestSize) { bestSize = tail; best = label }
  }
  return { inside: (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && area[y * width + x] === best, found: bestSize > width * height * 0.02 }
}

/** Walks around the area clockwise from its top pixel (Moore tracing). */
function trace(inside: (x: number, y: number) => boolean, start: Point, limit: number) {
  const around = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]]
  const path: Point[] = [start]
  let { x, y } = start
  let from = 0
  for (let steps = 0; steps < limit; steps += 1) {
    let moved = false
    for (let turn = 0; turn < 8; turn += 1) {
      const direction = (from + turn) % 8
      const [dx, dy] = around[direction]
      if (!inside(x + dx, y + dy)) continue
      x += dx
      y += dy
      from = (direction + 6) % 8
      moved = true
      break
    }
    if (!moved || (x === start.x && y === start.y)) break
    path.push({ x, y })
  }
  return path
}

function smoothPath(path: Point[], sigma: number) {
  const reach = Math.ceil(sigma * 2.5)
  const weights = Array.from({ length: reach * 2 + 1 }, (_, index) => Math.exp(-(((index - reach) / sigma) ** 2) / 2))
  return path.map((_, index) => {
    let [x, y, total] = [0, 0, 0]
    weights.forEach((weight, offset) => {
      const point = path[index + offset - reach]
      if (!point) return
      x += point.x * weight
      y += point.y * weight
      total += weight
    })
    return { x: x / total, y: y / total }
  })
}

/**
 * The model's outline is a little soft. Slide every point to the strongest color edge close by,
 * then drop jumps that the neighbours don't agree with.
 */
function sharpen(path: Point[], mask: PersonMask, reach: number) {
  const { image, width, height } = mask
  if (!image) return path
  const color = (point: Point) => {
    const x = Math.max(0, Math.min(width - 1.001, point.x))
    const y = Math.max(0, Math.min(height - 1.001, point.y))
    const [x0, y0] = [Math.floor(x), Math.floor(y)]
    const [fx, fy] = [x - x0, y - y0]
    return [0, 1, 2].map((channel) => {
      const at = (dx: number, dy: number) => image[((y0 + dy) * width + x0 + dx) * 4 + channel]
      return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy
    })
  }
  const normals = path.map((_, index) => {
    const along = minus(path[Math.min(path.length - 1, index + 4)], path[Math.max(0, index - 4)])
    const length = size(along) || 1
    return { x: along.y / length, y: -along.x / length }
  })
  const shifts = path.map((point, index) => {
    let best = 0
    let most = 0
    for (let shift = -reach; shift <= reach; shift += 0.5) {
      const [inner, outer] = [color(add(point, normals[index], shift - 1.2)), color(add(point, normals[index], shift + 1.2))]
      const change = Math.hypot(inner[0] - outer[0], inner[1] - outer[1], inner[2] - outer[2]) * (1 - (Math.abs(shift) / reach) * 0.35)
      if (change > most) { most = change; best = shift }
    }
    return most > 14 ? best : 0
  })
  const settled = shifts.map((_, index) => {
    const near = shifts.slice(Math.max(0, index - 4), index + 5).sort((a, b) => a - b)
    return near[Math.floor(near.length / 2)]
  })
  return path.map((point, index) => add(point, normals[index], settled[index]))
}

/** Index between two others that lies furthest outside (1) or inside (-1) the straight line between them. */
function furthest(path: Point[], from: number, to: number, side: 1 | -1) {
  const chord = minus(path[to], path[from])
  const length = size(chord) || 1
  let best = from
  let most = -Infinity
  for (let index = from; index <= to; index += 1) {
    const offset = minus(path[index], path[from])
    // The face looks right and the path runs down, so outside is on the right.
    const distance = ((offset.x * chord.y - offset.y * chord.x) / length) * side
    if (distance > most) { most = distance; best = index }
  }
  return { index: best, distance: most }
}

const strongest = (path: Point[], from: number, to: number, value: (point: Point) => number) => {
  let best = from
  for (let index = from; index <= to; index += 1) if (value(path[index]) > value(path[best])) best = index
  return best
}

/** Left, top, width and height of the head in the photo, with some room around it. */
export function headBox(mask: PersonMask): [number, number, number, number] | null {
  const { inside, found } = largestArea(mask)
  if (!found) return null
  let top = -1
  let widest = { left: 0, right: 0 }
  for (let y = 0; y < mask.height; y += 1) {
    let [left, right] = [-1, -1]
    for (let x = 0; x < mask.width; x += 1) if (inside(x, y)) { if (left < 0) left = x; right = x }
    if (left < 0) continue
    if (top < 0) top = y
    const size = widest.right - widest.left
    if (size > 0 && y - top > size * 0.75) break
    if (right - left > size) widest = { left, right }
  }
  const size = widest.right - widest.left
  if (top < 0 || size < 20) return null
  return [(widest.left + widest.right) / 2 - size * 0.95, top - size * 0.12, size * 1.9, size * 1.95]
}

export type Facing = 'left' | 'right'

/** Hair grows on the back of the head, so the face is on the other side. Undefined with too little hair. */
export function faceSide(person: PersonMask, hair: ArrayLike<number>): Facing | undefined {
  const { inside, found } = largestArea(person)
  if (!found) return undefined
  const { width, height } = person
  let top = -1
  let widest = 0
  const [bare, hairy] = [{ x: 0, count: 0 }, { x: 0, count: 0 }]
  for (let y = 0; y < height; y += 1) {
    let [first, last] = [-1, -1]
    for (let x = 0; x < width; x += 1) if (inside(x, y)) { if (first < 0) first = x; last = x }
    if (first < 0) continue
    if (top < 0) top = y
    // Only down to about the nose. Further down a collar or shoulder could look like bare skin.
    if (widest && y - top > widest * 0.6) break
    widest = Math.max(widest, last - first)
    for (let x = first; x <= last; x += 1) {
      if (!inside(x, y)) continue
      const kind = hair[y * width + x] > 0.5 ? hairy : bare
      kind.x += x
      kind.count += 1
    }
  }
  if (hairy.count < (bare.count + hairy.count) * 0.1 || !bare.count) return undefined
  const shift = (hairy.x / hairy.count - bare.x / bare.count) / widest
  return Math.abs(shift) < 0.05 ? undefined : shift > 0 ? 'left' : 'right'
}

export type Profile = { points: Points; facing: Facing }

/**
 * Points in mask pixels, or null when the outline does not look like a face from the side.
 * `seen` is what the network found. Without it, the ear, the jaw corner and the nose wing are average positions.
 */
export function readProfile(mask: PersonMask, known?: Facing, seen?: Points): Profile | null {
  const mirror = (index: number) => index - 2 * (index % mask.width) + mask.width - 1
  const across = (points: Points): Points => Object.fromEntries(Object.entries(points).map(([id, point]) => [id, { x: mask.width - 1 - point.x, y: point.y }]))
  const flipped = (): PersonMask => ({
    ...mask,
    data: Float32Array.from({ length: mask.width * mask.height }, (_, index) => mask.data[mirror(index)]),
    image: mask.image && Uint8ClampedArray.from({ length: mask.width * mask.height * 4 }, (_, index) => mask.image![mirror(index >> 2) * 4 + (index & 3)]),
  })
  if (seen && known) {
    const [view, points] = known === 'right' ? [mask, seen] : [flipped(), across(seen)]
    const joined = join(readFacingRight(view), points, view)
    return { points: known === 'right' ? joined : across(joined), facing: known }
  }
  const right = known === 'left' ? null : readFacingRight(mask)
  const left = known === 'right' ? null : readFacingRight(flipped())
  if (!right && !left) return null
  const whole = (reading: Reading) => ({ ...reading.points, ...innerPoints(reading.points), ...skull(reading, reading.points) })
  if (right && (!left || right.quality >= left.quality)) return { points: whole(right), facing: 'right' }
  return { points: across(whole(left!)), facing: 'left' }
}

const INSIDE = ['alar', 'gonion', 'tragus', ...SIDE_INNER]
const SKULL = ['crown', 'occiput', 'nape']
const NOSE = ['noseTip', 'columella']
/** How far outline and network may be apart, as a share of the face height. The nose tip is the easiest to see. */
const EXACT: Record<string, number> = { noseTip: 0.035, columella: 0.04, dorsum: 0.04 }

/** How far the skin still goes on in front of a point, where the outline of the person is no help. */
function edgeAhead({ image, width, height }: PersonMask, from: Point, front: Point, face: number) {
  if (!image) return 0
  const up = { x: front.y, y: -front.x }
  const color = (ahead: number) => {
    const sum = [0, 0, 0]
    for (const aside of [-0.012, -0.006, 0, 0.006, 0.012]) for (const more of [-0.008, 0, 0.008]) {
      const spot = add(add(from, front, (ahead + more) * face), up, aside * face)
      const [x, y] = [Math.round(Math.max(0, Math.min(width - 1, spot.x))), Math.round(Math.max(0, Math.min(height - 1, spot.y)))]
      for (let channel = 0; channel < 3; channel += 1) sum[channel] += image[(y * width + x) * 4 + channel] / 15
    }
    return sum
  }
  let [best, most] = [0, 24]
  for (let ahead = -0.01; ahead <= 0.2; ahead += 0.005) {
    const [inner, outer] = [color(ahead - 0.014), color(ahead + 0.014)]
    // The first clear edge counts more than one further out in the background.
    const change = Math.hypot(inner[0] - outer[0], inner[1] - outer[1], inner[2] - outer[2]) * (1 - Math.max(0, ahead) * 2)
    if (change > most) { most = change; best = ahead }
  }
  return best * face
}

/** Takes each point from the outline when the network agrees with it, and from the network when not. Both look right. */
function join(outline: Reading | null, seen: Points, mask: PersonMask): Points {
  const face = size(minus(seen.nasion, seen.menton))
  const far = (id: string) => size(minus(outline!.points[id], seen[id])) / face
  // Straight out from the line between nose bridge and chin. The face looks to the right here.
  const front = { x: (seen.menton.y - seen.nasion.y) / face, y: (seen.nasion.x - seen.menton.x) / face }
  const points: Points = {}
  for (const id of Object.keys(seen)) {
    if (SKULL.includes(id)) continue
    points[id] = seen[id]
    if (!outline?.points[id] || INSIDE.includes(id)) continue
    // The network looks at a square that ends just in front of the face, so it sees a long nose too short.
    const ahead = NOSE.includes(id) && (outline.points[id].x - seen[id].x) * front.x + (outline.points[id].y - seen[id].y) * front.y > 0 && far(id) < 0.3
    if (ahead || far(id) < (EXACT[id] ?? 0.06)) { points[id] = outline.points[id]; continue }
    // Another point was meant, but the outline itself is still the most exact line in the photo. When it runs
    // far from what the network saw, it has cut a piece off, most often the nose tip in front of a busy wall.
    const nearest = outline.path.reduce((best, point) => (size(minus(point, seen[id])) < size(minus(best, seen[id])) ? point : best))
    if (size(minus(nearest, seen[id])) < face * 0.025) points[id] = nearest
  }
  const tip = points.noseTip
  if (tip.x === seen.noseTip.x && tip.y === seen.noseTip.y) points.noseTip = add(tip, front, edgeAhead(mask, tip, front, face))
  const { nasion, noseTip } = points
  // Where the skull is, compared with the ear. The unit is the distance from nose bridge to chin.
  const { forward, up } = headFrame({ tragus: points.tragus, nasion, menton: points.menton, noseTip, throat: points.throat })
  const above = (point: Point) => (minus(point, points.tragus).x * up.x + minus(point, points.tragus).y * up.y) / face
  const behind = (point: Point) => -(minus(point, points.tragus).x * forward.x + minus(point, points.tragus).y * forward.y) / face
  const from = (high: number, deep: number) => add(add(points.tragus, up, high * face), forward, -deep * face)
  const fits: Record<string, (point: Point) => boolean> = {
    crown: (point) => above(point) > 0.85 && above(point) < 1.9 && Math.abs(behind(point) - 0.1) < 0.7,
    occiput: (point) => behind(point) > 0.55 && behind(point) < 1.45 && above(point) > -0.35 && above(point) < 1.2,
    nape: (point) => behind(point) > 0.15 && behind(point) < 1.1 && above(point) < 0.1 && above(point) > -1.2,
  }
  const average: Points = { crown: from(1.24, 0.12), occiput: from(0.42, 0.84), nape: from(-0.5, 0.58) }
  const traced = outline ? skull(outline, points) : {}
  // Long loose hair hides where the head ends and the neck begins. Then the outline is only hair.
  const bulge = traced.nape && behind(traced.occiput) - behind(traced.nape) > 0.1 && above(traced.occiput) - above(traced.nape) > 0.35
  if (!bulge) { delete traced.occiput; delete traced.nape }
  for (const id of SKULL) points[id] = [traced[id], seen[id], average[id]].find((point) => point && fits[id](point)) ?? average[id]
  if (points.crown === traced.crown) return { ...points, foreheadTop: traced.foreheadTop }
  const rise = above(points.crown) - above(points.glabella)
  return { ...points, foreheadTop: add(add(points.glabella, up, rise * 0.42 * face), forward, -0.05 * face) }
}

/** What the outline alone says. `path` runs from the top of the head down the face, `full` goes all around. */
type Reading = { points: Points; path: Point[]; full: Point[]; headWidth: number; quality: number }

/** The outline points furthest up and furthest back once the head is level. Hair is part of the outline. */
function skull({ full, path, headWidth }: Reading, { tragus, nasion, menton, noseTip, noseBase, throat, glabella }: Points): Points {
  const { forward, up } = headFrame({ tragus, nasion, menton, noseTip, throat })
  const outline = smoothPath(full, Math.max(1.5, headWidth * 0.012))
  const heightOf = (point: Point) => point.x * up.x + point.y * up.y
  const depthOf = (point: Point) => point.x * forward.x + point.y * forward.y
  const chinHeight = heightOf(menton)
  const headPart = outline.filter((point) => heightOf(point) > chinHeight)
  const crown = headPart.reduce((best, point) => (heightOf(point) > heightOf(best) ? point : best))
  const occiput = headPart.reduce((best, point) => (depthOf(point) < depthOf(best) && heightOf(point) > heightOf(noseBase) - headWidth * 0.05 ? point : best), crown)
  const lowEnd = heightOf(occiput) - headWidth * 0.95
  const behind = outline.filter((point) => depthOf(point) < depthOf(tragus) && heightOf(point) < heightOf(occiput) && heightOf(point) > lowEnd)
  const nape = behind.reduce((best, point) => (depthOf(point) > depthOf(best) ? point : best), behind[0] ?? occiput)
  const rise = heightOf(crown) - heightOf(glabella)
  const off = (point: Point) => Math.abs(heightOf(point) - heightOf(glabella) - rise * 0.42)
  const brow = path.reduce((best, point, index) => (size(minus(point, glabella)) < size(minus(path[best], glabella)) ? index : best), 0)
  const foreheadTop = path.slice(0, brow + 1).reduce((best, point) => (off(point) < off(best) ? point : best), path[brow])
  return { crown, occiput, nape, foreheadTop }
}

function readFacingRight(mask: PersonMask): Reading | null {
  const { inside, found } = largestArea(mask)
  if (!found) return null
  const { width, height } = mask
  let top: Point | null = null
  for (let y = 0; y < height && !top; y += 1) for (let x = 0; x < width && !top; x += 1) if (inside(x, y)) top = { x, y }
  if (!top) return null

  // Head size: the widest row of the head, before the shoulders.
  const rowWidth = (y: number) => {
    let [first, last] = [-1, -1]
    for (let x = 0; x < width; x += 1) if (inside(x, y)) { if (first < 0) first = x; last = x }
    return first < 0 ? 0 : last - first
  }
  const full = trace(inside, top, (width + height) * 6)
  let headWidth = 0
  for (let y = top.y; y < height; y += 1) {
    const now = rowWidth(y)
    // A head is about as tall as it is long, so rows further down than its width belong to the neck.
    if (y - top.y > headWidth * 0.75 && headWidth > 0) break
    headWidth = Math.max(headWidth, now)
  }
  if (headWidth < 40) return null

  const raw = full.findIndex((point) => point.y > top.y + headWidth * 1.6)
  const soft = smoothPath(full.slice(0, raw > 0 ? raw : full.length), Math.max(1.5, headWidth * 0.008))
  const path = smoothPath(sharpen(soft, mask, Math.max(3, headWidth * 0.022)), Math.max(1, headWidth * 0.004))
  if (path.length < 80) return null
  const below = (part: number) => { const index = path.findIndex((point) => point.y > top.y + headWidth * part); return index < 0 ? path.length - 1 : index }
  const end = path.length - 1

  const noseTip = strongest(path, below(0.42), below(0.95), (point) => point.x)
  const tip = path[noseTip]
  // The chin is the point furthest down and forward before the outline turns back to the neck.
  const chinEnd = path.findIndex((point, index) => index > noseTip && point.y > tip.y + headWidth * 0.52)
  const chin = strongest(path, noseTip, chinEnd < 0 ? end : chinEnd, (point) => point.x * 0.78 + point.y * 0.62)
  if (chin <= noseTip + 12 || path[chin].y < tip.y + headWidth * 0.18) return null

  const noseBaseFind = furthest(path, noseTip, chin, -1)
  const upper = noseTip + Math.round((chin - noseTip) * 0.55)
  const noseBase = furthest(path, noseTip, Math.min(upper, chin), -1).index
  const columella = furthest(path, noseTip, noseBase, 1).index

  // Between nose and chin the outline goes lip, mouth, lip, fold, chin. The mouth is the first dip, the fold the second.
  const offsets = path.slice(noseBase, chin + 1).map((point) => {
    const chord = minus(path[chin], path[noseBase])
    const offset = minus(point, path[noseBase])
    return (offset.x * chord.y - offset.y * chord.x) / (size(chord) || 1)
  })
  const along = (part: number) => Math.round(part * (offsets.length - 1))
  const lowest = (from: number, to: number) => { let best = from; for (let index = from; index <= to; index += 1) if (offsets[index] < offsets[best]) best = index; return best }
  const highest = (from: number, to: number) => { let best = from; for (let index = from; index <= to; index += 1) if (offsets[index] > offsets[best]) best = index; return best }
  const fold = lowest(along(0.5), along(0.86))
  const lip = highest(along(0.08), fold)
  // A dip between two lips: the point that is lowest compared with the higher ground on both sides.
  let mouth = -1
  let depth = 0
  for (let index = along(0.22); index < Math.min(fold, along(0.62)); index += 1) {
    const before = offsets[highest(along(0.08), index)]
    const after = offsets[highest(index, fold)]
    const dip = Math.min(before, after) - offsets[index]
    if (dip > depth) { depth = dip; mouth = index }
  }
  if (mouth < 0) mouth = Math.min(fold - 1, Math.max(lip + 1, along(0.36)))
  const lipUpper = noseBase + highest(along(0.08), mouth)
  const lipLower = noseBase + highest(mouth, fold)
  const chinFold = noseBase + fold

  const neckEnd = path.findIndex((point, index) => index > chin && point.y > path[chin].y + headWidth * 0.34)
  const throat = furthest(path, chin, neckEnd < 0 ? end : neckEnd, -1).index
  const pogonion = furthest(path, chinFold, chin, 1).index
  const menton = furthest(path, pogonion, throat, 1).index

  const forehead = path.findIndex((point) => point.y > tip.y - headWidth * 0.42)
  const nasion = furthest(path, Math.max(0, forehead), noseTip, -1)
  const browTop = path.findIndex((point) => point.y > path[nasion.index].y - headWidth * 0.14)
  const glabella = furthest(path, Math.max(0, browTop), nasion.index, 1).index
  const dorsum = Math.round((nasion.index + noseTip) / 2)

  // The ear, jaw corner and nose wing are inside the outline, so these are only average positions.
  const [n, sn, me] = [path[nasion.index], path[noseBase], path[menton]]
  const nose = minus(n, sn)
  const turn = (-67 * Math.PI) / 180
  const back = { x: nose.x * Math.cos(turn) - nose.y * Math.sin(turn), y: nose.x * Math.sin(turn) + nose.y * Math.cos(turn) }
  const tragus = add(sn, back, 2.13)
  const jaw = minus(me, tragus)
  const gonion = add(add(tragus, jaw, 0.42), { x: -jaw.y, y: jaw.x }, 0.27)
  const alar = add(tip, { x: back.x / size(back), y: back.y / size(back) }, size(nose) * 0.54)

  const quality = noseBaseFind.distance + nasion.distance + depth
  if (nasion.distance < headWidth * 0.012 || noseBaseFind.distance < headWidth * 0.015) return null
  const at = (index: number) => path[index]
  return {
    quality, path, full, headWidth,
    points: {
      glabella: at(glabella), nasion: n, dorsum: at(dorsum), noseTip: tip, columella: at(columella), noseBase: sn, alar,
      lipUpper: at(lipUpper), stomion: at(noseBase + mouth), lipLower: at(lipLower), chinFold: at(chinFold), pogonion: at(pogonion), menton: me,
      throat: at(throat), gonion, tragus,
    },
  }
}
