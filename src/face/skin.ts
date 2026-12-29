import type { Point } from './measure.ts'

// Forehead and upper cheeks: the areas least covered by hair, beard and shadow.
export const SKIN_AREAS = [
  [109, 10, 338, 337, 9, 108],
  [117, 118, 101, 36, 205, 50, 123],
  [346, 347, 330, 266, 425, 280, 352],
]

/** Just below the eyes, to compare with the cheeks. */
export const UNDER_EYES = [[111, 117, 118, 119, 120, 121, 232, 231, 230, 229, 228], [340, 346, 347, 348, 349, 350, 452, 451, 450, 449, 448]]

export type SkinPatch = { rgb: Uint8ClampedArray; mask: Uint8Array; width: number; height: number }

export type SkinStats = {
  /** Share of the skin with a spot. This is the one that is scored. */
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
  // Rough or noisy photos have more specks, so a spot has to stand out from the ordinary ups and downs of this skin.
  const limits = spots.map((channel, index) => { const low = [0.07, 0.045][index]; return Math.min(low * 1.8, Math.max(low, 3 * spread(channel, skin))) })
  const found = new Uint8Array(width * height)
  for (let index = 0; index < found.length; index += 1) if (skin[index]) found[index] = (spots[0][index] > limits[0] ? 1 : 0) | (spots[1][index] > limits[1] ? 2 : 0)
  const count = { dark: 0, red: 0, any: [0, 0, 0] }
  for (const pixels_ of patches(found, width, height)) {
    const spot = roundSpot(pixels_, skin, width, height)
    // Hair, glasses, lines and the shadow at the side of the face are long or run out of the skin. They are neither spots nor clear skin.
    if (spot === 'other') { for (const index of pixels_) pixels[mask[index]] -= 1; continue }
    if (spot === 'speck') continue
    for (const index of pixels_) {
      if (found[index] & 1) count.dark += 1
      if (found[index] & 2) count.red += 1
      count.any[mask[index]] += 1
    }
  }
  const share = (part: number, whole: number) => (whole > 0 ? part / whole : 0)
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

/** The usual size of the ups and downs, which a few strong spots hardly change. */
function spread(values: Float32Array, skin: Uint8Array) {
  const sizes = [...values].filter((_, index) => skin[index]).map(Math.abs).sort((a, b) => a - b)
  return sizes.length ? sizes[sizes.length >> 1] * 1.48 : 0
}

/** Groups of marked pixels that touch. */
function patches(found: Uint8Array, width: number, height: number) {
  const seen = new Uint8Array(found.length)
  const groups: number[][] = []
  for (let start = 0; start < found.length; start += 1) {
    if (!found[start] || seen[start]) continue
    const group = [start]
    seen[start] = 1
    for (let at = 0; at < group.length; at += 1) {
      const [x, y] = [group[at] % width, Math.floor(group[at] / width)]
      for (let down = Math.max(0, y - 1); down <= Math.min(height - 1, y + 1); down += 1) for (let right = Math.max(0, x - 1); right <= Math.min(width - 1, x + 1); right += 1) {
        const next = down * width + right
        if (found[next] && !seen[next]) { seen[next] = 1; group.push(next) }
      }
    }
    groups.push(group)
  }
  return groups
}

/** Pimples and scars are small, about round, and have skin all around them. */
function roundSpot(group: number[], skin: Uint8Array, width: number, height: number): 'spot' | 'speck' | 'other' {
  const across = 2 * Math.sqrt(group.length / Math.PI)
  if (across < width * 0.007) return 'speck'
  let [mx, my, xx, yy, xy] = [0, 0, 0, 0, 0]
  for (const index of group) { mx += index % width; my += Math.floor(index / width) }
  mx /= group.length
  my /= group.length
  for (const index of group) {
    const [x, y] = [index % width, Math.floor(index / width)]
    if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2 || !skin[index - 2] || !skin[index + 2] || !skin[index - 2 * width] || !skin[index + 2 * width]) return 'other'
    xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my)
  }
  const [middle, apart] = [(xx + yy) / 2, Math.hypot((xx - yy) / 2, xy)]
  const long = Math.sqrt((middle + apart + group.length / 12) / (middle - apart + group.length / 12))
  return across > width * 0.085 || long > 2.6 ? 'other' : 'spot'
}

export const skinScore = (share: number) => Math.round(Math.max(0, Math.min(100, 100 - ((share - 0.01) / 0.14) * 100)))

/** The areas as drawn into the mask, with their number. */
export const skinAreas = (landmarks: Point[]) => [
  ...SKIN_AREAS.map((area, index) => ({ kind: index ? 2 : 1, points: area.map((point) => landmarks[point]) })),
  ...UNDER_EYES.map((area) => ({ kind: 3, points: area.map((point) => landmarks[point]) })),
]
