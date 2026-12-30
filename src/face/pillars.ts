// Four pillars from the measurements and one overall score. 5 is the average person. No DOM here.
import { DEFINITIONS, GROUPS, NORWOOD, matchFor, normFor, type Group, type Measured, type Reference, type View } from './measure.ts'
import type { Background } from './averages.ts'

export type Pillar = 'harmony' | 'features' | 'angularity' | 'dimorphism'

export const PILLARS: { id: Pillar; label: string; short: string; explain: string }[] = [
  { id: 'harmony', label: 'Harmony', short: 'How well the parts fit together', explain: 'Compares the proportions and angles of the face and skull with the averages of real people. The closer they are together, the higher the score.' },
  { id: 'features', label: 'Features', short: 'Skin, hair and symmetry', explain: 'How clear the skin is, how full the hair is, and how alike the two halves of the face are.' },
  { id: 'angularity', label: 'Angularity', short: 'How sharp the jaw and chin are', explain: 'How clearly the jaw corner, the chin and the line under the chin show from the side. Sharper than average scores higher.' },
  { id: 'dimorphism', label: 'Dimorphism', short: 'How masculine or feminine it reads', explain: 'Rates seven areas, from the jaw and the brow ridge to the neck, by what differs between men and women. It shows how typical a face is for men or for women. It says nothing about who someone is.' },
]
/**
 * How much each pillar counts. In studies, and in the 100 rated faces this was checked with, typically feminine
 * features go together with higher ratings for women, while the same link is weak for men.
 */
export const SHARES: Record<Reference, Record<Pillar, number>> = {
  male: { harmony: 40, features: 25, angularity: 20, dimorphism: 15 },
  female: { harmony: 35, features: 25, angularity: 10, dimorphism: 30 },
}
/** People mostly see a face from the front, and the side is harder to read from a photo. */
export const VIEW_SHARE: Record<View, number> = { front: 70, side: 30 }
/** What is left of the side when the head was turned. */
const TURNED_SHARE = 12
/** Skin and hair are seen at once. Symmetry changes with every small turn of the head, so it counts least. */
export const FEATURE_SHARE = { skin: 50, hair: 35, symmetry: 15 }

export type Extras = { /** Share of the skin with marks, 0 to 1. */ marks?: number; /** Norwood stage, from 0. */ hair?: number; /** Left-right difference in percent. */ asymmetry?: number }
export type Rating = {
  overall: number
  /** Share of people with a lower overall score, 1 to 99. A rough estimate. */
  above: number
  pillars: Partial<Record<Pillar, number>>
  /** The same share as `above`, for each pillar. */
  ahead: Partial<Record<Pillar, number>>
  /** Harmony in each photo. */
  views: Partial<Record<View, number>>
  /** What harmony is made of: how close each category is to the average in each photo, 0 to 100. */
  parts: Record<View, Partial<Record<Group, number>>>
  /** How close each category is to the average, 0 to 100. */
  groups: Partial<Record<Group, number>>
  features: Partial<Record<keyof typeof FEATURE_SHARE, number>>
  /** Dimorphism in each area of the face, 0 to 10. */
  areas: Partial<Record<Area, number>>
}
/** `z` is the distance from the average in standard deviations. */
export type Scored = Pick<Measured, 'id' | 'view' | 'group' | 'z' | 'score'>

const clamp = (value: number, low = 0, high = 10) => Math.max(low, Math.min(high, value))
/**
 * Points for one standard deviation, and up to where the scale is even. After that the steps get smaller.
 * Set so that the average of four pillars moves 1.5 points for each of its own standard deviations: 1.5 / (0.57 * 0.87).
 */
const STEP = 3.05
const EDGE = 3.5
/** No face is flawless, so the scale ends at 9.6 and 0.4. */
const LIMIT = 4.6
/**
 * From a distance to the average person, in standard deviations, to a score. 5 is the average. Past 8.5 and below 1.5
 * every point is harder to reach than the one before, and 0 and 10 are never reached. The steps are wide enough
 * for the average of the four pillars to use the whole scale too, although few people are strong in all of them.
 */
