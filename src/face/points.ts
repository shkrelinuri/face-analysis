import type { Point, Points } from './measure.ts'

export type PointInfo = { id: string; label: string; help: string }

const front = (id: string, label: string, help = ''): PointInfo => ({ id, label, help })
const pairOf = (id: string, label: string, help = ''): PointInfo[] => [front(`${id}L`, `${label}, left`, help), front(`${id}R`, `${label}, right`, help)]

/** In the order they are checked, from top to bottom. */
export const FRONT_POINTS: PointInfo[] = [
  front('hairline', 'Hairline', 'Middle of the forehead, where the hair starts'),
  ...pairOf('temple', 'Temple', 'Side edge of the forehead, just above the tail of the brow'),
  ...pairOf('browIn', 'Inner brow end', 'Where the brow starts, near the nose'),
  ...pairOf('browPeak', 'Brow peak', 'Highest point of the brow'),
  ...pairOf('browTail', 'Outer brow end', 'Where the brow ends, on the ear side'),
  ...pairOf('browTop', 'Top of the brow', 'Above the pupil'),
  ...pairOf('browLow', 'Bottom of the brow', 'Above the pupil'),
  front('glabella', 'Between the brows', 'On the middle line, level with the brows'),
  front('nasion', 'Nose bridge', 'Deepest point of the bridge, between the eyes'),
  ...pairOf('bridge', 'Side of the bridge', 'Edge of the nose bridge, between eye corner and nose'),
  ...pairOf('eyeOuter', 'Outer eye corner', 'Where the lids meet, on the ear side'),
  ...pairOf('eyeInner', 'Inner eye corner', 'Where the lids meet, on the nose side'),
  ...pairOf('lidTop', 'Upper lid', 'Middle of the upper lid edge'),
  ...pairOf('lidLow', 'Lower lid', 'Middle of the lower lid edge'),
  ...pairOf('pupil', 'Pupil', 'Middle of the dark circle'),
  front('noseTipFront', 'Nose tip', 'Middle of the nose tip'),
  ...pairOf('nose', 'Nose edge', 'Widest part of the nose wing'),
  front('noseBase', 'Base of the nose', 'Where the nose meets the upper lip'),
  ...pairOf('bow', 'Cupid\'s bow peak', 'Highest point of the upper lip edge on this side'),
  front('lipTop', 'Top of the lips', 'Middle of the upper lip edge'),
  front('lipLine', 'Mouth line', 'Where the lips meet, in the middle'),
  front('lipBottom', 'Bottom of the lips', 'Middle of the lower lip edge'),
  ...pairOf('mouth', 'Mouth corner', 'Where the lips end'),
  front('chin', 'Bottom of the chin', 'Lowest point of the chin'),
  ...pairOf('chinSide', 'Side of the chin', 'Where the chin turns into the jaw'),
  ...pairOf('cheek', 'Cheekbone', 'Fullest part of the cheekbone, below the outer eye corner'),
  ...pairOf('face', 'Face edge', 'Beside the ear'),
  ...pairOf('ear', 'Outer ear', 'The outermost edge of the ear. When hair covers it, say that you can\'t see it'),
  ...pairOf('jaw', 'Jaw corner', 'Where the side of the face turns toward the chin'),
  ...pairOf('jawLow', 'Lower jaw', 'Halfway between jaw corner and chin, on the edge of the face'),
  ...pairOf('neck', 'Neck edge', 'Narrowest part of the neck, below the chin'),
]

const MESH: Record<string, number> = {
  glabella: 9, nasion: 168, noseTipFront: 1, noseBase: 2, lipTop: 0, lipBottom: 17, chin: 152,
  browTailL: 70, browTailR: 300, bridgeL: 193, bridgeR: 417, chinSideL: 176, chinSideR: 400, cheekL: 116, cheekR: 345, jawLowL: 136, jawLowR: 365,
  browInL: 107, browInR: 336, browPeakL: 105, browPeakR: 334, browTopL: 105, browTopR: 334, browLowL: 52, browLowR: 282,
  eyeOuterL: 33, eyeInnerL: 133, eyeInnerR: 362, eyeOuterR: 263, lidTopL: 159, lidTopR: 386, lidLowL: 145, lidLowR: 374, pupilL: 468, pupilR: 473,
  noseL: 48, noseR: 278, bowL: 37, bowR: 267, mouthL: 61, mouthR: 291, faceL: 234, faceR: 454, jawL: 58, jawR: 288,
}

/** What the outline models add: the hair edge, the neck and the ears, which the face model does not see. */
export type FrontExtras = Partial<Record<'hairline' | 'neckL' | 'neckR' | 'earL' | 'earR', Point>>

/** Points from the face model, plus the hairline and neck. Without the outline models those two are a first guess. */
export function frontPoints(landmarks: Point[], width: number, height: number, extras: FrontExtras = {}): Points {
  const at = (index: number) => ({ x: landmarks[index].x * width, y: landmarks[index].y * height })
  const points: Points = Object.fromEntries(Object.entries(MESH).map(([id, index]) => [id, at(index)]))
  points.lipLine = { x: (at(13).x + at(14).x) / 2, y: (at(13).y + at(14).y) / 2 }
  // Halfway between two points on the edge of the face model.
  const half = (a: number, b: number) => ({ x: (at(a).x + at(b).x) / 2, y: (at(a).y + at(b).y) / 2 })
  points.templeL = half(54, 21)
  points.templeR = half(284, 251)
  const { glabella, chin, jawL, jawR } = points
  const up = { x: glabella.x - chin.x, y: glabella.y - chin.y }
  const inside = (point: Point) => ({ x: Math.max(0, Math.min(width, point.x)), y: Math.max(0, Math.min(height, point.y)) })
  points.hairline = extras.hairline ?? inside({ x: glabella.x + up.x * 0.36, y: glabella.y + up.y * 0.36 })
  const neck = (jaw: Point, other: Point) => inside({ x: jaw.x + (other.x - jaw.x) * 0.1 - up.x * 0.36, y: jaw.y + (other.y - jaw.y) * 0.1 - up.y * 0.36 })
  const { faceL, faceR } = points
  const ear = (edge: Point, other: Point) => inside({ x: edge.x + (edge.x - other.x) * 0.08, y: edge.y + (edge.y - other.y) * 0.08 })
  points.earL = extras.earL ?? ear(faceL, faceR)
  points.earR = extras.earR ?? ear(faceR, faceL)
  points.neckL = extras.neckL ?? neck(jawL, jawR)
  points.neckR = extras.neckR ?? neck(jawR, jawL)
  return points
}

