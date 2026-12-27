import type { Point } from './measure.ts'

// Forehead and upper cheeks: the areas least covered by hair, beard and shadow.
export const SKIN_AREAS = [
  [109, 10, 338, 337, 9, 108],
  [117, 118, 101, 36, 205, 187, 123],
  [346, 347, 330, 266, 425, 411, 352],
]

export type SkinPatch = { rgb: Uint8ClampedArray; mask: Uint8Array; width: number; height: number }

/** Local average inside the mask, using running sums. */
function smooth(values: Float32Array, mask: Uint8Array, width: number, height: number, radius: number) {
  const stride = width + 1
  const sums = new Float64Array(stride * (height + 1))
  const counts = new Float64Array(stride * (height + 1))
  for (let y = 0; y < height; y += 1) {
    let sum = 0
    let count = 0
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      if (mask[index]) { sum += values[index]; count += 1 }
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + sum
      counts[(y + 1) * stride + x + 1] = counts[y * stride + x + 1] + count
    }
  }
  const box = (table: Float64Array, x0: number, y0: number, x1: number, y1: number) => table[y1 * stride + x1] - table[y0 * stride + x1] - table[y1 * stride + x0] + table[y0 * stride + x0]
  return Float32Array.from(values, (_, index) => {
    if (!mask[index]) return 0
    const x = index % width
    const y = Math.floor(index / width)
    const area = [Math.max(0, x - radius), Math.max(0, y - radius), Math.min(width, x + radius + 1), Math.min(height, y + radius + 1)] as const
    return box(sums, ...area) / box(counts, ...area)
  })
}

/**
 * Share of the skin that is darker or redder than the skin right around it.
 * Everything is relative to the person's own skin, so skin tone does not matter.
 */
export function blemishShare({ rgb, mask, width, height }: SkinPatch) {
  const dark = new Float32Array(width * height)
  const red = new Float32Array(width * height)
  for (let index = 0; index < mask.length; index += 1) {
    const [r, g, b] = [rgb[index * 4] + 8, rgb[index * 4 + 1] + 8, rgb[index * 4 + 2] + 8]
    dark[index] = -Math.log(0.2126 * r + 0.7152 * g + 0.0722 * b)
    red[index] = Math.log(r / g)
  }
  const near = Math.max(1, Math.round(width / 260))
  const around = Math.round(width / 22)
  const spots = [dark, red].map((channel) => {
    const local = smooth(channel, mask, width, height, near)
    const wide = smooth(channel, mask, width, height, around)
    return local.map((value, index) => value - wide[index])
  })
  let total = 0
  let marked = 0
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index]) continue
    total += 1
    if (spots[0][index] > 0.09 || spots[1][index] > 0.05) marked += 1
  }
  return total ? marked / total : 0
}

export const skinScore = (share: number) => Math.round(Math.max(0, Math.min(100, 100 - ((share - 0.01) / 0.14) * 100)))

export const areaPoints = (landmarks: Point[]) => SKIN_AREAS.map((area) => area.map((index) => landmarks[index]))