export function scale(z: number) {
  const far = Math.abs(z) * STEP
  return 5 + Math.sign(z) * (far <= EDGE ? far : EDGE + (LIMIT - EDGE) * (1 - Math.exp(-(far - EDGE) / (LIMIT - EDGE))))
}
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
type Part = [value: number | undefined, weight: number]
const known = (parts: Part[]) => parts.filter((part): part is [number, number] => part[0] !== undefined)
const weighted = (parts: Part[]) => {
  const used = known(parts)
  return used.length ? used.reduce((sum, [value, weight]) => sum + value * weight, 0) / used.reduce((sum, [, weight]) => sum + weight, 0) : undefined
}
/**
 * Joins distances from the average into one. Being ahead in several things at once is rarer than in one, so the sum is
 * measured against its own spread. `link` is how much the parts go together anyway.
 */
export function blend(parts: Part[], link: number) {
  const used = known(parts)
  if (!used.length) return undefined
  const [sum, squares] = [used.reduce((all, [, weight]) => all + weight, 0), used.reduce((all, [, weight]) => all + weight ** 2, 0)]
  return used.reduce((all, [value, weight]) => all + value * weight, 0) / Math.sqrt((1 - link) * squares + link * sum ** 2)
}
const round = (value: number) => Math.round(value * 10) / 10

/**
 * Angularity is how clearly the edges of the lower face show: the jaw corner, the chin and the line under it. More (1) or
 * less (-1) than average is sharper. How wide a jaw is says something else, so that counts in dimorphism. The two values
 * under the chin share one vote. The same for men and women.
 */
export const SHARP: Record<string, { sign: 1 | -1; share: number }> = {
  jawAngle: { sign: -1, share: 1 }, chinAhead: { sign: 1, share: 1 }, neckAngle: { sign: -1, share: 0.5 }, throatLength: { sign: 1, share: 0.5 },
}
/** Says the same as another one in the list, so it would only count twice. */
const TWICE = ['lowerShare', 'middleToLower', 'jawToTemples', 'noseShape', 'outerCorner', 'middleThird']
/**
 * How far apart men and women are on a measurement, in standard deviations. Positive when it is larger in men.
 * The skull is left out, because thick hair makes a head look larger and the face on it smaller, for men and women alike.
 * So are the ears, because hair and the distance of the camera change how far they seem to stick out.
 */
export const APART: Record<string, number> = Object.fromEntries(DEFINITIONS.flatMap(({ id, group, norm }) => {
  if (!norm || group === 'head' || id === 'earOut' || TWICE.includes(id)) return []
  const apart = (norm.male.mean - norm.female.mean) / Math.sqrt((norm.male.sd ** 2 + norm.female.sd ** 2) / 2)
  return Math.abs(apart) >= 0.6 ? [[id, apart]] : []
}))
/**
 * Dimorphism is rated area by area, the bones of the lower face and the brow ridge first. `share` is how much an area
 * counts. Checked with 100 faces that people had rated for how masculine or feminine they look: the front values alone
 * go along with those ratings at 0.67 for men and 0.56 for women. `spread` is how far people differ in an area.
 * Brow thickness and hair would belong here too, but the points can't show them.
 */
