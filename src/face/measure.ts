// Face measurements from named points, compared with published averages. No DOM here, so it can be tested in Node.

import { AVERAGES, DIFFERENT, MOVE, type Background } from './averages.ts'
import { faceOn, type Deep } from './straight.ts'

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
  faces: { label: '237 adults photographed from the front (Face Research Lab London, Canada and 3DSK sets), read by FaceScore', short: '237 real faces', url: 'https://doi.org/10.6084/m9.figshare.5047666' },
  heads: { label: '300 heads from a 3D model built on face scans (ICT-FaceKit), read by FaceScore and checked with real side photos', short: '300 heads in 3D', url: 'https://github.com/USC-ICT/ICT-FaceKit' },
} as const

/** Studies the averages were checked with, and where the differences between groups from the side come from. */
export const STUDIES = [
  { label: '38 photo studies of profiles from around the world, put together in one review', use: 'the differences between men and women and between backgrounds from the side', url: 'https://doi.org/10.1371/journal.pone.0134525' },
  { label: 'Chinese and European-American adults, X-rays of the profile', use: 'how far the lips stand out', url: 'https://doi.org/10.1093/ejo/cjq054' },
  { label: 'US Army survey of 6,066 adults, measured one by one (ANSUR II)', use: 'men and women, head and skull', url: 'https://ph.health.mil/topics/workplacehealth/ergo/Pages/Anthropometric-Database.aspx' },
  { label: 'Iranian and Croatian profile studies, about 400 people', use: 'men and women, nose and chin', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6181845/' },
  { label: 'Nepali adults and three more X-ray and CT studies', use: 'men and women, jaw angle', url: 'https://www.nepjol.info/index.php/JCMC/article/view/94179' },
  { label: 'Ratings of 100 faces by hundreds of people (3DSK set)', use: 'checking the finished score, and part of the front averages', url: 'https://doi.org/10.17605/OSF.IO/A3947' },
] as const

export type Definition = {
  id: string
  view: View
  group: Group
  label: string
  explain: string
  unit: '°' | '%' | '×'
  norm?: Record<Reference, Norm>
  source?: SourceId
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

const faceWidth = (p: Points) => distance(p.faceL, p.faceR)
const jawWidth = (p: Points) => distance(p.jawL, p.jawR)
const noseWidth = (p: Points) => distance(p.noseL, p.noseR)
const mouthWidth = (p: Points) => distance(p.mouthL, p.mouthR)
const eyeWidth = (p: Points) => both((s) => distance(p[`eyeInner${s}`], p[`eyeOuter${s}`]))
const eyeLines: [string, string][] = [['eyeInnerL', 'eyeOuterL'], ['eyeInnerR', 'eyeOuterR']]

const LIST: Omit<Definition, 'norm' | 'source'>[] = [
  // Front: proportions
  { id: 'upperThird', view: 'front', group: 'proportions', label: 'Upper third', explain: 'Hairline to brows, as a share of the whole face.', unit: '%', value: (p) => third(p, 'hairline', 'glabella'), lines: [['hairline', 'glabella']] },
  { id: 'middleThird', view: 'front', group: 'proportions', label: 'Middle third', explain: 'Brows to the base of the nose, as a share of the whole face.', unit: '%', value: (p) => third(p, 'glabella', 'noseBase'), lines: [['glabella', 'noseBase']] },
  { id: 'lowerThird', view: 'front', group: 'proportions', label: 'Lower third', explain: 'Base of the nose to the chin, as a share of the whole face.', unit: '%', value: (p) => third(p, 'noseBase', 'chin'), lines: [['noseBase', 'chin']] },
  { id: 'faceRatio', view: 'front', group: 'proportions', label: 'Face height to width', explain: 'Nose bridge to chin, divided by the width of the face.', unit: '×', value: (p) => height(p, 'nasion', 'chin') / faceWidth(p), lines: [['nasion', 'chin'], ['faceL', 'faceR']] },
  { id: 'lowerShare', view: 'front', group: 'proportions', label: 'Lower face share', explain: 'Nose base to chin, as a share of nose bridge to chin.', unit: '%', value: (p) => (height(p, 'noseBase', 'chin') / height(p, 'nasion', 'chin')) * 100, lines: [['noseBase', 'chin'], ['nasion', 'noseBase']] },
  { id: 'middleToLower', view: 'front', group: 'proportions', label: 'Middle to lower face', explain: 'Brows to nose base, divided by nose base to chin. Men tend to have a longer lower face.', unit: '×', value: (p) => height(p, 'glabella', 'noseBase') / height(p, 'noseBase', 'chin'), lines: [['glabella', 'noseBase'], ['noseBase', 'chin']] },
  { id: 'templeWidth', view: 'front', group: 'proportions', label: 'Forehead width', explain: 'Width between the temples, as a share of the width of the face.', unit: '%', value: (p) => (distance(p.templeL, p.templeR) / faceWidth(p)) * 100, lines: [['templeL', 'templeR'], ['faceL', 'faceR']] },
  { id: 'eyesInFace', view: 'front', group: 'proportions', label: 'Eye line in the face', explain: 'Outer eye corners, as a share of the width of the face.', unit: '%', value: (p) => (distance(p.eyeOuterL, p.eyeOuterR) / faceWidth(p)) * 100, lines: [['eyeOuterL', 'eyeOuterR'], ['faceL', 'faceR']] },
  { id: 'fwhr', view: 'front', group: 'proportions', label: 'Width to upper face height', explain: 'Width of the face, divided by brow to upper lip (often called FWHR).', unit: '×', value: (p) => faceWidth(p) / height(p, 'glabella', 'lipTop'), lines: [['faceL', 'faceR'], ['glabella', 'lipTop']] },

  { id: 'faceHeight', view: 'front', group: 'proportions', label: 'Whole face height to width', explain: 'Hairline to chin, divided by the width of the face.', unit: '×', value: (p) => height(p, 'hairline', 'chin') / faceWidth(p), lines: [['hairline', 'chin'], ['faceL', 'faceR']] },
  { id: 'cheekWidth', view: 'front', group: 'proportions', label: 'Cheeks to jaw', explain: 'Width between the cheekbones, divided by the width of the lower jaw.', unit: '×', value: (p) => distance(p.cheekL, p.cheekR) / distance(p.jawLowL, p.jawLowR), lines: [['cheekL', 'cheekR'], ['jawLowL', 'jawLowR']] },
  { id: 'earOut', view: 'front', group: 'proportions', label: 'Ears', explain: 'How far the ears stick out past the edge of the face, both sides averaged, as a share of the face width.', unit: '%', value: (p) => ((distance(p.earL, p.earR) - faceWidth(p)) / 2 / faceWidth(p)) * 100, lines: [['earL', 'faceL'], ['faceR', 'earR']] },

  // Front: eyes and brows
  { id: 'eyeSpacing', view: 'front', group: 'eyes', label: 'Eye spacing', explain: 'Gap between the inner corners, as a share of the outer corners.', unit: '%', value: (p) => (distance(p.eyeInnerL, p.eyeInnerR) / distance(p.eyeOuterL, p.eyeOuterR)) * 100, lines: [['eyeInnerL', 'eyeInnerR']] },
  { id: 'eyeToGap', view: 'front', group: 'eyes', label: 'Eye width to gap', explain: 'Width of one eye, divided by the gap between the eyes. 1 means the gap is one eye wide.', unit: '×', value: (p) => eyeWidth(p) / distance(p.eyeInnerL, p.eyeInnerR), lines: [...eyeLines, ['eyeInnerL', 'eyeInnerR']] },
  { id: 'eyeOpening', view: 'front', group: 'eyes', label: 'Eye height to width', explain: 'How open the eyes are, compared with their width.', unit: '%', value: (p) => both((s) => distance(p[`lidTop${s}`], p[`lidLow${s}`]) / distance(p[`eyeInner${s}`], p[`eyeOuter${s}`])) * 100, lines: [['lidTopL', 'lidLowL'], ['lidTopR', 'lidLowR'], ...eyeLines] },
  { id: 'eyeTilt', view: 'front', group: 'eyes', label: 'Eye tilt', explain: 'How much higher the outer eye corners are than the inner ones (canthal tilt).', unit: '°', value: eyeTilt, lines: eyeLines },
  { id: 'innerCorner', view: 'front', group: 'eyes', label: 'Inner eye corner', explain: 'Angle of the lids at the inner corner.', unit: '°', value: (p) => both((s) => angleAt(p[`lidTop${s}`], p[`eyeInner${s}`], p[`lidLow${s}`])), lines: [['eyeInnerL', 'lidTopL'], ['eyeInnerL', 'lidLowL'], ['eyeInnerR', 'lidTopR'], ['eyeInnerR', 'lidLowR']] },
  { id: 'outerCorner', view: 'front', group: 'eyes', label: 'Outer eye corner', explain: 'Angle of the lids at the outer corner.', unit: '°', value: (p) => both((s) => angleAt(p[`lidTop${s}`], p[`eyeOuter${s}`], p[`lidLow${s}`])), lines: [['eyeOuterL', 'lidTopL'], ['eyeOuterL', 'lidLowL'], ['eyeOuterR', 'lidTopR'], ['eyeOuterR', 'lidLowR']] },
  { id: 'pupils', view: 'front', group: 'eyes', label: 'Pupil distance', explain: 'Distance between the pupils, as a share of the width of the face.', unit: '%', value: (p) => (distance(p.pupilL, p.pupilR) / faceWidth(p)) * 100, lines: [['pupilL', 'pupilR'], ['faceL', 'faceR']] },
  { id: 'browHeight', view: 'front', group: 'eyes', label: 'Brow height', explain: 'Upper lid to the middle of the brow, as a share of the eye width.', unit: '%', value: (p) => both((s) => distance(p[`lidTop${s}`], middle(p[`browTop${s}`], p[`browLow${s}`])) / distance(p[`eyeInner${s}`], p[`eyeOuter${s}`])) * 100, lines: [['lidTopL', 'browLowL'], ['lidTopR', 'browLowR']] },
  { id: 'browThickness', view: 'front', group: 'eyes', label: 'Brow thickness', explain: 'Height of the brow above the pupil, as a share of the eye width.', unit: '%', value: (p) => both((s) => distance(p[`browTop${s}`], p[`browLow${s}`]) / distance(p[`eyeInner${s}`], p[`eyeOuter${s}`])) * 100, lines: [['browTopL', 'browLowL'], ['browTopR', 'browLowR']] },
  { id: 'browTilt', view: 'front', group: 'eyes', label: 'Brow tilt', explain: 'How much the brow rises from the inner end to its peak.', unit: '°', value: (p) => { const eyes = Math.atan2(p.eyeOuterR.y - p.eyeOuterL.y, p.eyeOuterR.x - p.eyeOuterL.x); const rise = (from: Point, to: Point) => Math.atan2(from.y - to.y, Math.abs(to.x - from.x)); return degrees((rise(p.browInL, p.browPeakL) - eyes + rise(p.browInR, p.browPeakR) + eyes) / 2) }, lines: [['browInL', 'browPeakL'], ['browInR', 'browPeakR']] },
  { id: 'browToFace', view: 'front', group: 'eyes', label: 'Brow length to face width', explain: 'Both brows together, as a share of the width of the face.', unit: '%', value: (p) => ((distance(p.browInL, p.browTailL) + distance(p.browInR, p.browTailR)) / faceWidth(p)) * 100, lines: [['browInL', 'browTailL'], ['browInR', 'browTailR'], ['faceL', 'faceR']] },
  { id: 'browLength', view: 'front', group: 'eyes', label: 'Brow length', explain: 'Inner to outer end of the brow, divided by the width of the eye.', unit: '×', value: (p) => both((s) => distance(p[`browIn${s}`], p[`browTail${s}`]) / distance(p[`eyeInner${s}`], p[`eyeOuter${s}`])), lines: [['browInL', 'browTailL'], ['browInR', 'browTailR'], ...eyeLines] },
  { id: 'browEnd', view: 'front', group: 'eyes', label: 'Brow tail height', explain: 'How far the outer end of the brow is above the outer eye corner, as a share of the eye width.', unit: '%', value: (p) => both((s) => raised(p, `browTail${s}`, `eyeOuter${s}`) / distance(p[`eyeInner${s}`], p[`eyeOuter${s}`])) * 100, lines: [['browTailL', 'eyeOuterL'], ['browTailR', 'eyeOuterR']] },

  // Front: nose
  { id: 'noseWidth', view: 'front', group: 'nose', label: 'Nose width', explain: 'Width of the nose, as a share of the width of the face.', unit: '%', value: (p) => (noseWidth(p) / faceWidth(p)) * 100, lines: [['noseL', 'noseR'], ['faceL', 'faceR']] },
  { id: 'noseLength', view: 'front', group: 'nose', label: 'Nose length', explain: 'Nose bridge to nose base, as a share of nose bridge to chin.', unit: '%', value: (p) => (height(p, 'nasion', 'noseBase') / height(p, 'nasion', 'chin')) * 100, lines: [['nasion', 'noseBase']] },
  { id: 'noseShape', view: 'front', group: 'nose', label: 'Nose width to length', explain: 'Width of the nose, as a share of its length (nasal index).', unit: '%', value: (p) => (noseWidth(p) / height(p, 'nasion', 'noseBase')) * 100, lines: [['noseL', 'noseR'], ['nasion', 'noseBase']] },
  { id: 'eyesToNose', view: 'front', group: 'nose', label: 'Eye gap to nose width', explain: 'Gap between the eyes, divided by the width of the nose.', unit: '×', value: (p) => distance(p.eyeInnerL, p.eyeInnerR) / noseWidth(p), lines: [['eyeInnerL', 'eyeInnerR'], ['noseL', 'noseR']] },
  { id: 'noseCenter', view: 'front', group: 'nose', label: 'Nose off center', explain: 'How far the nose tip is from the middle line, as a share of the face width. A turned head adds to it.', unit: '%', value: (p) => offCenter(p, 'noseTipFront'), lines: [['glabella', 'noseTipFront']] },
  { id: 'bridgeWidth', view: 'front', group: 'nose', label: 'Bridge width', explain: 'Width of the nose bridge, as a share of the width of the nose.', unit: '%', value: (p) => (distance(p.bridgeL, p.bridgeR) / noseWidth(p)) * 100, lines: [['bridgeL', 'bridgeR'], ['noseL', 'noseR']] },

  // Front: mouth
  { id: 'mouthWidth', view: 'front', group: 'mouth', label: 'Mouth width', explain: 'Width of the mouth, as a share of the width of the face.', unit: '%', value: (p) => (mouthWidth(p) / faceWidth(p)) * 100, lines: [['mouthL', 'mouthR'], ['faceL', 'faceR']] },
  { id: 'mouthToNose', view: 'front', group: 'mouth', label: 'Mouth to nose width', explain: 'Width of the mouth, divided by the width of the nose.', unit: '×', value: (p) => mouthWidth(p) / noseWidth(p), lines: [['mouthL', 'mouthR'], ['noseL', 'noseR']] },
  { id: 'mouthToPupils', view: 'front', group: 'mouth', label: 'Mouth to pupil distance', explain: 'Width of the mouth, as a share of the distance between the pupils.', unit: '%', value: (p) => (mouthWidth(p) / distance(p.pupilL, p.pupilR)) * 100, lines: [['mouthL', 'mouthR'], ['pupilL', 'pupilR']] },
  { id: 'lips', view: 'front', group: 'mouth', label: 'Lip fullness', explain: 'Height of the lips, divided by the width of the mouth.', unit: '×', value: (p) => distance(p.lipTop, p.lipBottom) / mouthWidth(p), lines: [['lipTop', 'lipBottom'], ['mouthL', 'mouthR']] },
  { id: 'lipBalance', view: 'front', group: 'mouth', label: 'Lower to upper lip', explain: 'Height of the lower lip, divided by the upper lip.', unit: '×', value: (p) => distance(p.lipBottom, p.lipLine) / distance(p.lipTop, p.lipLine), lines: [['lipTop', 'lipLine'], ['lipLine', 'lipBottom']] },
  { id: 'philtrumWidth', view: 'front', group: 'mouth', label: 'Cupid\'s bow width', explain: 'Distance between the two peaks of the upper lip, as a share of the mouth.', unit: '%', value: (p) => (distance(p.bowL, p.bowR) / mouthWidth(p)) * 100, lines: [['bowL', 'bowR'], ['mouthL', 'mouthR']] },
  { id: 'mouthPlace', view: 'front', group: 'mouth', label: 'Mouth position', explain: 'Mouth to chin, as a share of nose base to chin.', unit: '%', value: (p) => (height(p, 'lipLine', 'chin') / height(p, 'noseBase', 'chin')) * 100, lines: [['lipLine', 'chin'], ['noseBase', 'lipLine']] },
  { id: 'philtrumLength', view: 'front', group: 'mouth', label: 'Nose to lip distance', explain: 'Nose base to the upper lip, as a share of nose base to chin.', unit: '%', value: (p) => (height(p, 'noseBase', 'lipTop') / height(p, 'noseBase', 'chin')) * 100, lines: [['noseBase', 'lipTop']] },
  { id: 'mouthTilt', view: 'front', group: 'mouth', label: 'Mouth corners', explain: 'How far the corners are above (+) or below (-) the middle of the mouth, as a share of its width.', unit: '%', value: (p) => (both((s) => raised(p, `mouth${s}`, 'lipLine')) / mouthWidth(p)) * 100, lines: [['mouthL', 'lipLine'], ['lipLine', 'mouthR']] },

  // Front: jaw and chin
  { id: 'jawWidth', view: 'front', group: 'jaw', label: 'Jaw width', explain: 'Width at the jaw corners, as a share of the width of the face.', unit: '%', value: (p) => (jawWidth(p) / faceWidth(p)) * 100, lines: [['jawL', 'jawR'], ['faceL', 'faceR']] },
  { id: 'jawToEyes', view: 'front', group: 'jaw', label: 'Jaw to eye width', explain: 'Width at the jaw corners, divided by the outer eye corners.', unit: '×', value: (p) => jawWidth(p) / distance(p.eyeOuterL, p.eyeOuterR), lines: [['jawL', 'jawR'], ['eyeOuterL', 'eyeOuterR']] },
  { id: 'jawToTemples', view: 'front', group: 'jaw', label: 'Jaw to forehead width', explain: 'Width at the jaw corners, divided by the width between the temples.', unit: '×', value: (p) => jawWidth(p) / distance(p.templeL, p.templeR), lines: [['jawL', 'jawR'], ['templeL', 'templeR']] },
  { id: 'faceToJaw', view: 'front', group: 'jaw', label: 'Face height to jaw width', explain: 'Nose bridge to chin, divided by the jaw width.', unit: '×', value: (p) => height(p, 'nasion', 'chin') / jawWidth(p), lines: [['nasion', 'chin'], ['jawL', 'jawR']] },
  { id: 'lowerToJaw', view: 'front', group: 'jaw', label: 'Lower face to jaw width', explain: 'Nose base to chin, divided by the jaw width.', unit: '×', value: (p) => height(p, 'noseBase', 'chin') / jawWidth(p), lines: [['noseBase', 'chin'], ['jawL', 'jawR']] },
  { id: 'jawCorner', view: 'front', group: 'jaw', label: 'Jaw corner from the front', explain: 'Angle at the jaw corner between the side of the face and the chin, both sides averaged. Smaller means a squarer jaw.', unit: '°', value: (p) => both((s) => angleAt(p[`face${s}`], p[`jaw${s}`], p.chin)), lines: [['faceL', 'jawL'], ['jawL', 'chin'], ['faceR', 'jawR'], ['jawR', 'chin']] },
  { id: 'jawSlope', view: 'front', group: 'jaw', label: 'Jaw to chin angle', explain: 'Angle at the chin between the two jaw corners. Smaller means a more pointed face.', unit: '°', value: (p) => angleAt(p.jawL, p.chin, p.jawR), lines: [['jawL', 'chin'], ['chin', 'jawR']] },
  { id: 'eyesNoseJaw', view: 'front', group: 'jaw', label: 'Eyes and jaw in line', explain: 'The V from the outer eye corners to the nose base, minus the V of the jaw at the chin. Close to 0° means they run in parallel.', unit: '°', value: (p) => angleAt(p.eyeOuterL, p.noseBase, p.eyeOuterR) - angleAt(p.jawL, p.chin, p.jawR), lines: [['eyeOuterL', 'noseBase'], ['noseBase', 'eyeOuterR'], ['jawL', 'chin'], ['chin', 'jawR']] },
  { id: 'chinCenter', view: 'front', group: 'jaw', label: 'Chin off center', explain: 'How far the chin is from the middle line, as a share of the face width. A turned head adds to it.', unit: '%', value: (p) => offCenter(p, 'chin'), lines: [['glabella', 'chin']] },
  { id: 'neckToJaw', view: 'front', group: 'jaw', label: 'Neck to jaw width', explain: 'Width of the neck, as a share of the jaw width.', unit: '%', value: (p) => (distance(p.neckL, p.neckR) / jawWidth(p)) * 100, lines: [['neckL', 'neckR'], ['jawL', 'jawR']] },
  { id: 'neckWidth', view: 'front', group: 'jaw', label: 'Neck to face width', explain: 'Width of the neck, as a share of the width of the face.', unit: '%', value: (p) => (distance(p.neckL, p.neckR) / faceWidth(p)) * 100, lines: [['neckL', 'neckR'], ['faceL', 'faceR']] },
  { id: 'chinWidth', view: 'front', group: 'jaw', label: 'Chin width', explain: 'Width of the chin, as a share of the width of the mouth.', unit: '%', value: (p) => (distance(p.chinSideL, p.chinSideR) / mouthWidth(p)) * 100, lines: [['chinSideL', 'chinSideR'], ['mouthL', 'mouthR']] },

  // Side: nose
  { id: 'nasofrontal', view: 'side', group: 'nose', label: 'Forehead to nose angle', explain: 'Angle at the nose bridge (nasofrontal angle).', unit: '°', value: (p) => angleAt(p.glabella, p.nasion, p.noseTip), lines: [['glabella', 'nasion'], ['nasion', 'noseTip']] },
  { id: 'dorsum', view: 'side', group: 'nose', label: 'Nose bridge line', explain: 'Straightness of the bridge. 180° is straight, more is a bump, less is a curve inward.', unit: '°', value: (p) => { const angle = angleAt(p.nasion, p.dorsum, p.noseTip); return ahead(p, 'dorsum', 'nasion', 'noseTip') >= 0 ? 360 - angle : angle }, lines: [['nasion', 'dorsum'], ['dorsum', 'noseTip']] },
  { id: 'noseAngle', view: 'side', group: 'nose', label: 'Nose tip angle', explain: 'Angle between the bridge and the underside of the nose.', unit: '°', value: (p) => between(p.nasion.x - p.noseTip.x, p.nasion.y - p.noseTip.y, p.noseBase.x - p.columella.x, p.noseBase.y - p.columella.y), lines: [['nasion', 'noseTip'], ['columella', 'noseBase']] },
  { id: 'nasolabial', view: 'side', group: 'nose', label: 'Nose to upper lip angle', explain: 'Angle under the nose (nasolabial angle).', unit: '°', value: (p) => angleAt(p.columella, p.noseBase, p.lipUpper), lines: [['columella', 'noseBase'], ['noseBase', 'lipUpper']] },
  { id: 'noseDepth', view: 'side', group: 'nose', label: 'Nose projection', explain: 'Nose base to nose tip, as a share of the nose length.', unit: '%', value: (p) => (distance(p.noseBase, p.noseTip) / distance(p.nasion, p.noseBase)) * 100, lines: [['noseBase', 'noseTip'], ['nasion', 'noseBase']] },
  { id: 'wingDepth', view: 'side', group: 'nose', label: 'Nose depth from the wing', explain: 'Nose wing to nose tip, as a share of the nose length. Similar to the Goode ratio.', unit: '%', value: (p) => (distance(p.alar, p.noseTip) / distance(p.nasion, p.noseBase)) * 100, lines: [['alar', 'noseTip'], ['nasion', 'noseBase']] },
  { id: 'nasofacial', view: 'side', group: 'nose', label: 'Nose to face angle', explain: 'Angle between the bridge and the line from forehead to chin (nasofacial angle).', unit: '°', value: (p) => between(p.noseTip.x - p.nasion.x, p.noseTip.y - p.nasion.y, p.pogonion.x - p.glabella.x, p.pogonion.y - p.glabella.y), lines: [['nasion', 'noseTip'], ['glabella', 'pogonion']] },
  { id: 'noseTurn', view: 'side', group: 'nose', label: 'Nose tip rotation', explain: 'How far the underside of the nose points up (+) or down (-) with the head level.', unit: '°', value: (p) => degrees(Math.atan2(upBy(p, 'noseBase', 'columella'), forwardBy(p, 'noseBase', 'columella'))), lines: [['noseBase', 'columella']] },
  { id: 'noseOut', view: 'side', group: 'nose', label: 'Nose tip from the eye', explain: 'How far the nose tip is in front of the eye, as a share of nose bridge to chin.', unit: '%', value: (p) => (forwardBy(p, 'eyeFront', 'noseTip') / distance(p.nasion, p.menton)) * 100, lines: [['eyeFront', 'noseTip'], ['nasion', 'menton']] },

  // Side: mouth
  { id: 'upperLipAhead', view: 'side', group: 'mouth', label: 'Upper lip projection', explain: 'How far the upper lip is in front of the line from nose base to chin fold, as a share of the nose length.', unit: '%', value: (p) => (ahead(p, 'lipUpper', 'noseBase', 'chinFold') / distance(p.nasion, p.noseBase)) * 100, lines: [['noseBase', 'chinFold']] },
  { id: 'lowerLipAhead', view: 'side', group: 'mouth', label: 'Lower lip projection', explain: 'How far the lower lip is in front of the line from nose base to chin fold, as a share of the nose length.', unit: '%', value: (p) => (ahead(p, 'lipLower', 'noseBase', 'chinFold') / distance(p.nasion, p.noseBase)) * 100, lines: [['noseBase', 'chinFold']] },
  { id: 'upperLipLine', view: 'side', group: 'mouth', label: 'Upper lip to E-line', explain: 'Distance from the line between nose tip and chin, as a share of that line. Minus means behind it.', unit: '%', value: (p) => (ahead(p, 'lipUpper', 'noseTip', 'pogonion') / distance(p.noseTip, p.pogonion)) * 100, lines: [['noseTip', 'pogonion']] },
  { id: 'lipLine', view: 'side', group: 'mouth', label: 'Lower lip to E-line', explain: 'Distance from the line between nose tip and chin, as a share of that line. Minus means behind it.', unit: '%', value: (p) => (ahead(p, 'lipLower', 'noseTip', 'pogonion') / distance(p.noseTip, p.pogonion)) * 100, lines: [['noseTip', 'pogonion']] },

  // Side: jaw and chin
  { id: 'mentolabial', view: 'side', group: 'jaw', label: 'Lower lip to chin angle', explain: 'Angle in the fold above the chin (mentolabial angle).', unit: '°', value: (p) => angleAt(p.lipLower, p.chinFold, p.pogonion), lines: [['lipLower', 'chinFold'], ['chinFold', 'pogonion']] },
  { id: 'chinAhead', view: 'side', group: 'jaw', label: 'Chin projection', explain: 'How far the chin is in front of the line from nose base to chin fold, as a share of the nose length.', unit: '%', value: (p) => (ahead(p, 'pogonion', 'noseBase', 'chinFold') / distance(p.nasion, p.noseBase)) * 100, lines: [['noseBase', 'chinFold'], ['chinFold', 'pogonion']] },
  { id: 'jawAngle', view: 'side', group: 'jaw', label: 'Jaw angle', explain: 'Ear, jaw corner and chin (gonial angle). The average comes from X-rays, so compare it loosely.', unit: '°', value: (p) => angleAt(p.tragus, p.gonion, p.menton), lines: [['tragus', 'gonion'], ['gonion', 'menton']] },
  { id: 'neckAngle', view: 'side', group: 'jaw', label: 'Chin to neck angle', explain: 'Angle between the face and the underside of the chin (cervicomental angle).', unit: '°', limits: { low: 60, high: 145, point: 'throat' }, value: (p) => between(p.glabella.x - p.pogonion.x, p.glabella.y - p.pogonion.y, p.throat.x - p.menton.x, p.throat.y - p.menton.y), lines: [['glabella', 'pogonion'], ['menton', 'throat']] },
  { id: 'chinHeight', view: 'side', group: 'jaw', label: 'Chin height', explain: 'Fold to bottom of the chin, divided by nose base to upper lip.', unit: '×', value: (p) => distance(p.chinFold, p.menton) / distance(p.noseBase, p.lipUpper), lines: [['chinFold', 'menton'], ['noseBase', 'lipUpper']] },
  { id: 'jawShape', view: 'side', group: 'jaw', label: 'Jaw height to length', explain: 'Ear to jaw corner, divided by jaw corner to chin.', unit: '×', value: (p) => distance(p.tragus, p.gonion) / distance(p.gonion, p.menton), lines: [['tragus', 'gonion'], ['gonion', 'menton']] },
  { id: 'throatLength', view: 'side', group: 'jaw', label: 'Chin to throat length', explain: 'Bottom of the chin to the throat corner, as a share of nose bridge to chin.', unit: '%', value: (p) => (distance(p.menton, p.throat) / distance(p.nasion, p.menton)) * 100, lines: [['menton', 'throat']] },
  { id: 'jawPlane', view: 'side', group: 'jaw', label: 'Jaw line slope', explain: 'How steeply the jaw line runs down from the jaw corner to the chin, with the head level (mandibular plane angle).', unit: '°', value: (p) => degrees(Math.atan2(-upBy(p, 'gonion', 'menton'), forwardBy(p, 'gonion', 'menton'))), lines: [['gonion', 'menton']] },
  { id: 'chinBack', view: 'side', group: 'jaw', label: 'Chin below the nose bridge', explain: 'How far the chin is in front of (+) or behind (-) the nose bridge with the head level, as a share of nose bridge to chin.', unit: '%', value: (p) => (forwardBy(p, 'nasion', 'pogonion') / distance(p.nasion, p.menton)) * 100, lines: [['nasion', 'pogonion']] },
  { id: 'mouthToJaw', view: 'side', group: 'jaw', label: 'Mouth to jaw corner', explain: 'Mouth corner to the jaw corner, as a share of nose bridge to chin.', unit: '%', value: (p) => (distance(p.mouthCorner, p.gonion) / distance(p.nasion, p.menton)) * 100, lines: [['mouthCorner', 'gonion']] },

  // Side: eye
  { id: 'eyeDepth', view: 'side', group: 'eyes', label: 'Eye depth', explain: 'How far the eye lies behind the nose bridge, as a share of nose bridge to chin. More means deeper set.', unit: '%', value: (p) => (forwardBy(p, 'eyeFront', 'nasion') / distance(p.nasion, p.menton)) * 100, lines: [['eyeFront', 'nasion']] },
  { id: 'browOverEye', view: 'side', group: 'eyes', label: 'Brow over the eye', explain: 'How far the forehead between the brows stands in front of the eye, as a share of nose bridge to chin.', unit: '%', value: (p) => (forwardBy(p, 'eyeFront', 'glabella') / distance(p.nasion, p.menton)) * 100, lines: [['eyeFront', 'glabella']] },
  { id: 'eyeSupport', view: 'side', group: 'eyes', label: 'Eye over the lower lid', explain: 'How far the eye stands in front of the lower lid, as a share of nose bridge to chin. Similar to the orbital vector.', unit: '%', value: (p) => (forwardBy(p, 'lowerLid', 'eyeFront') / distance(p.nasion, p.menton)) * 100, lines: [['lowerLid', 'eyeFront']] },
  { id: 'eyeToEar', view: 'side', group: 'eyes', label: 'Eye to ear', explain: 'Outer eye corner to the ear, as a share of nose bridge to chin.', unit: '%', value: (p) => (distance(p.eyeOuter, p.tragus) / distance(p.nasion, p.menton)) * 100, lines: [['eyeOuter', 'tragus'], ['nasion', 'menton']] },

  // Side: whole profile
  { id: 'convexity', view: 'side', group: 'profile', label: 'Profile convexity', explain: 'Forehead, base of the nose and chin. 180° is a straight profile.', unit: '°', value: convexity, lines: [['glabella', 'noseBase'], ['noseBase', 'pogonion']] },
  { id: 'totalConvexity', view: 'side', group: 'profile', label: 'Profile with nose', explain: 'Forehead, nose tip and chin. Smaller means a more projected nose.', unit: '°', value: (p) => angleAt(p.glabella, p.noseTip, p.pogonion), lines: [['glabella', 'noseTip'], ['noseTip', 'pogonion']] },
  { id: 'middleAngle', view: 'side', group: 'profile', label: 'Midface height', explain: 'Nose bridge to nose base, seen from the ear.', unit: '°', value: (p) => angleAt(p.nasion, p.tragus, p.noseBase), lines: [['tragus', 'nasion'], ['tragus', 'noseBase']] },
  { id: 'lowerAngle', view: 'side', group: 'profile', label: 'Lower face height', explain: 'Nose base to chin, seen from the ear.', unit: '°', value: (p) => angleAt(p.noseBase, p.tragus, p.menton), lines: [['tragus', 'noseBase'], ['tragus', 'menton']] },
  { id: 'faceDepth', view: 'side', group: 'profile', label: 'Face depth', explain: 'Ear to nose base, as a share of nose bridge to chin.', unit: '%', value: (p) => (distance(p.tragus, p.noseBase) / distance(p.nasion, p.menton)) * 100, lines: [['tragus', 'noseBase'], ['nasion', 'menton']] },
  { id: 'zAngle', view: 'side', group: 'profile', label: 'Lip to chin line', explain: 'Angle between the level of the head and the line from the chin to the most forward lip (Z angle).', unit: '°', value: (p) => { const lip = forwardBy(p, 'lipUpper', 'lipLower') > 0 ? 'lipLower' : 'lipUpper'; return degrees(Math.atan2(upBy(p, 'pogonion', lip), -forwardBy(p, 'pogonion', lip))) }, lines: [['pogonion', 'lipUpper']] },
  { id: 'nasomental', view: 'side', group: 'profile', label: 'Nose to chin angle', explain: 'Nose bridge, nose tip and chin (nasomental angle).', unit: '°', value: (p) => angleAt(p.nasion, p.noseTip, p.pogonion), lines: [['nasion', 'noseTip'], ['noseTip', 'pogonion']] },

  // Side: skull, and the skull compared with the face
  { id: 'faceToHead', view: 'side', group: 'head', label: 'Face height to head length', explain: 'Nose bridge to chin, as a share of the head from brow to back.', unit: '%', value: (p) => (distance(p.nasion, p.menton) / distance(p.glabella, p.occiput)) * 100, lines: [['nasion', 'menton'], ['glabella', 'occiput']] },
  { id: 'skullHeight', view: 'side', group: 'head', label: 'Skull height to length', explain: 'Ear to crown, as a share of the head from brow to back.', unit: '%', value: (p) => (upBy(p, 'tragus', 'crown') / distance(p.glabella, p.occiput)) * 100, lines: [['tragus', 'crown'], ['glabella', 'occiput']] },
  { id: 'faceToSkull', view: 'side', group: 'head', label: 'Face height to skull height', explain: 'Nose bridge to chin, as a share of ear to crown.', unit: '%', value: (p) => (distance(p.nasion, p.menton) / upBy(p, 'tragus', 'crown')) * 100, lines: [['nasion', 'menton'], ['tragus', 'crown']] },
  { id: 'behindEar', view: 'side', group: 'head', label: 'Skull behind the ear', explain: 'Ear to the back of the head, as a share of the head from brow to back.', unit: '%', value: (p) => (forwardBy(p, 'occiput', 'tragus') / forwardBy(p, 'occiput', 'glabella')) * 100, lines: [['occiput', 'tragus'], ['tragus', 'glabella']] },
  { id: 'aboveBrows', view: 'side', group: 'head', label: 'Skull above the brows', explain: 'Brow to crown, as a share of the whole head from chin to crown.', unit: '%', value: (p) => (upBy(p, 'glabella', 'crown') / upBy(p, 'menton', 'crown')) * 100, lines: [['glabella', 'crown'], ['menton', 'crown']] },
  { id: 'headShape', view: 'side', group: 'head', label: 'Head height to length', explain: 'Chin to crown, divided by brow to back of the head.', unit: '×', value: (p) => upBy(p, 'menton', 'crown') / forwardBy(p, 'occiput', 'glabella'), lines: [['menton', 'crown'], ['glabella', 'occiput']] },
  { id: 'foreheadSlope', view: 'side', group: 'head', label: 'Forehead slope', explain: 'How far the forehead leans back from upright. 0° is a vertical forehead.', unit: '°', value: (p) => degrees(Math.atan2(forwardBy(p, 'foreheadTop', 'glabella'), upBy(p, 'glabella', 'foreheadTop'))), lines: [['glabella', 'foreheadTop']] },
  { id: 'earLength', view: 'side', group: 'head', label: 'Ear length', explain: 'Top of the ear to the lobe, as a share of nose bridge to chin.', unit: '%', value: (p) => (distance(p.earTop, p.earLow) / distance(p.nasion, p.menton)) * 100, lines: [['earTop', 'earLow'], ['nasion', 'menton']] },
  { id: 'earShape', view: 'side', group: 'head', label: 'Ear width to length', explain: 'Ear opening to the back of the ear, as a share of its length.', unit: '%', value: (p) => (distance(p.tragus, p.earBack) / distance(p.earTop, p.earLow)) * 100, lines: [['tragus', 'earBack'], ['earTop', 'earLow']] },
  { id: 'earTilt', view: 'side', group: 'head', label: 'Ear tilt', explain: 'How far the ear leans back, with the head level.', unit: '°', value: (p) => degrees(Math.atan2(forwardBy(p, 'earTop', 'earLow'), upBy(p, 'earLow', 'earTop'))), lines: [['earLow', 'earTop']] },
  { id: 'backCurve', view: 'side', group: 'head', label: 'Back of the head curve', explain: 'How far the back of the head stands out from the line between crown and nape, as a share of the head length. A small value is a flat back.', unit: '%', value: (p) => { const [a, b, o] = [p.crown, p.nape, p.occiput]; return (Math.abs((b.x - a.x) * (o.y - a.y) - (b.y - a.y) * (o.x - a.x)) / distance(a, b) / distance(p.glabella, o)) * 100 }, lines: [['crown', 'nape'], ['crown', 'occiput'], ['occiput', 'nape']] },
  { id: 'neckDepth', view: 'side', group: 'head', label: 'Neck depth', explain: 'Throat to nape, as a share of the head from brow to back.', unit: '%', value: (p) => (distance(p.throat, p.nape) / distance(p.glabella, p.occiput)) * 100, lines: [['throat', 'nape'], ['glabella', 'occiput']] },
]

/** Everything that is measured. What has no average of its own is shown and not scored. */
export const DEFINITIONS: Definition[] = LIST.map((item) => ({ ...item, ...AVERAGES[item.id] }))

export type Measured = Pick<Definition, 'id' | 'view' | 'group' | 'label' | 'explain' | 'unit' | 'source' | 'lines'> & {
  value: number
  text: string
  average?: string
  range?: string
  z?: number
  score?: number
  /** The unchecked point that keeps this from being scored. */
  unsure?: string
  /** How much the value moves between readings of the same photo. */
  wobble?: string
}

const format = (value: number, unit: Definition['unit']) => (unit === '×' ? value.toFixed(2) : `${value.toFixed(unit === '°' ? 0 : 1)}${unit}`)

/**
 * 100 at the average, 78 at one standard deviation, 37 at two, 11 at three.
 */
export const scoreFor = (z: number) => Math.round(100 * Math.exp(-((z / 2) ** 2)))

/** One misplaced point should not ruin a category, so nothing counts as further away than this. */
const FURTHEST = 2.2
export const matchFor = (z: number) => scoreFor(Math.max(-FURTHEST, Math.min(FURTHEST, z)))

/** Average and spread for men or women. A background only moves the few averages that differ, and only halfway. */
export function normFor({ id, norm }: Pick<Definition, 'id' | 'norm'>, reference: Reference, background?: Background): Norm | undefined {
  const own = norm?.[reference]
  if (!own) return undefined
  const far = background ? DIFFERENT[id]?.[background] ?? 0 : 0
  return { mean: own.mean + far * MOVE * own.sd, sd: own.sd }
}

/** `guessed` holds points nobody has checked yet. Whatever needs one of them is shown but not scored. */
export function measure(view: View, points: Points, reference: Reference, readings: Points[] = [], guessed: string[] = [], background?: Background): Measured[] {
  return DEFINITIONS.filter((item) => item.view === view).map(({ id, group, label, explain, unit, norm, source, limits, value, lines }) => {
    let unsure: string | undefined
    const result = value(new Proxy(points, { get: (all, point: string) => {
      if (guessed.includes(point)) unsure = point
      return all[point]
    } }))
    if (limits && (result < limits.low || result > limits.high)) unsure ??= limits.point
    const others = readings.map(value)
    const spread = others.length > 1 ? Math.sqrt(others.reduce((sum, other) => sum + (other - result) ** 2, 0) / others.length) : undefined
    const base = { id, view, group, label, explain, unit, value: result, text: format(result, unit), source, lines, wobble: spread === undefined ? undefined : format(spread, unit) }
    const own = normFor({ id, norm }, reference, background)
    if (!own || !Number.isFinite(result)) return base
    if (unsure) return { ...base, unsure, average: format(own.mean, unit) }
    const { mean, sd } = own
    const z = (result - mean) / sd
    return { ...base, average: format(mean, unit), range: `${format(mean - sd, unit)} to ${format(mean + sd, unit)}`, z, score: matchFor(z) }
  })
}

/** Average distance between each point and the mirror image of its partner, as a share of the face width. The turn of the head is taken out first. */
export function asymmetry(seen: Deep[], width: number, height: number) {
  const landmarks = faceOn(seen, width, height)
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
