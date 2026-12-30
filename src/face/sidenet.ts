import type { Point, Points } from './measure.ts'

// A small network that finds the points of a head that looks to the right. It was trained on drawings of
// 3D heads (see docs/side-model.md), so no one's photos are in it. It runs as plain code, without a library.

/** Width and height of the picture it reads. */
export const SIZE = 128
const HALF = SIZE / 2
export const FOUND = ['glabella', 'nasion', 'dorsum', 'noseTip', 'columella', 'noseBase', 'lipUpper', 'stomion', 'lipLower', 'chinFold', 'pogonion', 'menton', 'throat', 'crown', 'occiput', 'nape', 'alar', 'gonion', 'tragus', 'eyeFront', 'eyeOuter', 'lowerLid', 'mouthCorner', 'earTop', 'earBack', 'earLow'] as const
export type Guess = Record<string, Point & { /** How sure the network is, 0 to 1. */ sure: number }>

type Layer = { reach: number; from: number; to: number; weights: Float32Array; bias: Float32Array }
type Grid = { data: Float32Array; size: number; depth: number }
export type Network = Record<string, Layer>

/** Weights are stored in one byte each, with one scale for every output, so the file stays under half a megabyte. */
export function readNetwork(file: ArrayBuffer): Network {
  const head = new DataView(file).getUint32(0, true)
  const layers = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, head))) as { name: string; reach: number; from: number; to: number; at: number }[]
  const start = 4 + head
  return Object.fromEntries(layers.map(({ name, reach, from, to, at }) => {
    const count = reach * reach * from
    const scales = new Float32Array(file.slice(start + at, start + at + to * 4))
    const bias = new Float32Array(file.slice(start + at + to * 4, start + at + to * 8))
    const bytes = new Int8Array(file, start + at + to * 8, count * to)
    return [name, { reach, from, to, bias, weights: Float32Array.from(bytes, (value, index) => value * scales[Math.floor(index / count)]) }]
  }))
}

function convolve({ data, size, depth }: Grid, { reach, to, weights, bias }: Layer, step = 1): Grid {
  const out = Math.ceil(size / step)
  const result = new Float32Array(out * out * to)
  const edge = reach >> 1
  const row = reach * depth
  // A border of zeros, so the inner loop needs no checks.
  const wide = size + edge * 2
  let input = data
  if (edge) {
    input = new Float32Array(wide * wide * depth)
    for (let y = 0; y < size; y += 1) input.set(data.subarray(y * size * depth, (y + 1) * size * depth), ((y + edge) * wide + edge) * depth)
  }
  for (let y = 0; y < out; y += 1) {
    for (let x = 0; x < out; x += 1) {
      const corner = (y * step * wide + x * step) * depth
      const target = (y * out + x) * to
      for (let channel = 0, weight = 0; channel < to; channel += 1) {
        let sum = bias[channel]
        for (let line = 0; line < reach; line += 1) {
          const from = corner + line * wide * depth
          for (let index = 0; index < row; index += 1, weight += 1) sum += input[from + index] * weights[weight]
        }
        result[target + channel] = sum
      }
    }
  }
  return { data: result, size: out, depth: to }
}
const positive = (grid: Grid) => { for (let index = 0; index < grid.data.length; index += 1) if (grid.data[index] < 0) grid.data[index] = 0; return grid }
/** Twice as large, plus the finer picture from earlier. */
function grow(small: Grid, fine: Grid) {
  const { size, depth, data } = fine
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const [from, target] = [((y >> 1) * small.size + (x >> 1)) * depth, (y * size + x) * depth]
    for (let channel = 0; channel < depth; channel += 1) data[target + channel] += small.data[from + channel]
  }
  return positive(fine)
}

/** `pixels` is a SIZE by SIZE picture, RGBA. */
export function findIn(network: Network, pixels: ArrayLike<number>): Guess {
  let grid: Grid = { data: new Float32Array(SIZE * SIZE * 3), size: SIZE, depth: 3 }
  for (let index = 0; index < SIZE * SIZE; index += 1) for (let channel = 0; channel < 3; channel += 1) grid.data[index * 3 + channel] = pixels[index * 4 + channel] / 127.5 - 1
  const kept: Grid[] = []
  for (let index = 0; index < 9; index += 1) {
    grid = positive(convolve(grid, network[`e${index}`], index % 2 === 0 && index < 8 ? 2 : 1))
    if (index === 1 || index === 3 || index === 5) kept.push(grid)
  }
  for (let index = 0; index < 3; index += 1) {
    grid = grow(convolve(grid, network[`u${index}`]), convolve(kept[2 - index], network[`l${index}`]))
    grid = positive(convolve(grid, network[`d${index}`]))
  }
  const { data, depth } = convolve(grid, network.out)
  return Object.fromEntries(FOUND.map((id, channel) => {
    let best = 0
    for (let index = 1; index < HALF * HALF; index += 1) if (data[index * depth + channel] > data[best * depth + channel]) best = index
    const [row, column] = [Math.floor(best / HALF), best % HALF]
    let [sum, x, y] = [1e-9, 0, 0]
    for (let down = Math.max(0, row - 2); down <= Math.min(HALF - 1, row + 2); down += 1) for (let right = Math.max(0, column - 2); right <= Math.min(HALF - 1, column + 2); right += 1) {
      const chance = 1 / (1 + Math.exp(-data[(down * HALF + right) * depth + channel]))
      sum += chance; x += chance * right; y += chance * down
    }
    return [id, { x: (x / sum + 0.25) * 2, y: (y / sum + 0.25) * 2, sure: 1 / (1 + Math.exp(-data[best * depth + channel])) }]
  }))
}

