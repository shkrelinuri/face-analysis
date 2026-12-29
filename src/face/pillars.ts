// Four pillars from the measurements, each from 0 to 10 with 5 as the average, and one overall score. No DOM here.
import { PHOTO } from './photo.ts'
import { DEFINITIONS, GROUPS, NORWOOD, matchFor, normFor, type Group, type Measured, type Reference, type View } from './measure.ts'

export type Pillar = 'harmony' | 'features' | 'angularity' | 'dimorphism'

/**
 * Harmony counts most, because closeness to the average has the best support in studies. Masculinity in men
 * has mixed support, so dimorphism counts least. The exact shares are a choice made for this app.
 */
export const PILLARS: { id: Pillar; label: string; share: number; short: string; explain: string }[] = [
  { id: 'harmony', label: 'Harmony', share: 40, short: 'How well the parts fit together', explain: 'Compares the proportions and angles of your face and skull with the averages of published studies. The closer they are together, the higher the score.' },
  { id: 'features', label: 'Features', share: 25, short: 'Skin, hair and symmetry', explain: 'How clear the skin is, how full the hair is, and how alike the two halves of the face are.' },
  { id: 'angularity', label: 'Angularity', share: 20, short: 'How sharp the jaw and chin are', explain: 'Jaw width and angle, chin projection and the line under the chin. Sharper than average scores higher.' },
  { id: 'dimorphism', label: 'Dimorphism', share: 15, short: 'How masculine or feminine it reads', explain: 'Uses the measurements that differ most between men and women in the studies. It shows how typical a face is for the group you compare with. It says nothing about who someone is.' },
]
export const VIEW_SHARE: Record<View, number> = { front: 65, side: 35 }
export const FEATURE_SHARE = { skin: 45, hair: 30, symmetry: 25 }

export type Extras = { /** Share of the skin with marks, 0 to 1. */ marks?: number; /** Norwood stage, from 0. */ hair?: number; /** Left-right difference in percent. */ asymmetry?: number }
export type Rating = {
  overall: number
  /** Share of people with a lower overall score, 5 to 95 in steps of 5. A rough estimate. */
  above: number
  pillars: Partial<Record<Pillar, number>>
  /** Harmony in each photo. */
  views: Partial<Record<View, number>>
  /** How close each category is to the average, 0 to 100. */
  groups: Partial<Record<Group, number>>
  features: Partial<Record<keyof typeof FEATURE_SHARE, number>>
}
/** `z` is the distance from the average in standard deviations. */
export type Scored = Pick<Measured, 'id' | 'view' | 'group' | 'z' | 'score'>

/** Parts of the same jaw go together a little, so they say less than separate measurements would. */
const TOGETHER = 0.1
/** Average and spread of the raw harmony of ordinary people in photos, from the photos behind PHOTO. */
const NORMAL = { front: [85, 6], side: [82, 7], both: [84, 5] } as const
/** The same for the overall score. Four pillars even each other out, so a high overall score is rarer than one high pillar. */
const OVERALL = [5, 0.75] as const

const clamp = (value: number, low = 0, high = 10) => Math.max(low, Math.min(high, value))
/** 5 at the average and 1.25 more for each standard deviation. */
export const scale = (z: number) => clamp(5 + 1.25 * z)
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const weighted = (parts: [number | undefined, number][]) => {
  const used = parts.filter((part): part is [number, number] => part[0] !== undefined)
  return used.length ? used.reduce((sum, [value, weight]) => sum + value * weight, 0) / used.reduce((sum, [, weight]) => sum + weight, 0) : undefined
}
const round = (value: number) => Math.round(value * 10) / 10

/** What makes a jaw read as sharp: more (1) or less (-1) of it than average. A wide jaw is only counted for men. */
export const SHARP: Record<string, { sign: 1 | -1; menOnly?: boolean }> = {
  jawWidth: { sign: 1, menOnly: true }, faceToJaw: { sign: -1, menOnly: true }, jawAngle: { sign: -1 }, chinAhead: { sign: 1 }, neckAngle: { sign: -1 },
}
/**
 * How far apart men and women are on a measurement, in standard deviations of a photo. Positive when it is larger in men.
 * Only from studies with adults: the Shiraz group was 16 to 18, an age when faces are still growing apart.
 * The skull is left out, because thick hair makes a head look larger and the face on it smaller, for men and women alike.
 */