export type Area = 'jaw' | 'ridge' | 'shape' | 'nose' | 'lips' | 'eyes' | 'neck'
export const AREAS: { id: Area; label: string; share: number; spread: number; from: string[] }[] = [
  { id: 'jaw', label: 'Jaw', share: 20, spread: 0.46, from: ['jawWidth', 'jawToEyes', 'jawAngle', 'lowerThird', 'lowerAngle', 'chinWidth'] },
  { id: 'ridge', label: 'Brow ridge', share: 20, spread: 0.5, from: ['nasofrontal', 'foreheadSlope'] },
  { id: 'shape', label: 'Face shape', share: 15, spread: 0.7, from: ['jawToTemples', 'templeWidth', 'cheekWidth', 'faceRatio'] },
  { id: 'nose', label: 'Nose', share: 10, spread: 0.61, from: ['bridgeWidth', 'eyesToNose', 'noseShape', 'dorsum'] },
  { id: 'lips', label: 'Lips', share: 10, spread: 0.8, from: ['lips'] },
  { id: 'eyes', label: 'Eyes and brow height', share: 8, spread: 0.62, from: ['browHeight', 'browEnd', 'eyeOpening', 'eyeTilt'] },
  { id: 'neck', label: 'Neck', share: 8, spread: 0.91, from: ['neckWidth'] },
]
/** How far apart men and women are on each value used in an area. Positive when it is larger in men. */
export const DIFFER: Record<string, number> = Object.fromEntries(AREAS.flatMap(({ from }) => from).map((id) => {
  const { male, female } = DEFINITIONS.find((item) => item.id === id)!.norm!
  return [id, (male.mean - female.mean) / male.sd]
}))

/** How one measurement pulls on angularity or dimorphism: positive is sharper, or more typical of the group. */
export function pull(pillar: 'angularity' | 'dimorphism', id: string, z: number, reference: Reference) {
  // One misplaced point should not decide a whole pillar.
  const safe = clamp(z, -2, 2)
  if (pillar === 'angularity') return SHARP[id] ? safe * SHARP[id].sign : undefined
  return DIFFER[id] === undefined ? undefined : safe * Math.sign(DIFFER[id]) * (reference === 'male' ? 1 : -1)
}

/** Parts of the same face go together a little, measured on the faces behind the averages. */
const LINK = { angularity: 0.1, features: 0.05 }
/** How far people really differ in the joined value, so one step means the same in every pillar. */
const SPREAD = 0.9
/**
 * Where the average man and woman behind the averages end up when their values are joined. Values that go together, and
 * the limit on far ones, move it a little away from 0. Taken off for everyone, so men and women
 * are scored alike and the average one gets a 5. Ordinary photos show skin less well than these, so Features starts a bit higher.
 */
const CENTER = { male: { harmony: -0.05, features: 0, angularity: 0 }, female: { harmony: 0.17, features: 0.22, angularity: 0.04 } }
function sharpness(items: Scored[], reference: Reference) {
  const parts = items.flatMap(({ id, z }): Part[] => {
    const value = z === undefined ? undefined : pull('angularity', id, z, reference)
    return value === undefined ? [] : [[value, SHARP[id].share]]
  })
  return parts.length < 2 ? undefined : blend(parts, LINK.angularity)! / SPREAD - CENTER[reference].angularity
}
/** The average of seven areas moves less than one value would, so each area gets wider steps to use the whole scale. */
const WIDE = 1.3
/** The score of each area, 0 to 10. Inside an area, what differs more between men and women counts more. */
function areasOf(items: Scored[], reference: Reference): Partial<Record<Area, number>> {
  return Object.fromEntries(AREAS.flatMap(({ id, from, spread }) => {
    const value = weighted(items.flatMap((item): Part[] => (item.z === undefined || !from.includes(item.id) ? [] : [[pull('dimorphism', item.id, item.z, reference), Math.abs(DIFFER[item.id])]])))
    return value === undefined ? [] : [[id, scale((value / spread) * WIDE)]]
  }))
}
/** The average of the areas by their share, once enough of the face could be measured. */
const dimorphismOf = (areas: Partial<Record<Area, number>>) => (AREAS.reduce((sum, { id, share }) => sum + (areas[id] === undefined ? 0 : share), 0) < 40 ? undefined : weighted(AREAS.map(({ id, share }) => [areas[id], share])))