export const SIDE_POINTS: PointInfo[] = [
  { id: 'crown', label: 'Crown', help: 'The highest point of the skull. With thick hair, go inward to where the skull is' },
  { id: 'foreheadTop', label: 'Upper forehead', help: 'On the outline, just below the hairline' },
  { id: 'glabella', label: 'Forehead', help: 'The most forward point between the brows' },
  { id: 'nasion', label: 'Nose bridge', help: 'The deepest point of the bridge, near the eye' },
  { id: 'eyeFront', label: 'Front of the eye', help: 'The most forward point of the eyeball, between the lids' },
  { id: 'eyeOuter', label: 'Outer eye corner', help: 'Where the lids meet, on the ear side' },
  { id: 'lowerLid', label: 'Lower lid', help: 'The front edge of the lower lid, right under the eyeball' },
  { id: 'dorsum', label: 'Middle of the bridge', help: 'On the outline, halfway between nose bridge and nose tip' },
  { id: 'noseTip', label: 'Nose tip', help: 'The most forward point of the nose' },
  { id: 'columella', label: 'Under the nose tip', help: 'The most forward point of the strip between the nostrils' },
  { id: 'noseBase', label: 'Base of the nose', help: 'The corner where the nose meets the upper lip' },
  { id: 'alar', label: 'Nose wing', help: 'Where the nose wing meets the cheek' },
  { id: 'lipUpper', label: 'Upper lip', help: 'The most forward point of the upper lip edge' },
  { id: 'stomion', label: 'Mouth line', help: 'Where the lips meet' },
  { id: 'mouthCorner', label: 'Mouth corner', help: 'Where the lips end' },
  { id: 'lipLower', label: 'Lower lip', help: 'The most forward point of the lower lip edge' },
  { id: 'chinFold', label: 'Fold above the chin', help: 'The deepest point between lower lip and chin' },
  { id: 'pogonion', label: 'Chin', help: 'The most forward point of the chin' },
  { id: 'menton', label: 'Bottom of the chin', help: 'The lowest point of the chin' },
  { id: 'throat', label: 'Throat corner', help: 'Where the underside of the chin turns into the neck' },
  { id: 'gonion', label: 'Jaw corner', help: 'The corner of the jaw below the ear' },
  { id: 'tragus', label: 'Ear', help: 'The small bump in front of the ear canal' },
  { id: 'earTop', label: 'Top of the ear', help: 'The highest point of the ear' },
  { id: 'earBack', label: 'Back of the ear', help: 'The point of the ear furthest back' },
  { id: 'earLow', label: 'Ear lobe', help: 'The lowest point of the ear lobe' },
  { id: 'occiput', label: 'Back of the head', help: 'The point furthest back. With thick hair, go inward to where the skull is' },
  { id: 'nape', label: 'Nape', help: 'The deepest point between the back of the head and the neck' },
]

/** The score counts left and right as one point. This gives the first of the two, with a name for both. */
export function wholePoint(point: string, view: 'front' | 'side') {
  const list = view === 'front' ? FRONT_POINTS : SIDE_POINTS
  const own = list.find(({ id }) => id === point) ?? list.find(({ id }) => id === `${point}L`)!
  return { id: own.id, name: own.label.replace(', left', '').toLowerCase() }
}

/** Points inside the outline. When they can't be read, they start where they sit on an average head. */
export const SIDE_INNER = ['eyeFront', 'eyeOuter', 'lowerLid', 'mouthCorner', 'earTop', 'earBack', 'earLow'] as const
/** Where they are on an average 3D head that looks to the right, from the nose bridge or the ear. Nose bridge to chin is 1. */
const AVERAGE: Record<(typeof SIDE_INNER)[number], [from: string, x: number, y: number]> = {
  eyeFront: ['nasion', -0.084, 0.051], eyeOuter: ['nasion', -0.166, 0.067], lowerLid: ['nasion', -0.097, 0.103], mouthCorner: ['stomion', -0.067, 0.002],
  earTop: ['tragus', -0.131, -0.251], earBack: ['tragus', -0.253, -0.093], earLow: ['tragus', -0.011, 0.221],
}
export function innerPoints(points: Points): Points {
  const { nasion, menton, noseTip, throat } = points
  const side = Math.sign(noseTip.x - throat.x) || 1
  const down = { x: menton.x - nasion.x, y: menton.y - nasion.y }
  // On the average head the chin sits a little behind the nose bridge.
  const turn = -0.044 * side
  const low = { x: down.x * Math.cos(turn) - down.y * Math.sin(turn), y: down.x * Math.sin(turn) + down.y * Math.cos(turn) }
  const ahead = { x: low.y * side, y: -low.x * side }
  return Object.fromEntries(SIDE_INNER.map((id) => { const [from, x, y] = AVERAGE[id]; return [id, { x: points[from].x + ahead.x * x + low.x * y, y: points[from].y + ahead.y * x + low.y * y }] }))
}