export const APART: Record<string, number> = Object.fromEntries(DEFINITIONS.flatMap(({ id, group, norm, source }) => {
  if (!norm?.male || !norm.female || source === 'shiraz' || group === 'head') return []
  const apart = (norm.male.mean - norm.female.mean) / Math.sqrt((norm.male.sd ** 2 + norm.female.sd ** 2) / 2)
  // What is hard to read from a photo says less.
  return Math.abs(apart) >= 0.3 ? [[id, apart / (PHOTO[id]?.[1] ?? 1.2)]] : []
}))

/** How one measurement pulls on angularity or dimorphism: positive is sharper, or more typical of the group. */
export function pull(pillar: 'angularity' | 'dimorphism', id: string, z: number, reference: Reference) {
  // One misplaced point should not decide a whole pillar.
  const safe = clamp(z, -2.5, 2.5)
  if (pillar === 'angularity') { const part = SHARP[id]; return part && (reference === 'male' || !part.menOnly) ? safe * part.sign : undefined }
  return APART[id] === undefined ? undefined : safe * Math.sign(APART[id]) * (reference === 'male' ? 1 : -1)
}

/** Many small signs in the same direction are rarer than one, so the total is measured against its own spread. */
function combine(pillar: 'angularity' | 'dimorphism', items: Scored[], reference: Reference) {
  const parts = items.flatMap(({ id, z }) => {
    const value = z === undefined ? undefined : pull(pillar, id, z, reference)
    return value === undefined ? [] : [{ value, weight: pillar === 'dimorphism' ? Math.abs(APART[id]) : 1 }]
  })
  if (parts.length < 2) return undefined
  const [sum, squares] = [parts.reduce((all, { weight }) => all + weight, 0), parts.reduce((all, { weight }) => all + weight ** 2, 0)]
  return scale(parts.reduce((all, { value, weight }) => all + value * weight, 0) / Math.sqrt((1 - TOGETHER) * squares + TOGETHER * sum ** 2))
}

/** No study gives an average for these three, so the scales were set by looking at about 30 test photos. */
const HAIR = [6.5, 6, 4.5, 3.5, 2.5, 2, 2]
/** 0% is clear skin, 1% a few spots, 4% clear acne. A photo can't show more than clear, so 7.5 is the most. */
export const skinScale = (marks: number) => clamp(7.5 - 1.85 * Math.log(1 + (marks * 100) / 0.35), 1, 7.5)
export const symmetryScale = (percent: number) => clamp(5 - 2 * Math.log2(Math.max(percent, 0.1) / 0.9), 1, 9)

/** Jaw values that say the same as the sharp ones, seen from another side. */
const SHARP_TOO: Record<string, 1 | -1> = { jawToEyes: 1, lowerToJaw: -1 }
/** A jaw that is sharper than average is no flaw, so it costs half as much harmony as a softer one. */
function fit({ id, z, score }: Scored, reference: Reference) {
  const sign = SHARP[id] && (reference === 'male' || !SHARP[id].menOnly) ? SHARP[id].sign : reference === 'male' ? SHARP_TOO[id] : undefined
  return sign && z !== undefined && z * sign > 0 ? matchFor(z / 2) : score!
}
/** Hair hides the skull, so the head counts half as much as the parts that can be seen. */
const shapeOf = (items: Scored[], view: View, reference: Reference) => weighted(GROUPS.map(({ id }) => {
  const scores = items.filter((item) => item.view === view && item.group === id && item.score !== undefined).map((item) => fit(item, reference))
  return [scores.length ? average(scores) : undefined, id === 'head' ? 0.5 : 1]
}))