/** Set by looking at test photos. A full hairline is common, so it adds little, and clear loss takes more away. */
const HAIR = [0.8, 0.5, -0.5, -1.1, -1.7, -2.1, -2.2]
/** 0% is clear skin, 0.3% a few spots, 4% clear acne. A photo can't show more than clear. Set on the skin of the faces behind the averages. */
export const skinAt = (marks: number) => Math.max(-2.8, 1.2 - 1.2 * Math.log(1 + (marks * 100) / 0.15))
/** The faces behind the averages differ by 0.35% between left and right, and ordinary photos a little more. */
export const symmetryAt = (percent: number) => clamp(-Math.log2(Math.max(percent, 0.05) / 0.38) / 0.75, -2.8, 2.5)

/**
 * Average and spread of the raw harmony of the people behind the averages. They were photographed in a studio, and an
 * ordinary photo is a little less exact, so a little less is still ordinary. Matches can't go above 100, so there is less room above the average than below it.
 */
const NORMAL = { front: [85.8, 5.6, 4], side: [86.4, 7, 4.2] } as const
/** Every value exactly at the average is no real face, so harmony ends here. */
const MOST = 2.4

/** A strong jaw seen from the front, which is no flaw in men. */
const SHARP_TOO: Record<string, 1 | -1> = { jawWidth: 1, jawToEyes: 1, faceToJaw: -1, lowerToJaw: -1 }
/** How close one value is to the average, 0 to 100. What is sharper than average, or clearly more typical of men or women, is no flaw. It costs half as much harmony. */
export function closeness({ id, z, score }: Scored, reference: Reference) {
  if (z === undefined) return score!
  const jaw = SHARP[id] ? SHARP[id].sign : reference === 'male' ? SHARP_TOO[id] : undefined
  const typical = Math.abs(APART[id] ?? 0) >= 0.8 ? Math.sign(APART[id]) * (reference === 'male' ? 1 : -1) : undefined
  return [jaw, typical].some((sign) => sign && z * sign > 0) ? matchFor(z / 2) : score!
}

/** The points a measurement needs. Left and right count as one. */
const POINTS: Record<string, string[]> = Object.fromEntries(DEFINITIONS.map(({ id, lines }) => [id, [...new Set(lines.flat().map((point) => point.replace(/[LR]$/, '')))]]))
/** The most one point can take away from the match of a photo, out of 100. */
const ONE_POINT = 2

type Shape = { value?: number; /** The point that takes away the most, and how much of the match. */ worst?: string; cost: number }
/** Hair hides the skull, so the head counts half as much as the parts that can be seen. */
export function shapeOf(items: Scored[], view: View, reference: Reference): Shape {
  const used = items.filter((item) => item.view === view && item.score !== undefined).map((item) => ({ id: item.id, group: item.group, match: closeness(item, reference) }))
  const match = (list: typeof used) => weighted(GROUPS.map(({ id }) => {
    const scores = list.filter((item) => item.group === id).map((item) => item.match)
    return [scores.length ? average(scores) : undefined, id === 'head' ? 0.5 : 1]
  }))
  const all = match(used)
  if (all === undefined) return { cost: 0 }
  // One point can be part of six measurements. If it sits wrong, all six are wrong for the same reason, so what it
  // costs is only counted once: the photo is also looked at without that point.
  let [best, worst] = [all, undefined as string | undefined]
  for (const point of new Set(used.flatMap(({ id }) => POINTS[id]))) {
    const rest = used.filter(({ id }) => !POINTS[id].includes(point))
    const value = rest.length >= used.length / 2 ? match(rest)! : 0
    if (value > best) { best = value; worst = point }
  }
  return { value: Math.max(all, best - ONE_POINT), worst, cost: best - all }
}

/** The two values that shrink together when the head is not fully sideways. */
const NOSE_DEPTH = ['noseDepth', 'wingDepth']
export const isTurned = (items: Scored[]) => { const nose = items.filter(({ id, z }) => NOSE_DEPTH.includes(id) && z !== undefined); return nose.length === 2 && nose.every(({ z }) => z! < -1.6) }

