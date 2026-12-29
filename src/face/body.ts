// Height and build, only when someone fills them in, and one score that joins them with the face. No DOM here.
import type { Reference } from './measure.ts'

export type Body = { /** Centimeters. */ height?: number; /** Kilograms. */ weight?: number; /** Percent. */ fat?: number }
export type BodyRating = { height?: number; build?: number; bmi?: number; /** Why the build is not scored. */ note?: string }
export const BODY_LIMITS = { height: [120, 230], weight: [30, 250], fat: [2, 65] } as const

/** The face predicts how attractive people find a whole person best, so it counts most (Currie and Little, 2009). */
export const BODY_SHARE: Record<Reference, { face: number; height: number; build: number }> = {
  male: { face: 60, height: 15, build: 25 },
  female: { face: 65, height: 5, build: 30 },
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const round = (value: number) => Math.round(value * 10) / 10

/** The best range is flat, and the score falls slowly on both sides. 5 is about an average adult. */
type Range = { best: number; from: number; to: number; below: number; above: number; /** Lower than this is not healthy, so it is not scored. */ stop: number }
const FAT: Record<Reference, Range> = { male: { best: 8, from: 10, to: 16, below: 0.4, above: 0.25, stop: 6 }, female: { best: 8, from: 19, to: 26, below: 0.4, above: 0.21, stop: 15 } }
const BMI: Record<Reference, Range> = { male: { best: 7.5, from: 22, to: 27, below: 0.6, above: 0.9, stop: 18.5 }, female: { best: 7.5, from: 18.5, to: 23.5, below: 0.6, above: 0.41, stop: 18.5 } }
const inRange = (value: number, { best, from, to, below, above }: Range) => clamp(best - Math.max(0, from - value) * below - Math.max(0, value - to) * above, 1, 10)

/** Taller men are preferred up to about two spreads above average, and then it levels off. For women height hardly matters. */
const heightScore = (height: number, reference: Reference) => (reference === 'male'
  ? clamp(5 + 1.25 * Math.min(2.2, (height - 175.3) / 7.5), 1.5, 7.75)
  : clamp(6.5 - 0.8 * ((height - 167) / 9) ** 2, 3, 6.5))

export function rateBody({ height, weight, fat }: Body, reference: Reference): BodyRating {
  const result: BodyRating = {}
  if (height) result.height = round(heightScore(height, reference))
  const bmi = height && weight ? weight / (height / 100) ** 2 : undefined
  if (bmi) result.bmi = round(bmi)
  if ((fat !== undefined && fat < FAT[reference].stop) || (bmi !== undefined && bmi < BMI[reference].stop)) {
    return { ...result, note: 'This is below the healthy range, so the build is not scored. Lower is not better here. If this is your real weight, talk to a doctor.' }
  }
  const parts: [number, number][] = [
    ...(fat !== undefined ? [[inRange(fat, FAT[reference]), 65] as [number, number]] : []),
    // Muscle raises the BMI too, so body fat says more when it is known.
    ...(bmi !== undefined ? [[inRange(bmi, BMI[reference]), 35] as [number, number]] : []),
  ]
  if (parts.length) result.build = round(parts.reduce((sum, [value, share]) => sum + value * share, 0) / parts.reduce((sum, [, share]) => sum + share, 0))
  return result
}

/** Face, height and build together. Undefined without height or build, because then it is only the face. */
export function combined(face: number, { height, build }: BodyRating, reference: Reference): number | undefined {
  if (height === undefined && build === undefined) return undefined
  const share = BODY_SHARE[reference]
  const used = ([[face, share.face], [height, share.height], [build, share.build]] as [number | undefined, number][]).filter((part): part is [number, number] => part[0] !== undefined)
  // The same way the four pillars are joined: a weak part pulls more than a strong one lifts.
  return round(Math.exp(used.reduce((sum, [value, weight]) => sum + weight * Math.log(Math.max(0.5, value)), 0) / used.reduce((sum, [, weight]) => sum + weight, 0)))
}

/** Only what both people have, so nobody gains or loses from a value the other one did not fill in. */
export function shared(a: Body, b: Body): [Body, Body] {
  const both = (['height', 'weight', 'fat'] as const).filter((id) => a[id] !== undefined && b[id] !== undefined)
  const pick = (body: Body): Body => Object.fromEntries(both.map((id) => [id, body[id]]))
  return [pick(a), pick(b)]
}