/** Bends the mean toward the weakest pillar, the way one weak spot stands out in a face. */
export function together(pillars: Partial<Record<Pillar, number>>) {
  const used = PILLARS.flatMap(({ id, share }) => (pillars[id] === undefined ? [] : [{ value: Math.max(0.5, pillars[id]), share }]))
  if (!used.length) return 0
  return Math.exp(used.reduce((sum, { value, share }) => sum + share * Math.log(value), 0) / used.reduce((sum, { share }) => sum + share, 0))
}

/** Share of a bell curve below `z`, 0 to 1. */
function below(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const tail = 0.39894228 * Math.exp((-z * z) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return z > 0 ? 1 - tail : tail
}

function exact(items: Scored[], reference: Reference, { marks, hair, asymmetry }: Extras) {
  const raw = { front: shapeOf(items, 'front', reference), side: shapeOf(items, 'side', reference) }
  const both = weighted([[raw.front, VIEW_SHARE.front], [raw.side, VIEW_SHARE.side]])
  const place = (value: number | undefined, [mean, sd]: readonly [number, number]) => (value === undefined ? undefined : scale((value - mean) / sd))
  const views = { front: place(raw.front, NORMAL.front), side: place(raw.side, NORMAL.side) }
  const features = {
    skin: marks === undefined ? undefined : skinScale(marks),
    hair: hair === undefined || reference === 'female' ? undefined : HAIR[Math.min(hair, NORWOOD.length - 1)],
    symmetry: asymmetry === undefined ? undefined : symmetryScale(asymmetry),
  }
  const pillars: Partial<Record<Pillar, number>> = {
    harmony: raw.front !== undefined && raw.side !== undefined ? place(both, NORMAL.both) : views.front ?? views.side,
    features: weighted([[features.skin, FEATURE_SHARE.skin], [features.hair, FEATURE_SHARE.hair], [features.symmetry, FEATURE_SHARE.symmetry]]),
    angularity: combine('angularity', items, reference),
    dimorphism: combine('dimorphism', items, reference),
  }
  return { views, features, pillars, overall: together(pillars) }
}

const rounded = <K extends string>(values: Partial<Record<K, number>>) => Object.fromEntries(Object.entries(values).flatMap(([id, value]) => (value === undefined ? [] : [[id, round(value as number)]]))) as Partial<Record<K, number>>

export function rate(items: Scored[], reference: Reference, extras: Extras = {}): Rating {
  const { views, features, pillars, overall } = exact(items, reference, extras)
  return {
    overall: round(overall),
    above: Math.round(clamp(below((overall - OVERALL[0]) / OVERALL[1]) * 100, 5, 95) / 5) * 5,
    pillars: rounded(pillars),
    views: rounded(views),
    features: rounded(features),
    groups: Object.fromEntries(GROUPS.flatMap(({ id }) => {
      const scores = items.filter((item) => item.group === id && item.score !== undefined).map((item) => item.score!)
      return scores.length ? [[id, Math.round(average(scores))]] : []
    })),
  }
}

/** Rates saved values again, so old and new results are always scored the same way. */
export function rateSaved(readings: Record<string, number>, reference: Reference, extras: Extras = {}): Rating {
  return rate(DEFINITIONS.flatMap(({ id, view, group, norm, limits }) => {
    const [value, own] = [readings[id], normFor({ id, norm }, reference)]
    if (value === undefined || !own || (limits && (value < limits.low || value > limits.high))) return []
    const z = (value - own.mean) / own.sd
    return [{ id, view, group, z, score: matchFor(z) }]
  }), reference, extras)
}

/** What an ordinary measurement scores, close to the raw harmony of an ordinary face. */
const ORDINARY = 82
export type Impact = { item: Measured; points: number }

/** What each measurement adds to or takes from the overall score, next to an ordinary value for it. */
export function impacts(measured: Measured[], reference: Reference, extras: Extras = {}): Impact[] {
  const used = measured.filter((item) => item.score !== undefined)
  const { overall } = exact(used, reference, extras)
  return used.map((item) => ({ item, points: overall - exact(used.map((other) => (other === item ? { ...item, z: 0, score: ORDINARY } : other)), reference, extras).overall }))
    .sort((a, b) => b.points - a.points)
}