/** What looks wrong in a photo: a point that ruins several values on its own, or a head that is not sideways. */
export type Doubt = { view: View; point: string } | { view: 'side'; turned: true }
export function doubts(items: Scored[], reference: Reference): Doubt[] {
  const points = (['front', 'side'] as const).flatMap((view): Doubt[] => {
    const { worst, cost } = shapeOf(items, view, reference)
    return worst && cost > 9 ? [{ view, point: worst }] : []
  })
  return isTurned(items) ? [...points.filter(({ view }) => view === 'front'), { view: 'side', turned: true }] : points
}

/** Share of a bell curve below `z`, 0 to 1. */
function below(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const tail = 0.39894228 * Math.exp((-z * z) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return z > 0 ? 1 - tail : tail
}

/** Everything as a distance from the average person. */
function exact(items: Scored[], reference: Reference, { marks, hair, asymmetry }: Extras) {
  const raw = { front: shapeOf(items, 'front', reference).value, side: shapeOf(items, 'side', reference).value }
  const place = (value: number | undefined, [mean, under, over]: readonly [number, number, number]) => (value === undefined ? undefined : Math.min(MOST, (value - mean) / (value < mean ? under : over)))
  const views = { front: place(raw.front, NORMAL.front), side: place(raw.side, NORMAL.side) }
  for (const view of ['front', 'side'] as const) if (views[view] !== undefined) views[view] -= CENTER[reference].harmony
  const features = {
    skin: marks === undefined ? undefined : skinAt(marks),
    hair: hair === undefined || reference === 'female' ? undefined : HAIR[Math.min(hair, NORWOOD.length - 1)],
    symmetry: asymmetry === undefined ? undefined : symmetryAt(asymmetry),
  }
  const pillars: Partial<Record<Pillar, number>> = {
    features: blend([[features.skin, FEATURE_SHARE.skin], [features.hair, FEATURE_SHARE.hair], [features.symmetry, FEATURE_SHARE.symmetry]], LINK.features),
    angularity: sharpness(items, reference),
  }
  if (pillars.features !== undefined) pillars.features -= CENTER[reference].features
  const areas = areasOf(items, reference)
  const score = (z: number | undefined) => (z === undefined ? undefined : scale(z))
  // Every score is the average of the ones right below it, so each number can be explained by the next.
  const scores: Partial<Record<Pillar, number>> = {
    harmony: weighted([[score(views.front), VIEW_SHARE.front], [score(views.side), isTurned(items) ? TURNED_SHARE : VIEW_SHARE.side]]),
    features: score(pillars.features), angularity: score(pillars.angularity), dimorphism: dimorphismOf(areas),
  }
  return { views, features, areas, pillars, scores, overall: overallOf(scores, reference) }
}
/** The plain average of the four scores, by their weight. So it always lies between the lowest and the highest one. */
const overallOf = (scores: Partial<Record<Pillar, number>>, reference: Reference) => weighted(PILLARS.map(({ id }) => [scores[id], SHARES[reference][id]])) ?? 5
/** Average and spread of the overall score of the people behind the averages. */
const PEOPLE = [5.6, 1.15] as const

/** The same for harmony. */
const EVEN = [5.8, 2] as const
const TYPICAL = [5.1, 1.6] as const

/** The overall score for four pillar scores, for the example on the start page. */
export const together = (pillars: Partial<Record<Pillar, number>>, reference: Reference) => round(overallOf(pillars, reference))

const scaled = <K extends string>(values: Partial<Record<K, number>>) => Object.fromEntries(Object.entries(values).flatMap(([id, value]) => (value === undefined ? [] : [[id, round(scale(value as number))]]))) as Partial<Record<K, number>>

const percent = (z: number) => clamp(Math.round(below(z) * 100), 1, 99)

const partsOf = (items: Scored[], view: View, reference: Reference): Partial<Record<Group, number>> => Object.fromEntries(GROUPS.flatMap(({ id }) => {
  const scores = items.filter((item) => item.view === view && item.group === id && item.score !== undefined).map((item) => closeness(item, reference))
  return scores.length ? [[id, Math.round(average(scores))]] : []
}))

export function rate(items: Scored[], reference: Reference, extras: Extras = {}): Rating {
  const { views, features, areas, pillars, scores, overall } = exact(items, reference, extras)
  return {
    overall: round(overall),
    above: percent((overall - PEOPLE[0]) / PEOPLE[1]),
    pillars: Object.fromEntries(Object.entries(scores).flatMap(([id, value]) => (value === undefined ? [] : [[id, round(value)]]))),
    ahead: Object.fromEntries(Object.entries(pillars).flatMap(([id, z]) => (z === undefined ? [] : [[id, percent(z)]])).concat(scores.harmony === undefined ? [] : [['harmony', percent((scores.harmony - EVEN[0]) / EVEN[1])]], scores.dimorphism === undefined ? [] : [['dimorphism', percent((scores.dimorphism - TYPICAL[0]) / TYPICAL[1])]])),
    views: scaled(views),
    features: scaled(features),
    areas: Object.fromEntries(Object.entries(areas).map(([id, value]) => [id, round(value)])),
    parts: { front: partsOf(items, 'front', reference), side: partsOf(items, 'side', reference) },
    groups: Object.fromEntries(GROUPS.flatMap(({ id }) => {
      const scores = items.filter((item) => item.group === id && item.score !== undefined).map((item) => item.score!)
      return scores.length ? [[id, Math.round(average(scores))]] : []
    })),
  }
}
/** How rare a high overall score is: one in this many people. From 50,000 random pairs of the front faces and side heads. */
const RARE = [[7.8, 60], [8.2, 250], [8.7, 2500], [9, 20000]] as const
export function oneIn(overall: number) {
  const next = Math.max(1, RARE.findIndex(([score]) => score >= overall))
  if (overall >= 9) return RARE[3][1]
  const [[from, few], [to, many]] = [RARE[next - 1], RARE[next]]
  const exactly = few * (many / few) ** ((overall - from) / (to - from))
  const step = 10 ** Math.floor(Math.log10(exactly))
  return Math.round(exactly / step) * step
}
/** "About 1 in 200" from 8 up, "Top 8%" above the middle, "Higher than 30%" below it. */
export const standing = ({ above, overall }: Pick<Rating, 'above'> & { overall?: number }) => {
  if (overall !== undefined && overall >= 8) return `About 1 in ${oneIn(overall).toLocaleString('en-US')}`
  const top = 100 - above
  return above >= 50 ? `Top ${top >= 10 ? Math.round(top / 5) * 5 : top}%` : `Higher than ${Math.max(above >= 10 ? Math.round(above / 5) * 5 : above, 1)}% of people`
}

/** Rates saved values again, so old and new results are always scored the same way. */
export const rateSaved = (readings: Record<string, number>, reference: Reference, extras: Extras = {}, background?: Background) => rate(scoredFrom(readings, reference, background), reference, extras)

export function scoredFrom(readings: Record<string, number>, reference: Reference, background?: Background): Scored[] {
  return DEFINITIONS.flatMap(({ id, view, group, norm, limits }) => {
    const [value, own] = [readings[id], normFor({ id, norm }, reference, background)]
    if (value === undefined || !own || (limits && (value < limits.low || value > limits.high))) return []
    const z = (value - own.mean) / own.sd
    return [{ id, view, group, z, score: matchFor(z) }]
  })
}

/** What an ordinary measurement scores, close to the raw harmony of an ordinary face. */
const ORDINARY = NORMAL.front[0]
export type Impact = { item: Measured; points: number }

/** What each measurement adds to or takes from the overall score, next to an ordinary value for it. */
export function impacts(measured: Measured[], reference: Reference, extras: Extras = {}): Impact[] {
  const used = measured.filter((item) => item.score !== undefined)
  const { overall } = exact(used, reference, extras)
  return used.map((item) => ({ item, points: overall - exact(used.map((other) => (other === item ? { ...item, z: 0, score: ORDINARY } : other)), reference, extras).overall }))
    .sort((a, b) => b.points - a.points)
}
