// Face measurements from named points, compared with published averages. No DOM here, so it can be tested in Node.

export type Point = { x: number; y: number }
export type Points = Record<string, Point>
export type Reference = 'male' | 'female'
export type View = 'front' | 'side'
export type Norm = { mean: number; sd: number }
export type Group = 'proportions' | 'eyes' | 'nose' | 'mouth' | 'jaw' | 'profile' | 'head'
export type SourceId = keyof typeof SOURCES

export const GROUPS: { id: Group; label: string }[] = [
  { id: 'proportions', label: 'Proportions' },
  { id: 'eyes', label: 'Eyes and brows' },
  { id: 'nose', label: 'Nose' },
  { id: 'mouth', label: 'Mouth' },
  { id: 'jaw', label: 'Jaw and chin' },
  { id: 'profile', label: 'Profile' },
  { id: 'head', label: 'Head and skull' },
]

export const SOURCES = {
  army: { label: 'US Army survey of 6,066 adults, measured one by one (ANSUR II)', short: 'US Army, 6,066 people', url: 'https://ph.health.mil/topics/workplacehealth/ergo/Pages/Anthropometric-Database.aspx' },
  airforce: { label: 'US Air Force survey of 2,420 men, side-view head positions', short: 'US Air Force, 2,420 men', url: 'https://github.com/hfelabs-boop/AnthropometricRepo' },
  niosh: { label: 'US government survey of 3,997 workers (NIOSH)', short: 'NIOSH, 3,997 people', url: 'https://nap.nationalacademies.org/resource/11815/Anthrotech_report.pdf' },
  cologne: { label: '369 adults, 3D photos, University of Cologne', short: 'Cologne, 369 people', url: 'https://kups.ub.uni-koeln.de/74922/' },
  shiraz: { label: '240 Iranian students aged 16 to 18, photos', short: 'Shiraz, 240 people', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4598381/' },
  manipal: { label: '200 South Indian adults', short: 'Manipal, 200 people', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3562989/' },
  granada: { label: '100 Spanish adults, 3D photos', short: 'Granada, 100 people', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6714104/' },
  nepal: { label: 'Nepali adults, X-rays', short: 'Nepal, X-rays', url: 'https://www.nepjol.info/index.php/JCMC/article/view/94179' },
} as const

/** A second study from nearby. It gives averages but no usable spread, so it is shown and not scored. */
export const CROATIA = { label: '110 Croatian students, profile photos', url: 'https://www.bib.irb.hr/330112' }

export type Definition = {
  id: string
  view: View
  group: Group
  label: string
  explain: string
  unit: '°' | '%' | '×'
  /** A study that only measured men has no entry for women. */
  norm?: Partial<Record<Reference, Norm>>
  source?: SourceId
  /** True when the study gives lengths, and the ratio and its spread were worked out from them. */
  derived?: boolean
  croatia?: Record<Reference, number>
  /** Outside these values a point is almost certainly in the wrong place, so nothing is scored until it is moved. */
  limits?: { low: number; high: number; point: string }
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
function convexity({ glabella, noseBase, pogonion, noseTip, throat }: Points) {
  const angle = angleAt(glabella, noseBase, pogonion)
  const along = (noseBase.y - glabella.y) / (pogonion.y - glabella.y)
  const lineX = glabella.x + (pogonion.x - glabella.x) * along
  const facing = Math.sign(noseTip.x - throat.x)
  return (noseBase.x - lineX) * facing >= 0 ? angle : 360 - angle
}

/** How far a point is in front of (+) or behind (-) the line between two others, in photo pixels. */
function ahead(points: Points, id: string, from: string, to: string) {
  const [a, b, p] = [points[from], points[to], points[id]]
  const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
  return (-cross / distance(a, b)) * Math.sign(points.noseTip.x - points.throat.x)
}

// In the Air Force survey, with the head level, the line from ear to nose bridge rises 15.4 degrees
// and the chin sits 1.5 degrees in front of the nose bridge. Both together level a tilted photo.
const EAR_TO_BRIDGE = (15.4 * Math.PI) / 180
const BRIDGE_TO_CHIN = (1.5 * Math.PI) / 180

/** Which way is forward and which way is up for a head that would be held level. */
export function headFrame({ tragus, nasion, menton, noseTip, throat }: Points): { forward: Point; up: Point } {
  const side = Math.sign(noseTip.x - throat.x) || 1
  const rise = Math.atan2(tragus.y - nasion.y, (nasion.x - tragus.x) * side) - EAR_TO_BRIDGE
  const lean = Math.atan2((nasion.x - menton.x) * side, menton.y - nasion.y) + BRIDGE_TO_CHIN
  const tilt = (rise - lean) / 2
  return { forward: { x: Math.cos(tilt) * side, y: -Math.sin(tilt) }, up: { x: -Math.sin(tilt) * side, y: -Math.cos(tilt) } }
}
const forwardBy = (points: Points, from: string, to: string) => { const { forward } = headFrame(points); return (points[to].x - points[from].x) * forward.x + (points[to].y - points[from].y) * forward.y }
const upBy = (points: Points, from: string, to: string) => { const { up } = headFrame(points); return (points[to].x - points[from].x) * up.x + (points[to].y - points[from].y) * up.y }

/** Difference in height between two points, positive when the first is higher. */
const raised = (points: Points, id: string, other: string) => height(points, id, other)
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const both = (value: (side: 'L' | 'R') => number) => (value('L') + value('R')) / 2
/** Sideways distance from the middle line of the eyes, as a share of the face width. */
function offCenter(points: Points, id: string) {
  const { eyeOuterL: left, eyeOuterR: right } = points
  const center = middle(points.eyeInnerL, points.eyeInnerR)
  const width = distance(left, right)
  return Math.abs(((points[id].x - center.x) * (right.x - left.x) + (points[id].y - center.y) * (right.y - left.y)) / width / distance(points.faceL, points.faceR)) * 100
}

type Pair = [number, number]
const norm = (male: Pair, female: Pair): Record<Reference, Norm> => ({ male: { mean: male[0], sd: male[1] }, female: { mean: female[0], sd: female[1] } })

/** The usual link between two lengths on the same face: large faces are large in most directions. */
const LINK = 0.3
/** Average and spread of A / B when a study only gives A and B. */
function ratio([a, sa]: Pair, [b, sb]: Pair, times = 1): Pair {
  const [ra, rb] = [sa / a, sb / b]
  const mean = (a / b) * times
  return [mean, mean * Math.sqrt(ra * ra + rb * rb - 2 * LINK * ra * rb)]
}
const share = (male: [Pair, Pair], female: [Pair, Pair], times = 1) => norm(ratio(...male, times), ratio(...female, times))

// Lengths in millimeters from the studies: [average, standard deviation], men then women.
// Two Shiraz values are sums: the philtrum is upper lip length minus its red part, the height is nose length plus lower face.
const NIOSH = {
  face: [[143.5, 6.9], [135.1, 6.5]], jaw: [[120.4, 10.4], [110.1, 8.9]], height: [[122.7, 7], [113.4, 6.1]],
  nose: [[36.6, 4.1], [33.2, 3.9]], noseHeight: [[52, 4.1], [48.2, 3.8]], noseDepth: [[21.1, 2.7], [19.8, 2.7]], mouth: [[51.1, 4.2], [48, 4]], pupils: [[64.5, 3.6], [61.9, 3.5]],
} satisfies Record<string, [Pair, Pair]>
const COLOGNE = {
  eye: [[30.84, 1.76], [29.14, 1.89]], lids: [[11.66, 1.23], [11.44, 1.24]], inner: [[33.38, 3.65], [31.95, 3.33]], outer: [[93.41, 4.3], [88.63, 4.28]], brow: [[15.63, 2.59], [15.54, 2.8]],
} satisfies Record<string, [Pair, Pair]>
const SHIRAZ = {
  nose: [[50.52, 2.84], [48.32, 3.5]], lipRedTop: [[6.12, 1.45], [6.9, 1.2]], lipRedLow: [[8.9, 1.6], [8.4, 1.1]], philtrum: [[15.3, 2.7], [12.2, 2]], chin: [[27.78, 3.38], [25.4, 2.2]],
  depth: [[105.44, 9.73], [97.6, 7.5]], height: [[115.22, 7], [109.42, 5.3]], nasalDepth: [[27.35, 2.86], [24.7, 2.1]], noseAhead: [[11.35, 2.12], [10.4, 1.4]],
  upperAhead: [[3.79, 1.64], [3.7, 1.2]], lowerAhead: [[5.47, 1.34], [4.2, 1.4]], chinAhead: [[6.84, 1.96], [4.6, 1.3]],
} satisfies Record<string, [Pair, Pair]>
const pair = (top: [Pair, Pair], bottom: [Pair, Pair], times = 1) => share([top[0], bottom[0]], [top[1], bottom[1]], times)

const faceWidth = (p: Points) => distance(p.faceL, p.faceR)
const jawWidth = (p: Points) => distance(p.jawL, p.jawR)
const noseWidth = (p: Points) => distance(p.noseL, p.noseR)
const mouthWidth = (p: Points) => distance(p.mouthL, p.mouthR)
const eyeWidth = (p: Points) => both((s) => distance(p[`eyeInner${s}`], p[`eyeOuter${s}`]))
const eyeLines: [string, string][] = [['eyeInnerL', 'eyeOuterL'], ['eyeInnerR', 'eyeOuterR']]

export const DEFINITIONS: Definition[] = [
  // Front: proportions
  { id: 'upperThird', view: 'front', group: 'proportions', label: 'Upper third', explain: 'Hairline to brows, as a share of the whole face.', unit: '%', norm: norm([25.5, 2.2], [28.8, 2.5]), source: 'shiraz', derived: true, value: (p) => third(p, 'hairline', 'glabella'), lines: [['hairline', 'glabella']] },
  { id: 'middleThird', view: 'front', group: 'proportions', label: 'Middle third', explain: 'Brows to the base of the nose, as a share of the whole face.', unit: '%', norm: norm([37.4, 2.4], [35.6, 2]), source: 'shiraz', derived: true, value: (p) => third(p, 'glabella', 'noseBase'), lines: [['glabella', 'noseBase']] },
  { id: 'lowerThird', view: 'front', group: 'proportions', label: 'Lower third', explain: 'Base of the nose to the chin, as a share of the whole face.', unit: '%', norm: norm([37.1, 2.7], [35.6, 2]), source: 'shiraz', derived: true, value: (p) => third(p, 'noseBase', 'chin'), lines: [['noseBase', 'chin']] },
  { id: 'faceRatio', view: 'front', group: 'proportions', label: 'Face height to width', explain: 'Nose bridge to chin, divided by the width of the face.', unit: '×', norm: norm([0.861, 0.054], [0.847, 0.051]), source: 'army', value: (p) => height(p, 'nasion', 'chin') / faceWidth(p), lines: [['nasion', 'chin'], ['faceL', 'faceR']] },
  { id: 'lowerShare', view: 'front', group: 'proportions', label: 'Lower face share', explain: 'Nose base to chin, as a share of nose bridge to chin.', unit: '%', norm: norm([55.72, 2.83], [56.9, 2.1]), source: 'shiraz', value: (p) => (height(p, 'noseBase', 'chin') / height(p, 'nasion', 'chin')) * 100, lines: [['noseBase', 'chin'], ['nasion', 'noseBase']] },
  { id: 'foreheadWidth', view: 'front', group: 'proportions', label: 'Forehead width', explain: 'Width beside the brows, as a share of the width of the face.', unit: '%', value: (p) => (distance(p.templeL, p.templeR) / faceWidth(p)) * 100, lines: [['templeL', 'templeR'], ['faceL', 'faceR']] },
  { id: 'eyesInFace', view: 'front', group: 'proportions', label: 'Eye line in the face', explain: 'Outer eye corners, as a share of the width of the face.', unit: '%', norm: share([[90.4, 4.68], [134.97, 5.44]], [[86.58, 3.2], [128.22, 6.37]], 100), source: 'granada', derived: true, value: (p) => (distance(p.eyeOuterL, p.eyeOuterR) / faceWidth(p)) * 100, lines: [['eyeOuterL', 'eyeOuterR'], ['faceL', 'faceR']] },
  { id: 'fwhr', view: 'front', group: 'proportions', label: 'Width to upper face height', explain: 'Width of the face, divided by brow to upper lip (often called FWHR).', unit: '×', value: (p) => faceWidth(p) / height(p, 'glabella', 'lipTop'), lines: [['faceL', 'faceR'], ['glabella', 'lipTop']] },

  // Front: eyes and brows
  { id: 'eyeSpacing', view: 'front', group: 'eyes', label: 'Eye spacing', explain: 'Gap between the inner corners, as a share of the outer corners.', unit: '%', norm: pair(COLOGNE.inner, COLOGNE.outer, 100), source: 'cologne', derived: true, value: (p) => (distance(p.eyeInnerL, p.eyeInnerR) / distance(p.eyeOuterL, p.eyeOuterR)) * 100, lines: [['eyeInnerL', 'eyeInnerR']] },
  { id: 'eyeToGap', view: 'front', group: 'eyes', label: 'Eye width to gap', explain: 'Width of one eye, divided by the gap between the eyes. 1 means the gap is one eye wide.', unit: '×', norm: pair(COLOGNE.eye, COLOGNE.inner), source: 'cologne', derived: true, value: (p) => eyeWidth(p) / distance(p.eyeInnerL, p.eyeInnerR), lines: [...eyeLines, ['eyeInnerL', 'eyeInnerR']] },
  { id: 'eyeOpening', view: 'front', group: 'eyes', label: 'Eye height to width', explain: 'How open the eyes are, compared with their width.', unit: '%', norm: pair(COLOGNE.lids, COLOGNE.eye, 100), source: 'cologne', derived: true, value: (p) => both((s) => distance(p[`lidTop${s}`], p[`lidLow${s}`]) / distance(p[`eyeInner${s}`], p[`eyeOuter${s}`])) * 100, lines: [['lidTopL', 'lidLowL'], ['lidTopR', 'lidLowR'], ...eyeLines] },
  { id: 'eyeTilt', view: 'front', group: 'eyes', label: 'Eye tilt', explain: 'How much higher the outer eye corners are than the inner ones (canthal tilt).', unit: '°', norm: norm([5.05, 2.47], [6.1, 2.85]), source: 'manipal', value: eyeTilt, lines: eyeLines },
  { id: 'innerCorner', view: 'front', group: 'eyes', label: 'Inner eye corner', explain: 'Angle of the lids at the inner corner.', unit: '°', value: (p) => both((s) => angleAt(p[`lidTop${s}`], p[`eyeInner${s}`], p[`lidLow${s}`])), lines: [['eyeInnerL', 'lidTopL'], ['eyeInnerL', 'lidLowL'], ['eyeInnerR', 'lidTopR'], ['eyeInnerR', 'lidLowR']] },
  { id: 'outerCorner', view: 'front', group: 'eyes', label: 'Outer eye corner', explain: 'Angle of the lids at the outer corner.', unit: '°', value: (p) => both((s) => angleAt(p[`lidTop${s}`], p[`eyeOuter${s}`], p[`lidLow${s}`])), lines: [['eyeOuterL', 'lidTopL'], ['eyeOuterL', 'lidLowL'], ['eyeOuterR', 'lidTopR'], ['eyeOuterR', 'lidLowR']] },
  { id: 'pupils', view: 'front', group: 'eyes', label: 'Pupil distance', explain: 'Distance between the pupils, as a share of the width of the face.', unit: '%', norm: norm([44.9, 2.3], [46.2, 2.5]), source: 'army', value: (p) => (distance(p.pupilL, p.pupilR) / faceWidth(p)) * 100, lines: [['pupilL', 'pupilR'], ['faceL', 'faceR']] },
  { id: 'browHeight', view: 'front', group: 'eyes', label: 'Brow height', explain: 'Upper lid to the middle of the brow, as a share of the eye width.', unit: '%', norm: pair(COLOGNE.brow, COLOGNE.eye, 100), source: 'cologne', derived: true, value: (p) => both((s) => distance(p[`lidTop${s}`], middle(p[`browTop${s}`], p[`browLow${s}`])) / distance(p[`eyeInner${s}`], p[`eyeOuter${s}`])) * 100, lines: [['lidTopL', 'browLowL'], ['lidTopR', 'browLowR']] },
  { id: 'browThickness', view: 'front', group: 'eyes', label: 'Brow thickness', explain: 'Height of the brow above the pupil, as a share of the eye width.', unit: '%', value: (p) => both((s) => distance(p[`browTop${s}`], p[`browLow${s}`]) / distance(p[`eyeInner${s}`], p[`eyeOuter${s}`])) * 100, lines: [['browTopL', 'browLowL'], ['browTopR', 'browLowR']] },
  { id: 'browTilt', view: 'front', group: 'eyes', label: 'Brow tilt', explain: 'How much the brow rises from the inner end to its peak.', unit: '°', value: (p) => { const eyes = Math.atan2(p.eyeOuterR.y - p.eyeOuterL.y, p.eyeOuterR.x - p.eyeOuterL.x); const rise = (from: Point, to: Point) => Math.atan2(from.y - to.y, Math.abs(to.x - from.x)); return degrees((rise(p.browInL, p.browPeakL) - eyes + rise(p.browInR, p.browPeakR) + eyes) / 2) }, lines: [['browInL', 'browPeakL'], ['browInR', 'browPeakR']] },

  // Front: nose
  { id: 'noseWidth', view: 'front', group: 'nose', label: 'Nose width', explain: 'Width of the nose, as a share of the width of the face.', unit: '%', norm: pair(NIOSH.nose, NIOSH.face, 100), source: 'niosh', derived: true, value: (p) => (noseWidth(p) / faceWidth(p)) * 100, lines: [['noseL', 'noseR'], ['faceL', 'faceR']] },
  { id: 'noseLength', view: 'front', group: 'nose', label: 'Nose length', explain: 'Nose bridge to nose base, as a share of nose bridge to chin.', unit: '%', norm: pair(NIOSH.noseHeight, NIOSH.height, 100), source: 'niosh', derived: true, value: (p) => (height(p, 'nasion', 'noseBase') / height(p, 'nasion', 'chin')) * 100, lines: [['nasion', 'noseBase']] },
  { id: 'noseShape', view: 'front', group: 'nose', label: 'Nose width to length', explain: 'Width of the nose, as a share of its length (nasal index).', unit: '%', norm: pair(NIOSH.nose, NIOSH.noseHeight, 100), source: 'niosh', derived: true, value: (p) => (noseWidth(p) / height(p, 'nasion', 'noseBase')) * 100, lines: [['noseL', 'noseR'], ['nasion', 'noseBase']] },
  { id: 'eyesToNose', view: 'front', group: 'nose', label: 'Eye gap to nose width', explain: 'Gap between the eyes, divided by the width of the nose.', unit: '×', norm: norm([0.89, 0.13], [1.01, 0.11]), source: 'granada', value: (p) => distance(p.eyeInnerL, p.eyeInnerR) / noseWidth(p), lines: [['eyeInnerL', 'eyeInnerR'], ['noseL', 'noseR']] },
  { id: 'noseCenter', view: 'front', group: 'nose', label: 'Nose off center', explain: 'How far the nose tip is from the middle line, as a share of the face width. A turned head adds to it.', unit: '%', value: (p) => offCenter(p, 'noseTipFront'), lines: [['glabella', 'noseTipFront']] },

  // Front: mouth
  { id: 'mouthWidth', view: 'front', group: 'mouth', label: 'Mouth width', explain: 'Width of the mouth, as a share of the width of the face.', unit: '%', norm: pair(NIOSH.mouth, NIOSH.face, 100), source: 'niosh', derived: true, value: (p) => (mouthWidth(p) / faceWidth(p)) * 100, lines: [['mouthL', 'mouthR'], ['faceL', 'faceR']] },
  { id: 'mouthToNose', view: 'front', group: 'mouth', label: 'Mouth to nose width', explain: 'Width of the mouth, divided by the width of the nose.', unit: '×', norm: pair(NIOSH.mouth, NIOSH.nose), source: 'niosh', derived: true, value: (p) => mouthWidth(p) / noseWidth(p), lines: [['mouthL', 'mouthR'], ['noseL', 'noseR']] },
  { id: 'mouthToPupils', view: 'front', group: 'mouth', label: 'Mouth to pupil distance', explain: 'Width of the mouth, as a share of the distance between the pupils.', unit: '%', norm: pair(NIOSH.mouth, NIOSH.pupils, 100), source: 'niosh', derived: true, value: (p) => (mouthWidth(p) / distance(p.pupilL, p.pupilR)) * 100, lines: [['mouthL', 'mouthR'], ['pupilL', 'pupilR']] },
  { id: 'lips', view: 'front', group: 'mouth', label: 'Lip fullness', explain: 'Height of the lips, divided by the width of the mouth.', unit: '×', norm: norm([0.26, 0.08], [0.25, 0.06]), source: 'granada', value: (p) => distance(p.lipTop, p.lipBottom) / mouthWidth(p), lines: [['lipTop', 'lipBottom'], ['mouthL', 'mouthR']] },
  { id: 'lipBalance', view: 'front', group: 'mouth', label: 'Lower to upper lip', explain: 'Height of the lower lip, divided by the upper lip.', unit: '×', norm: pair(SHIRAZ.lipRedLow, SHIRAZ.lipRedTop), source: 'shiraz', derived: true, value: (p) => distance(p.lipBottom, p.lipLine) / distance(p.lipTop, p.lipLine), lines: [['lipTop', 'lipLine'], ['lipLine', 'lipBottom']] },
  { id: 'philtrumWidth', view: 'front', group: 'mouth', label: 'Cupid\'s bow width', explain: 'Distance between the two peaks of the upper lip, as a share of the mouth.', unit: '%', value: (p) => (distance(p.bowL, p.bowR) / mouthWidth(p)) * 100, lines: [['bowL', 'bowR'], ['mouthL', 'mouthR']] },
  { id: 'mouthPlace', view: 'front', group: 'mouth', label: 'Mouth position', explain: 'Mouth to chin, as a share of nose base to chin.', unit: '%', norm: norm([67.56, 2.51], [67.3, 2]), source: 'shiraz', value: (p) => (height(p, 'lipLine', 'chin') / height(p, 'noseBase', 'chin')) * 100, lines: [['lipLine', 'chin'], ['noseBase', 'lipLine']] },
  { id: 'philtrumLength', view: 'front', group: 'mouth', label: 'Nose to lip distance', explain: 'Nose base to the upper lip, as a share of nose base to chin.', unit: '%', norm: share([SHIRAZ.philtrum[0], [64.7, 6.36]], [SHIRAZ.philtrum[1], [61.1, 4]], 100), source: 'shiraz', derived: true, value: (p) => (height(p, 'noseBase', 'lipTop') / height(p, 'noseBase', 'chin')) * 100, lines: [['noseBase', 'lipTop']] },
  { id: 'mouthTilt', view: 'front', group: 'mouth', label: 'Mouth corners', explain: 'How far the corners are above (+) or below (-) the middle of the mouth, as a share of its width.', unit: '%', value: (p) => (both((s) => raised(p, `mouth${s}`, 'lipLine')) / mouthWidth(p)) * 100, lines: [['mouthL', 'lipLine'], ['lipLine', 'mouthR']] },

  // Front: jaw and chin
  { id: 'jawWidth', view: 'front', group: 'jaw', label: 'Jaw width', explain: 'Width at the jaw corners, as a share of the width of the face.', unit: '%', norm: pair(NIOSH.jaw, NIOSH.face, 100), source: 'niosh', derived: true, value: (p) => (jawWidth(p) / faceWidth(p)) * 100, lines: [['jawL', 'jawR'], ['faceL', 'faceR']] },
  { id: 'jawToEyes', view: 'front', group: 'jaw', label: 'Jaw to eye width', explain: 'Width at the jaw corners, divided by the outer eye corners.', unit: '×', norm: norm([1.26, 0.08], [1.24, 0.09]), source: 'granada', value: (p) => jawWidth(p) / distance(p.eyeOuterL, p.eyeOuterR), lines: [['jawL', 'jawR'], ['eyeOuterL', 'eyeOuterR']] },
  { id: 'jawToForehead', view: 'front', group: 'jaw', label: 'Jaw to forehead width', explain: 'Width at the jaw corners, divided by the width beside the brows.', unit: '×', value: (p) => jawWidth(p) / distance(p.templeL, p.templeR), lines: [['jawL', 'jawR'], ['templeL', 'templeR']] },
  { id: 'faceToJaw', view: 'front', group: 'jaw', label: 'Face height to jaw width', explain: 'Nose bridge to chin, divided by the jaw width.', unit: '×', norm: norm([1.06, 0.09], [1.12, 0.09]), source: 'granada', value: (p) => height(p, 'nasion', 'chin') / jawWidth(p), lines: [['nasion', 'chin'], ['jawL', 'jawR']] },
  { id: 'lowerToJaw', view: 'front', group: 'jaw', label: 'Lower face to jaw width', explain: 'Nose base to chin, divided by the jaw width.', unit: '×', norm: norm([0.59, 0.08], [0.62, 0.06]), source: 'granada', value: (p) => height(p, 'noseBase', 'chin') / jawWidth(p), lines: [['noseBase', 'chin'], ['jawL', 'jawR']] },
  { id: 'jawSlope', view: 'front', group: 'jaw', label: 'Jaw slope', explain: 'Angle at the chin between the two jaw corners. Smaller means a more pointed face.', unit: '°', value: (p) => angleAt(p.jawL, p.chin, p.jawR), lines: [['jawL', 'chin'], ['chin', 'jawR']] },
  { id: 'chinCenter', view: 'front', group: 'jaw', label: 'Chin off center', explain: 'How far the chin is from the middle line, as a share of the face width. A turned head adds to it.', unit: '%', value: (p) => offCenter(p, 'chin'), lines: [['glabella', 'chin']] },
  { id: 'neck', view: 'front', group: 'jaw', label: 'Neck to jaw width', explain: 'Width of the neck, as a share of the jaw width.', unit: '%', value: (p) => (distance(p.neckL, p.neckR) / jawWidth(p)) * 100, lines: [['neckL', 'neckR'], ['jawL', 'jawR']] },
  { id: 'neckToFace', view: 'front', group: 'jaw', label: 'Neck to face width', explain: 'Width of the neck, as a share of the width of the face. The survey measured around the neck, so the width is worked out from that, with a wider spread because a photo is less exact.', unit: '%', norm: norm([88.8, 7], [78.5, 6.5]), source: 'army', derived: true, value: (p) => (distance(p.neckL, p.neckR) / faceWidth(p)) * 100, lines: [['neckL', 'neckR'], ['faceL', 'faceR']] },

  // Side: nose
  { id: 'nasofrontal', view: 'side', group: 'nose', label: 'Forehead to nose angle', explain: 'Angle at the nose bridge (nasofrontal angle).', unit: '°', norm: norm([138.2, 7.86], [140.7, 5.1]), source: 'shiraz', croatia: { male: 136.38, female: 139.11 }, value: (p) => angleAt(p.glabella, p.nasion, p.noseTip), lines: [['glabella', 'nasion'], ['nasion', 'noseTip']] },
  { id: 'dorsum', view: 'side', group: 'nose', label: 'Nose bridge line', explain: 'Straightness of the bridge. 180° is straight, more is a bump, less is a curve inward.', unit: '°', norm: norm([183.3, 5.5], [180, 4.3]), source: 'shiraz', value: (p) => { const angle = angleAt(p.nasion, p.dorsum, p.noseTip); return ahead(p, 'dorsum', 'nasion', 'noseTip') >= 0 ? 360 - angle : angle }, lines: [['nasion', 'dorsum'], ['dorsum', 'noseTip']] },
  { id: 'noseAngle', view: 'side', group: 'nose', label: 'Nose tip angle', explain: 'Angle between the bridge and the underside of the nose.', unit: '°', norm: norm([79.6, 5.1], [84.7, 4.9]), source: 'shiraz', croatia: { male: 79.85, female: 84.12 }, value: (p) => between(p.nasion.x - p.noseTip.x, p.nasion.y - p.noseTip.y, p.noseBase.x - p.columella.x, p.noseBase.y - p.columella.y), lines: [['nasion', 'noseTip'], ['columella', 'noseBase']] },
  { id: 'nasolabial', view: 'side', group: 'nose', label: 'Nose to upper lip angle', explain: 'Angle under the nose (nasolabial angle).', unit: '°', norm: norm([107.28, 11.96], [111.2, 7.9]), source: 'shiraz', croatia: { male: 105.42, female: 109.39 }, value: (p) => angleAt(p.columella, p.noseBase, p.lipUpper), lines: [['columella', 'noseBase'], ['noseBase', 'lipUpper']] },
  { id: 'noseDepth', view: 'side', group: 'nose', label: 'Nose projection', explain: 'Nose base to nose tip, as a share of the nose length.', unit: '%', norm: pair(NIOSH.noseDepth, NIOSH.noseHeight, 100), source: 'niosh', derived: true, value: (p) => (distance(p.noseBase, p.noseTip) / distance(p.nasion, p.noseBase)) * 100, lines: [['noseBase', 'noseTip'], ['nasion', 'noseBase']] },
  { id: 'wingDepth', view: 'side', group: 'nose', label: 'Nose depth from the wing', explain: 'Nose wing to nose tip, as a share of the nose length. Similar to the Goode ratio.', unit: '%', norm: pair(SHIRAZ.nasalDepth, SHIRAZ.nose, 100), source: 'shiraz', derived: true, value: (p) => (distance(p.alar, p.noseTip) / distance(p.nasion, p.noseBase)) * 100, lines: [['alar', 'noseTip'], ['nasion', 'noseBase']] },
  { id: 'nasofacial', view: 'side', group: 'nose', label: 'Nose to face angle', explain: 'Angle between the bridge and the line from forehead to chin (nasofacial angle).', unit: '°', value: (p) => between(p.noseTip.x - p.nasion.x, p.noseTip.y - p.nasion.y, p.pogonion.x - p.glabella.x, p.pogonion.y - p.glabella.y), lines: [['nasion', 'noseTip'], ['glabella', 'pogonion']] },

  // Side: mouth
  { id: 'upperLipAhead', view: 'side', group: 'mouth', label: 'Upper lip projection', explain: 'How far the upper lip is in front of the line from nose base to chin fold, as a share of the nose length.', unit: '%', norm: pair(SHIRAZ.upperAhead, SHIRAZ.nose, 100), source: 'shiraz', derived: true, value: (p) => (ahead(p, 'lipUpper', 'noseBase', 'chinFold') / distance(p.nasion, p.noseBase)) * 100, lines: [['noseBase', 'chinFold']] },
  { id: 'lowerLipAhead', view: 'side', group: 'mouth', label: 'Lower lip projection', explain: 'How far the lower lip is in front of the line from nose base to chin fold, as a share of the nose length.', unit: '%', norm: pair(SHIRAZ.lowerAhead, SHIRAZ.nose, 100), source: 'shiraz', derived: true, value: (p) => (ahead(p, 'lipLower', 'noseBase', 'chinFold') / distance(p.nasion, p.noseBase)) * 100, lines: [['noseBase', 'chinFold']] },
  { id: 'upperLipLine', view: 'side', group: 'mouth', label: 'Upper lip to E-line', explain: 'Distance from the line between nose tip and chin, as a share of that line. Minus means behind it.', unit: '%', value: (p) => (ahead(p, 'lipUpper', 'noseTip', 'pogonion') / distance(p.noseTip, p.pogonion)) * 100, lines: [['noseTip', 'pogonion']] },
  { id: 'lipLine', view: 'side', group: 'mouth', label: 'Lower lip to E-line', explain: 'Distance from the line between nose tip and chin, as a share of that line. Minus means behind it.', unit: '%', value: (p) => (ahead(p, 'lipLower', 'noseTip', 'pogonion') / distance(p.noseTip, p.pogonion)) * 100, lines: [['noseTip', 'pogonion']] },

  // Side: jaw and chin
  { id: 'mentolabial', view: 'side', group: 'jaw', label: 'Lower lip to chin angle', explain: 'Angle in the fold above the chin (mentolabial angle).', unit: '°', norm: norm([129.3, 7.23], [132.2, 9.5]), source: 'shiraz', croatia: { male: 129.26, female: 134.5 }, value: (p) => angleAt(p.lipLower, p.chinFold, p.pogonion), lines: [['lipLower', 'chinFold'], ['chinFold', 'pogonion']] },
  { id: 'chinAhead', view: 'side', group: 'jaw', label: 'Chin projection', explain: 'How far the chin is in front of the line from nose base to chin fold, as a share of the nose length.', unit: '%', norm: pair(SHIRAZ.chinAhead, SHIRAZ.nose, 100), source: 'shiraz', derived: true, value: (p) => (ahead(p, 'pogonion', 'noseBase', 'chinFold') / distance(p.nasion, p.noseBase)) * 100, lines: [['noseBase', 'chinFold'], ['chinFold', 'pogonion']] },
  { id: 'jawAngle', view: 'side', group: 'jaw', label: 'Jaw angle', explain: 'Ear, jaw corner and chin (gonial angle). The average comes from X-rays, so compare it loosely.', unit: '°', norm: norm([124.19, 6.85], [124.19, 6.85]), source: 'nepal', value: (p) => angleAt(p.tragus, p.gonion, p.menton), lines: [['tragus', 'gonion'], ['gonion', 'menton']] },
  { id: 'neckAngle', view: 'side', group: 'jaw', label: 'Chin to neck angle', explain: 'Angle between the face and the underside of the chin (cervicomental angle).', unit: '°', norm: norm([100.44, 8.3], [97.2, 5.6]), limits: { low: 60, high: 145, point: 'throat' }, source: 'shiraz', value: (p) => between(p.glabella.x - p.pogonion.x, p.glabella.y - p.pogonion.y, p.throat.x - p.menton.x, p.throat.y - p.menton.y), lines: [['glabella', 'pogonion'], ['menton', 'throat']] },
  { id: 'chinHeight', view: 'side', group: 'jaw', label: 'Chin height', explain: 'Fold to bottom of the chin, divided by nose base to upper lip.', unit: '×', norm: pair(SHIRAZ.chin, SHIRAZ.philtrum), source: 'shiraz', derived: true, value: (p) => distance(p.chinFold, p.menton) / distance(p.noseBase, p.lipUpper), lines: [['chinFold', 'menton'], ['noseBase', 'lipUpper']] },
  { id: 'jawShape', view: 'side', group: 'jaw', label: 'Jaw height to length', explain: 'Ear to jaw corner, divided by jaw corner to chin.', unit: '×', value: (p) => distance(p.tragus, p.gonion) / distance(p.gonion, p.menton), lines: [['tragus', 'gonion'], ['gonion', 'menton']] },
  { id: 'throatLength', view: 'side', group: 'jaw', label: 'Chin to throat length', explain: 'Bottom of the chin to the throat corner, as a share of nose bridge to chin.', unit: '%', value: (p) => (distance(p.menton, p.throat) / distance(p.nasion, p.menton)) * 100, lines: [['menton', 'throat']] },

  // Side: whole profile
  { id: 'convexity', view: 'side', group: 'profile', label: 'Profile convexity', explain: 'Forehead, base of the nose and chin. 180° is a straight profile.', unit: '°', norm: norm([165.17, 4.51], [165.9, 4.1]), source: 'shiraz', value: convexity, lines: [['glabella', 'noseBase'], ['noseBase', 'pogonion']] },
  { id: 'totalConvexity', view: 'side', group: 'profile', label: 'Profile with nose', explain: 'Forehead, nose tip and chin. Smaller means a more projected nose.', unit: '°', norm: norm([137.85, 3.95], [139.2, 4]), source: 'shiraz', value: (p) => angleAt(p.glabella, p.noseTip, p.pogonion), lines: [['glabella', 'noseTip'], ['noseTip', 'pogonion']] },
  { id: 'middleAngle', view: 'side', group: 'profile', label: 'Midface height', explain: 'Nose bridge to nose base, seen from the ear.', unit: '°', norm: norm([27.01, 2.33], [28.9, 2.4]), source: 'shiraz', value: (p) => angleAt(p.nasion, p.tragus, p.noseBase), lines: [['tragus', 'nasion'], ['tragus', 'noseBase']] },
  { id: 'lowerAngle', view: 'side', group: 'profile', label: 'Lower face height', explain: 'Nose base to chin, seen from the ear.', unit: '°', norm: norm([37.44, 2.61], [35.3, 2.6]), source: 'shiraz', value: (p) => angleAt(p.noseBase, p.tragus, p.menton), lines: [['tragus', 'noseBase'], ['tragus', 'menton']] },
  { id: 'faceDepth', view: 'side', group: 'profile', label: 'Face depth', explain: 'Ear to nose base, as a share of nose bridge to chin.', unit: '%', norm: pair(SHIRAZ.depth, SHIRAZ.height, 100), source: 'shiraz', derived: true, value: (p) => (distance(p.tragus, p.noseBase) / distance(p.nasion, p.menton)) * 100, lines: [['tragus', 'noseBase'], ['nasion', 'menton']] },
  { id: 'nasomental', view: 'side', group: 'profile', label: 'Nose to chin angle', explain: 'Nose bridge, nose tip and chin (nasomental angle).', unit: '°', value: (p) => angleAt(p.nasion, p.noseTip, p.pogonion), lines: [['nasion', 'noseTip'], ['noseTip', 'pogonion']] },

  // Side: skull, and the skull compared with the face
  { id: 'faceToHead', view: 'side', group: 'head', label: 'Face height to head length', explain: 'Nose bridge to chin, as a share of the head from brow to back.', unit: '%', norm: norm([61.5, 3.4], [59.6, 3.4]), source: 'army', value: (p) => (distance(p.nasion, p.menton) / distance(p.glabella, p.occiput)) * 100, lines: [['nasion', 'menton'], ['glabella', 'occiput']] },
  { id: 'skullHeight', view: 'side', group: 'head', label: 'Skull height to length', explain: 'Ear to crown, as a share of the head from brow to back.', unit: '%', norm: norm([65.8, 3.3], [66.7, 3.7]), source: 'army', value: (p) => (upBy(p, 'tragus', 'crown') / distance(p.glabella, p.occiput)) * 100, lines: [['tragus', 'crown'], ['glabella', 'occiput']] },
  { id: 'faceToSkull', view: 'side', group: 'head', label: 'Face height to skull height', explain: 'Nose bridge to chin, as a share of ear to crown.', unit: '%', norm: norm([93.7, 6.1], [89.6, 6.1]), source: 'army', value: (p) => (distance(p.nasion, p.menton) / upBy(p, 'tragus', 'crown')) * 100, lines: [['nasion', 'menton'], ['tragus', 'crown']] },
  { id: 'behindEar', view: 'side', group: 'head', label: 'Skull behind the ear', explain: 'Ear to the back of the head, as a share of the head from brow to back.', unit: '%', norm: { male: { mean: 50.8, sd: 2.6 } }, source: 'airforce', value: (p) => (forwardBy(p, 'occiput', 'tragus') / forwardBy(p, 'occiput', 'glabella')) * 100, lines: [['occiput', 'tragus'], ['tragus', 'glabella']] },
  { id: 'aboveBrows', view: 'side', group: 'head', label: 'Skull above the brows', explain: 'Brow to crown, as a share of the whole head from chin to crown.', unit: '%', norm: { male: { mean: 40.7, sd: 3.1 } }, source: 'airforce', value: (p) => (upBy(p, 'glabella', 'crown') / upBy(p, 'menton', 'crown')) * 100, lines: [['glabella', 'crown'], ['menton', 'crown']] },
  { id: 'headShape', view: 'side', group: 'head', label: 'Head height to length', explain: 'Chin to crown, divided by brow to back of the head.', unit: '×', norm: { male: { mean: 1.12, sd: 0.052 } }, source: 'airforce', value: (p) => upBy(p, 'menton', 'crown') / forwardBy(p, 'occiput', 'glabella'), lines: [['menton', 'crown'], ['glabella', 'occiput']] },
  { id: 'foreheadSlope', view: 'side', group: 'head', label: 'Forehead slope', explain: 'How far the forehead leans back from upright. 0° is a vertical forehead.', unit: '°', value: (p) => degrees(Math.atan2(forwardBy(p, 'foreheadTop', 'glabella'), upBy(p, 'glabella', 'foreheadTop'))), lines: [['glabella', 'foreheadTop']] },
  { id: 'backCurve', view: 'side', group: 'head', label: 'Back of the head curve', explain: 'How far the back of the head stands out from the line between crown and nape, as a share of the head length. A small value is a flat back.', unit: '%', value: (p) => { const [a, b, o] = [p.crown, p.nape, p.occiput]; return (Math.abs((b.x - a.x) * (o.y - a.y) - (b.y - a.y) * (o.x - a.x)) / distance(a, b) / distance(p.glabella, o)) * 100 }, lines: [['crown', 'nape'], ['crown', 'occiput'], ['occiput', 'nape']] },
  { id: 'neckDepth', view: 'side', group: 'head', label: 'Neck depth', explain: 'Throat to nape, as a share of the head from brow to back.', unit: '%', value: (p) => (distance(p.throat, p.nape) / distance(p.glabella, p.occiput)) * 100, lines: [['throat', 'nape'], ['glabella', 'occiput']] },
]

export type Measured = Pick<Definition, 'id' | 'view' | 'group' | 'label' | 'explain' | 'unit' | 'derived' | 'source' | 'lines'> & {
  value: number
  text: string
  average?: string
  range?: string
  croatia?: string
  z?: number
  score?: number
  /** The unchecked point that keeps this from being scored. */
  unsure?: string
  /** Set when the study behind it only measured the other sex. */
  menOnly?: boolean
  /** How much the value moves between readings of the same photo. */
  wobble?: string
}

const format = (value: number, unit: Definition['unit']) => (unit === '×' ? value.toFixed(2) : `${value.toFixed(unit === '°' ? 0 : 1)}${unit}`)

/**
 * 100 at the average, 78 at one standard deviation, 37 at two, 11 at three.
 * Simulated people from the studies land close together: 8 in 10 get between 76 and 87 overall, with photo errors counted in.
 */
export const scoreFor = (z: number) => Math.round(100 * Math.exp(-((z / 2) ** 2)))

/** `guessed` holds points nobody has checked yet. Whatever needs one of them is shown but not scored. */
export function measure(view: View, points: Points, reference: Reference, readings: Points[] = [], guessed: string[] = []): Measured[] {
  return DEFINITIONS.filter((item) => item.view === view).map(({ id, group, label, explain, unit, norm: norms, derived, source, croatia, limits, value, lines }) => {
    let unsure: string | undefined
    const result = value(new Proxy(points, { get: (all, point: string) => {
      if (guessed.includes(point)) unsure = point
      return all[point]
    } }))
    if (limits && (result < limits.low || result > limits.high)) unsure ??= limits.point
    const others = readings.map(value)
    const spread = others.length > 1 ? Math.sqrt(others.reduce((sum, other) => sum + (other - result) ** 2, 0) / others.length) : undefined
    const base = { id, view, group, label, explain, unit, value: result, text: format(result, unit), derived, source, lines, wobble: spread === undefined ? undefined : format(spread, unit) }
    const own = norms?.[reference]
    if (!own) return norms ? { ...base, menOnly: true } : base
    if (unsure) return { ...base, unsure, average: format(own.mean, unit) }
    const { mean, sd } = own
    const z = (result - mean) / sd
    return { ...base, average: format(mean, unit), range: `${format(mean - sd, unit)} to ${format(mean + sd, unit)}`, croatia: croatia && format(croatia[reference], unit), z, score: scoreFor(z) }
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

export type Rating = {
  overall: number
  /** One score for each photo. Skin and hair belong to the front. */
  front?: number
  side?: number
  /** The face shape alone, in each photo. */
  shape: Partial<Record<View, number>>
  harmony: number
  groups: Partial<Record<Group, number>>
  skin?: number
  hair?: number
}

/** People mostly meet a face from the front, so it counts more. The split is a choice made for this app, not a study result. */
export const VIEW_SHARE: Record<View, number> = { front: 65, side: 35 }
export const FRONT_SHARE = { shape: 75, skin: 15, hair: 10 }

const weighted = (parts: [number | undefined, number][]) => {
  const used = parts.filter((part): part is [number, number] => part[0] !== undefined)
  return used.length ? used.reduce((sum, [value, weight]) => sum + value * weight, 0) / used.reduce((sum, [, weight]) => sum + weight, 0) : undefined
}
type Scored = Pick<Measured, 'view' | 'group' | 'score'>
const groupScore = (measured: Scored[], group: Group) => {
  const scores = measured.filter((item) => item.group === group && item.score !== undefined).map((item) => item.score!)
  return scores.length ? average(scores) : undefined
}

/** Measurements count the same inside a category, and categories count the same inside a photo. */
export function rate(measured: Scored[], skin?: number, hair?: number): Rating {
  const round = (value?: number) => (value === undefined ? undefined : Math.round(value))
  const shapeOf = (view: View) => weighted(GROUPS.map(({ id }) => [groupScore(measured.filter((item) => item.view === view), id), 1]))
  const shape = { front: shapeOf('front'), side: shapeOf('side') }
  const front = weighted([[shape.front, FRONT_SHARE.shape], [skin, FRONT_SHARE.skin], [hair, FRONT_SHARE.hair]])
  const both = (one?: number, two?: number) => weighted([[one, VIEW_SHARE.front], [two, VIEW_SHARE.side]]) ?? 0
  return {
    overall: Math.round(both(front, shape.side)),
    front: round(front),
    side: round(shape.side),
    shape: { front: round(shape.front), side: round(shape.side) },
    harmony: Math.round(both(shape.front, shape.side)),
    groups: Object.fromEntries(GROUPS.flatMap(({ id }) => { const score = round(groupScore(measured, id)); return score === undefined ? [] : [[id, score]] })),
    skin: round(skin),
    hair: round(hair),
  }
}

/** Rates saved values again, so old and new results are always scored the same way. */
export function rateSaved(readings: Record<string, number>, reference: Reference, skin?: number, hair?: number): Rating {
  return rate(DEFINITIONS.flatMap(({ id, view, group, norm: norms, limits }) => {
    const [value, own] = [readings[id], norms?.[reference]]
    if (value === undefined || !own || (limits && (value < limits.low || value > limits.high))) return []
    return [{ view, group, score: scoreFor((value - own.mean) / own.sd) }]
  }), skin, hair)
}

/** What a typical measurement scores. Used to tell what lifts a score and what lowers it. */
export const TYPICAL = 82
export type Impact = { item: Measured; points: number }

/** How many points of the overall score each measurement adds or costs, next to a typical one. */
export function impacts(measured: Measured[], skin?: number, hair?: number): Impact[] {
  const used = measured.filter((item) => item.score !== undefined)
  const views = (['front', 'side'] as const).filter((view) => used.some((item) => item.view === view))
  const total = views.reduce((sum, view) => sum + VIEW_SHARE[view], 0)
  const shape = FRONT_SHARE.shape / (FRONT_SHARE.shape + (skin === undefined ? 0 : FRONT_SHARE.skin) + (hair === undefined ? 0 : FRONT_SHARE.hair))
  return used.map((item) => {
    const same = used.filter((other) => other.view === item.view)
    const share = (VIEW_SHARE[item.view] / total) * (item.view === 'front' ? shape : 1)
    return { item, points: ((item.score! - TYPICAL) / same.filter((other) => other.group === item.group).length / new Set(same.map((other) => other.group)).size) * share }
  }).sort((a, b) => b.points - a.points)
}
