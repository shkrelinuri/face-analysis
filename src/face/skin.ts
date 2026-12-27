import type { Point } from './measure.ts'

// Forehead and upper cheeks: the areas least covered by hair, beard and shadow.
export const SKIN_AREAS = [
  [109, 10, 338, 337, 9, 108],
  [117, 118, 101, 36, 205, 187, 123],
  [346, 347, 330, 266, 425, 411, 352],
]

/** Just below the eyes, to compare with the cheeks. */
export const UNDER_EYES = [[111, 117, 118, 119, 120, 121, 232, 231, 230, 229, 228], [340, 346, 347, 348, 349, 350, 452, 451, 450, 449, 448]]

export type SkinPatch = { rgb: Uint8ClampedArray; mask: Uint8Array; width: number; height: number }

export type SkinStats = {
  /** Share of the skin with any mark. This is the one that is scored. */
  marks: number
  dark: number
  red: number
  /** Marks on the forehead and on the cheeks. */
  forehead: number
  cheeks: number
  /** How much darker the skin under the eyes is than the cheeks, 0 to 1. Minus means lighter. */
  underEyes: number
}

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
 * Finds skin that is darker or redder than the skin right around it.
 * Everything is relative to the person's own skin, so skin tone does not matter.
 * The mask holds 1 for the forehead, 2 for the cheeks and 3 for under the eyes.
 */
export function readSkin({ rgb, mask, width, height }: SkinPatch): SkinStats {
  const dark = new Float32Array(width * height)
  const red = new Float32Array(width * height)
  const skin = mask.map((area) => (area === 1 || area === 2 ? 1 : 0))
  const light = [0, 0, 0, 0]
  const pixels = [0, 0, 0, 0]
  for (let index = 0; index < mask.length; index += 1) {
    const [r, g, b] = [rgb[index * 4] + 8, rgb[index * 4 + 1] + 8, rgb[index * 4 + 2] + 8]
    dark[index] = -Math.log(0.2126 * r + 0.7152 * g + 0.0722 * b)
    red[index] = Math.log(r / g)
    light[mask[index]] -= dark[index]
    pixels[mask[index]] += 1
  }
  const near = Math.max(1, Math.round(width / 260))
  const around = Math.round(width / 22)
  const spots = [dark, red].map((channel) => {
    const local = smooth(channel, skin, width, height, near)
    const wide = smooth(channel, skin, width, height, around)
    return local.map((value, index) => value - wide[index])
  })
  const count = { dark: 0, red: 0, any: [0, 0, 0] }
  for (let index = 0; index < mask.length; index += 1) {
    if (!skin[index]) continue
    const [isDark, isRed] = [spots[0][index] > 0.09, spots[1][index] > 0.05]
    if (isDark) count.dark += 1
    if (isRed) count.red += 1
    if (isDark || isRed) count.any[mask[index]] += 1
  }
  const share = (part: number, whole: number) => (whole ? part / whole : 0)
  const all = pixels[1] + pixels[2]
  return {
    marks: share(count.any[1] + count.any[2], all),
    dark: share(count.dark, all),
    red: share(count.red, all),
    forehead: share(count.any[1], pixels[1]),
    cheeks: share(count.any[2], pixels[2]),
    underEyes: pixels[3] && pixels[2] ? 1 - Math.exp(light[3] / pixels[3] - light[2] / pixels[2]) : 0,
  }
}

export const skinScore = (share: number) => Math.round(Math.max(0, Math.min(100, 100 - ((share - 0.01) / 0.14) * 100)))

/** The areas as drawn into the mask, with their number. */
export const skinAreas = (landmarks: Point[]) => [
  ...SKIN_AREAS.map((area, index) => ({ kind: index ? 2 : 1, points: area.map((point) => landmarks[point]) })),
  ...UNDER_EYES.map((area) => ({ kind: 3, points: area.map((point) => landmarks[point]) })),
]