/** x' = a x - b y + c and y' = b x + a y + d: turning, scaling and moving. */
export type Turn = { a: number; b: number; c: number; d: number }
export const forth = ({ a, b, c, d }: Turn, { x, y }: Point): Point => ({ x: a * x - b * y + c, y: b * x + a * y + d })
export function back({ a, b, c, d }: Turn, point: Point): Point {
  const [x, y, size] = [point.x - c, point.y - d, a * a + b * b]
  return { x: (a * x + b * y) / size, y: (a * y - b * x) / size }
}
/** Puts nose bridge and chin on the same two spots every time, so the ear and the jaw are always about as large. */
export function upright(nasion: Point, menton: Point): Turn {
  const [from, to] = [{ x: 0.9 * SIZE, y: 0.18 * SIZE }, { x: 0.875 * SIZE, y: 0.8 * SIZE }]
  const [px, py, qx, qy] = [menton.x - nasion.x, menton.y - nasion.y, to.x - from.x, to.y - from.y]
  const size = px * px + py * py
  const [a, b] = [(qx * px + qy * py) / size, (qy * px - qx * py) / size]
  return { a, b, c: from.x - a * nasion.x + b * nasion.y, d: from.y - b * nasion.x - a * nasion.y }
}

const OUTER = ['nasion', 'noseTip', 'noseBase', 'menton', 'tragus', 'gonion']
export const sureness = (guess: Guess) => OUTER.reduce((sum, id) => sum + guess[id].sure, 0) / OUTER.length

/**
 * Finds the points in a photo. `cut` draws a part of the photo, `wide` are the places to look first.
 * It looks at the whole head once, and then three times closer at the face, the ear and the jaw.
 */
export function findSide(network: Network, cut: (turn: Turn, plain: boolean) => ArrayLike<number>, wide: Turn[]): { points: Points; sure: number; sureOf: Record<string, number> } | null {
  let first: { turn: Turn; guess: Guess; sure: number } | undefined
  for (const turn of wide) {
    const guess = findIn(network, cut(turn, false))
    const sure = sureness(guess)
    if (!first || sure > first.sure) first = { turn, guess, sure }
    if (sure > 0.6) break
  }
  if (!first || first.sure < 0.12) return null
  const place = (turn: Turn, guess: Guess) => Object.fromEntries(FOUND.map((id) => [id, back(turn, guess[id])])) as Points
  const whole = place(first.turn, first.guess)
  let { nasion, menton } = whole
  const looks: { at: Points; guess: Guess }[] = []
  for (const [plain, zoom] of [[false, 1], [false, 1.06], [true, 1], [true, 1.06]] as const) {
    const [middle, near] = [{ x: (nasion.x + menton.x) / 2, y: (nasion.y + menton.y) / 2 }, zoom]
    const wider = (point: Point) => ({ x: middle.x + (point.x - middle.x) * near, y: middle.y + (point.y - middle.y) * near })
    const turn = upright(wider(nasion), wider(menton))
    const guess = findIn(network, cut(turn, plain))
    const at = place(turn, guess)
    looks.push({ at, guess })
    if (guess.nasion.sure > 0.15 && guess.menton.sure > 0.15) ({ nasion, menton } = at)
  }
  // Every look counts as much as it is sure.
  const points: Points = {}
  const sureOf: Record<string, number> = {}
  for (const id of FOUND) {
    if (['crown', 'occiput', 'nape'].includes(id)) {
      // The top of the head is often cut off. An unsure guess is worse than none.
      sureOf[id] = first.guess[id].sure
      if (sureOf[id] > 0.3) points[id] = whole[id]
      continue
    }
    const total = looks.reduce((sum, { guess }) => sum + guess[id].sure ** 2, 1e-9)
    points[id] = { x: looks.reduce((sum, { at, guess }) => sum + at[id].x * guess[id].sure ** 2, 0) / total, y: looks.reduce((sum, { at, guess }) => sum + at[id].y * guess[id].sure ** 2, 0) / total }
    sureOf[id] = Math.max(...looks.map(({ guess }) => guess[id].sure))
  }
  return { points, sure: OUTER.reduce((sum, id) => sum + sureOf[id], 0) / OUTER.length, sureOf }
}
