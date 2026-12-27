// Face measurements from named points, compared with published averages. No DOM here, so it can be tested in Node.

export type Point = { x: number; y: number }
export type Points = Record<string, Point>
export type Reference = 'male' | 'female'
export type View = 'front' | 'side'
type Norm = { mean: number; sd: number }
type SourceId = keyof typeof SOURCES

export const SOURCES = {
  shiraz: { label: '240 Iranian students aged 16 to 18, photos', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4598381/' },
  granada: { label: '100 Spanish adults, 3D photos', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6714104/' },
  manipal: { label: '200 South Indian adults', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3562989/' },
  nepal: { label: 'Nepali adults, X-rays', url: 'https://www.nepjol.info/index.php/JCMC/article/view/94179' },
} as const

export type Definition = {
  id: string
  view: View
  label: string
  explain: string
  unit: '°' | '%' | '×'
  norm?: Record<Reference, Norm>
  source?: SourceId
  /** True when the study gives lengths and the ratio and its spread were worked out from them. */
  derived?: boolean
  value: (points: Points) => number
  /** Lines to draw on the photo. */
  lines: [string, string][]
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const degrees = (radians: number) => (radians * 180) / Math.PI

/** Angle between two directions, 0 to 180. */
function between(ax: number, ay: number, bx: number, by: number) {
  const cosine = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by))
  return degrees(Math.acos(Math.max(-1, Math.min(1, cosine))))
}

/** Angle at `corner` between the lines to `a` and `b`. */
export const angleAt = (a: Point, corner: Point, b: Point) => between(a.x - corner.x, a.y - corner.y, b.x - corner.x, b.y - corner.y)

/** Distance along the up-down axis of the face, so a tilted head does not change it. */
function height(points: Points, from: string, to: string) {
  const { eyeOuterL: left, eyeOuterR: right } = points
  const width = distance(left, right)
  const down = { x: -(right.y - left.y) / width, y: (right.x - left.x) / width }
  return (points[to].x - points[from].x) * down.x + (points[to].y - points[from].y) * down.y
}

const third = (points: Points, from: string, to: string) => (height(points, from, to) / height(points, 'hairline', 'chin')) * 100

function eyeTilt(points: Points) {
  const { eyeInnerL, eyeInnerR, eyeOuterL, eyeOuterR } = points
  const base = Math.atan2(eyeInnerR.y - eyeInnerL.y, eyeInnerR.x - eyeInnerL.x)
  const right = base - Math.atan2(eyeOuterR.y - eyeInnerR.y, eyeOuterR.x - eyeInnerR.x)
  const left = Math.atan2(eyeOuterL.y - eyeInnerL.y, eyeInnerL.x - eyeOuterL.x) + base
  return degrees((right - left) / 2)
}

/** Below 180 when the middle of the face is in front of the forehead and chin, above 180 when it is behind. */
function convexity({ glabella, noseBase, pogonion, noseTip, tragus }: Points) {
  const angle = angleAt(glabella, noseBase, pogonion)
  const along = (noseBase.y - glabella.y) / (pogonion.y - glabella.y)
  const lineX = glabella.x + (pogonion.x - glabella.x) * along
  const facing = Math.sign(noseTip.x - tragus.x)
  return (noseBase.x - lineX) * facing >= 0 ? angle : 360 - angle
}

/** How far the lower lip is in front of (+) or behind (-) the line from nose tip to chin. */
function lipToLine({ noseTip, pogonion, lipLower, tragus }: Points) {
  const length = distance(noseTip, pogonion)
  const cross = (pogonion.x - noseTip.x) * (lipLower.y - noseTip.y) - (pogonion.y - noseTip.y) * (lipLower.x - noseTip.x)
  return -(cross / length / length) * 100 * Math.sign(noseTip.x - tragus.x)
}

const same = (mean: number, sd: number) => ({ male: { mean, sd }, female: { mean, sd } })
const norm = (male: [number, number], female: [number, number]) => ({ male: { mean: male[0], sd: male[1] }, female: { mean: female[0], sd: female[1] } })

export const DEFINITIONS: Definition[] = [
  { id: 'upperThird', view: 'front', label: 'Upper third', explain: 'Hairline to brows, as a share of the whole face.', unit: '%', norm: norm([25.5, 2.2], [28.8, 2.5]), source: 'shiraz', derived: true, value: (p) => third(p, 'hairline', 'glabella'), lines: [['hairline', 'glabella']] },
  { id: 'middleThird', view: 'front', label: 'Middle third', explain: 'Brows to the base of the nose.', unit: '%', norm: norm([37.4, 2.4], [35.6, 2]), source: 'shiraz', derived: true, value: (p) => third(p, 'glabella', 'noseBase'), lines: [['glabella', 'noseBase']] },
  { id: 'lowerThird', view: 'front', label: 'Lower third', explain: 'Base of the nose to the chin.', unit: '%', norm: norm([37.1, 2.7], [35.6, 2]), source: 'shiraz', derived: true, value: (p) => third(p, 'noseBase', 'chin'), lines: [['noseBase', 'chin']] },
  { id: 'faceRatio', view: 'front', label: 'Face height to width', explain: 'Nose bridge to chin, divided by the width of the face.', unit: '×', norm: norm([0.89, 0.07], [0.93, 0.06]), source: 'granada', derived: true, value: (p) => height(p, 'nasion', 'chin') / distance(p.faceL, p.faceR), lines: [['nasion', 'chin'], ['faceL', 'faceR']] },
  { id: 'eyeSpacing', view: 'front', label: 'Eye spacing', explain: 'Gap between the inner corners, as a share of the outer corners.', unit: '%', norm: norm([36, 3], [36.2, 3]), source: 'granada', derived: true, value: (p) => (distance(p.eyeInnerL, p.eyeInnerR) / distance(p.eyeOuterL, p.eyeOuterR)) * 100, lines: [['eyeInnerL', 'eyeInnerR']] },
  { id: 'eyeTilt', view: 'front', label: 'Eye tilt', explain: 'How much higher the outer eye corners are than the inner ones.', unit: '°', norm: norm([5.05, 2.47], [6.1, 2.85]), source: 'manipal', value: eyeTilt, lines: [['eyeInnerL', 'eyeOuterL'], ['eyeInnerR', 'eyeOuterR']] },
  { id: 'eyesToNose', view: 'front', label: 'Eye gap to nose width', explain: 'Gap between the eyes, divided by the width of the nose.', unit: '×', norm: norm([0.89, 0.13], [1.01, 0.11]), source: 'granada', value: (p) => distance(p.eyeInnerL, p.eyeInnerR) / distance(p.noseL, p.noseR), lines: [['eyeInnerL', 'eyeInnerR'], ['noseL', 'noseR']] },
  { id: 'mouthToNose', view: 'front', label: 'Mouth to nose width', explain: 'Width of the mouth, divided by the width of the nose.', unit: '×', norm: norm([1.4, 0.18], [1.52, 0.16]), source: 'granada', derived: true, value: (p) => distance(p.mouthL, p.mouthR) / distance(p.noseL, p.noseR), lines: [['mouthL', 'mouthR'], ['noseL', 'noseR']] },
  { id: 'lips', view: 'front', label: 'Lip fullness', explain: 'Height of the lips, divided by the width of the mouth.', unit: '×', norm: norm([0.26, 0.08], [0.25, 0.06]), source: 'granada', value: (p) => distance(p.lipTop, p.lipBottom) / distance(p.mouthL, p.mouthR), lines: [['lipTop', 'lipBottom'], ['mouthL', 'mouthR']] },
  { id: 'jawWidth', view: 'front', label: 'Jaw width', explain: 'Width at the jaw corners, as a share of the width of the face.', unit: '%', norm: norm([84.1, 5.7], [83.9, 7.2]), source: 'granada', derived: true, value: (p) => (distance(p.jawL, p.jawR) / distance(p.faceL, p.faceR)) * 100, lines: [['jawL', 'jawR'], ['faceL', 'faceR']] },
  { id: 'neck', view: 'front', label: 'Neck width', explain: 'Width of the neck, as a share of the jaw width.', unit: '%', value: (p) => (distance(p.neckL, p.neckR) / distance(p.jawL, p.jawR)) * 100, lines: [['neckL', 'neckR'], ['jawL', 'jawR']] },

  { id: 'nasofrontal', view: 'side', label: 'Forehead to nose', explain: 'Angle at the nose bridge (nasofrontal angle).', unit: '°', norm: norm([138.2, 7.86], [140.7, 5.1]), source: 'shiraz', value: (p) => angleAt(p.glabella, p.nasion, p.noseTip), lines: [['glabella', 'nasion'], ['nasion', 'noseTip']] },
  { id: 'noseAngle', view: 'side', label: 'Nose tip angle', explain: 'Angle between the bridge and the underside of the nose. Smaller means the nose sticks out more.', unit: '°', norm: norm([79.6, 5.1], [84.7, 4.9]), source: 'shiraz', value: (p) => between(p.nasion.x - p.noseTip.x, p.nasion.y - p.noseTip.y, p.noseBase.x - p.columella.x, p.noseBase.y - p.columella.y), lines: [['nasion', 'noseTip'], ['columella', 'noseBase']] },
  { id: 'nasolabial', view: 'side', label: 'Nose to upper lip', explain: 'Angle under the nose (nasolabial angle).', unit: '°', norm: norm([107.28, 11.96], [111.2, 7.9]), source: 'shiraz', value: (p) => angleAt(p.columella, p.noseBase, p.lipUpper), lines: [['columella', 'noseBase'], ['noseBase', 'lipUpper']] },
  { id: 'mentolabial', view: 'side', label: 'Lower lip to chin', explain: 'Angle in the fold above the chin (mentolabial angle).', unit: '°', norm: norm([129.3, 7.23], [132.2, 9.5]), source: 'shiraz', value: (p) => angleAt(p.lipLower, p.chinFold, p.pogonion), lines: [['lipLower', 'chinFold'], ['chinFold', 'pogonion']] },
  { id: 'convexity', view: 'side', label: 'Profile convexity', explain: 'Forehead, base of the nose and chin. 180° is a straight profile.', unit: '°', norm: norm([165.17, 4.51], [165.9, 4.1]), source: 'shiraz', value: convexity, lines: [['glabella', 'noseBase'], ['noseBase', 'pogonion']] },
  { id: 'totalConvexity', view: 'side', label: 'Profile with nose', explain: 'Forehead, nose tip and chin. Smaller means a more projected nose.', unit: '°', norm: norm([137.85, 3.95], [139.2, 4]), source: 'shiraz', value: (p) => angleAt(p.glabella, p.noseTip, p.pogonion), lines: [['glabella', 'noseTip'], ['noseTip', 'pogonion']] },
  { id: 'middleAngle', view: 'side', label: 'Midface height', explain: 'Nose bridge to nose base, seen from the ear.', unit: '°', norm: norm([27.01, 2.33], [28.9, 2.4]), source: 'shiraz', value: (p) => angleAt(p.nasion, p.tragus, p.noseBase), lines: [['tragus', 'nasion'], ['tragus', 'noseBase']] },
  { id: 'lowerAngle', view: 'side', label: 'Lower face height', explain: 'Nose base to chin, seen from the ear.', unit: '°', norm: norm([37.44, 2.61], [35.3, 2.6]), source: 'shiraz', value: (p) => angleAt(p.noseBase, p.tragus, p.menton), lines: [['tragus', 'noseBase'], ['tragus', 'menton']] },
  { id: 'jawAngle', view: 'side', label: 'Jaw angle', explain: 'Ear, jaw corner and chin (gonial angle). The average comes from X-rays, so compare it loosely.', unit: '°', norm: same(124.19, 6.85), source: 'nepal', value: (p) => angleAt(p.tragus, p.gonion, p.menton), lines: [['tragus', 'gonion'], ['gonion', 'menton']] },
  { id: 'neckAngle', view: 'side', label: 'Chin to neck', explain: 'Angle between the face and the underside of the chin (cervicomental angle).', unit: '°', norm: norm([100.44, 8.3], [97.2, 5.6]), source: 'shiraz', value: (p) => between(p.glabella.x - p.pogonion.x, p.glabella.y - p.pogonion.y, p.throat.x - p.menton.x, p.throat.y - p.menton.y), lines: [['glabella', 'pogonion'], ['menton', 'throat']] },
  { id: 'lipLine', view: 'side', label: 'Lower lip to E-line', explain: 'Distance from the line between nose tip and chin, as a share of that line. Minus means behind it.', unit: '%', value: lipToLine, lines: [['noseTip', 'pogonion']] },
]

export type Measured = { id: string; view: View; label: string; explain: string; text: string; average?: string; z?: number; score?: number; derived?: boolean; source?: SourceId; lines: [string, string][] }

const format = (value: number, unit: Definition['unit']) => (unit === '×' ? value.toFixed(2) : `${value.toFixed(unit === '°' ? 0 : 1)}${unit}`)

/**
 * 100 at the average, 78 at one standard deviation, 37 at two, 11 at three.
 * With 20 of these averaged, 9 in 10 people from the studies would get a harmony between 74 and 89.
 */
export const scoreFor = (z: number) => Math.round(100 * Math.exp(-((z / 2) ** 2)))

export function measure(view: View, points: Points, reference: Reference): Measured[] {
  return DEFINITIONS.filter((item) => item.view === view).map(({ id, label, explain, unit, norm: norms, derived, source, value, lines }) => {
    const result = value(points)
    const base = { id, view, label, explain, text: format(result, unit), derived, source, lines }
    if (!norms) return base
    const { mean, sd } = norms[reference]
    const z = (result - mean) / sd
    return { ...base, average: format(mean, unit), z, score: scoreFor(z) }
  })
}

/** Average distance between each point and the mirror image of its partner, as a share of the face width. */
export function asymmetry(landmarks: Point[], width: number, height: number) {
  const at = (index: number) => ({ x: landmarks[index].x * width, y: landmarks[index].y * height })
  const pairs = [[33, 263], [133, 362], [70, 300], [105, 334], [107, 336], [234, 454], [58, 288], [172, 397], [129, 358], [61, 291], [205, 425]]
  const middles = pairs.map(([l, r]) => ({ x: (at(l).x + at(r).x) / 2, y: (at(l).y + at(r).y) / 2 }))
  const faceWidth = distance(at(234), at(454))
  // Fit the midline through the pair centers, then see how far they stray from it and how level each pair is.
  const eyes = Math.atan2(at(263).y - at(33).y, at(263).x - at(33).x)
  const across = (point: Point) => point.x * Math.cos(eyes) + point.y * Math.sin(eyes)
  const down = (point: Point) => -point.x * Math.sin(eyes) + point.y * Math.cos(eyes)
  const center = middles.reduce((sum, point) => sum + across(point), 0) / middles.length
  const offsets = pairs.map(([l, r], index) => Math.hypot(across(middles[index]) - center, (down(at(l)) - down(at(r))) / 2))
  return (offsets.reduce((sum, value) => sum + value, 0) / offsets.length / faceWidth) * 100
}

export const NORWOOD = [
  { stage: 'I', label: 'No visible loss', score: 100 },
  { stage: 'II', label: 'Slight at the temples', score: 92 },
  { stage: 'III', label: 'Deep at the temples', score: 74 },
  { stage: 'IV', label: 'Front and crown', score: 55 },
  { stage: 'V', label: 'Thin band between them', score: 40 },
  { stage: 'VI', label: 'Front and crown joined', score: 28 },
  { stage: 'VII', label: 'Hair on the sides only', score: 20 },
] as const

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

export type Rating = { overall: number; harmony: number; front: number; side: number; skin?: number; hair?: number }

/** Every scored measurement in a view counts the same. Harmony is 70 parts, skin 20 and hair 10. */
export function rate(measured: Measured[], skin?: number, hair?: number): Rating {
  const view = (name: View) => average(measured.filter((item) => item.view === name && item.score !== undefined).map((item) => item.score!))
  const [front, side] = [view('front'), view('side')]
  const harmony = (front + side) / 2
  const parts: [number | undefined, number][] = [[harmony, 70], [skin, 20], [hair, 10]]
  const used = parts.filter((part): part is [number, number] => part[0] !== undefined)
  const overall = used.reduce((sum, [value, weight]) => sum + value * weight, 0) / used.reduce((sum, [, weight]) => sum + weight, 0)
  const round = (value?: number) => (value === undefined ? undefined : Math.round(value))
  return { overall: Math.round(overall), harmony: Math.round(harmony), front: Math.round(front), side: Math.round(side), skin: round(skin), hair: round(hair) }
}
