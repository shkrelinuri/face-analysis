import type { Point, Points } from './measure.ts'

export type PointInfo = { id: string; label: string; help: string }

export const FRONT_POINTS: PointInfo[] = [
  { id: 'hairline', label: 'Hairline', help: 'Middle of the forehead, where the hair starts' },
  { id: 'glabella', label: 'Between the brows', help: 'On the middle line, level with the brows' },
  { id: 'nasion', label: 'Nose bridge', help: 'Deepest point of the bridge, between the eyes' },
  { id: 'noseBase', label: 'Base of the nose', help: 'Where the nose meets the upper lip' },
  { id: 'chin', label: 'Bottom of the chin', help: 'Lowest point of the chin' },
  { id: 'eyeOuterL', label: 'Outer eye corner, left', help: '' },
  { id: 'eyeInnerL', label: 'Inner eye corner, left', help: '' },
  { id: 'eyeInnerR', label: 'Inner eye corner, right', help: '' },
  { id: 'eyeOuterR', label: 'Outer eye corner, right', help: '' },
  { id: 'noseL', label: 'Nose edge, left', help: '' },
  { id: 'noseR', label: 'Nose edge, right', help: '' },
  { id: 'mouthL', label: 'Mouth corner, left', help: '' },
  { id: 'mouthR', label: 'Mouth corner, right', help: '' },
  { id: 'lipTop', label: 'Top of the lips', help: '' },
  { id: 'lipBottom', label: 'Bottom of the lips', help: '' },
  { id: 'faceL', label: 'Face edge, left', help: 'Beside the ear' },
  { id: 'faceR', label: 'Face edge, right', help: 'Beside the ear' },
  { id: 'jawL', label: 'Jaw corner, left', help: '' },
  { id: 'jawR', label: 'Jaw corner, right', help: '' },
  { id: 'neckL', label: 'Neck edge, left', help: 'Narrowest part of the neck' },
  { id: 'neckR', label: 'Neck edge, right', help: 'Narrowest part of the neck' },
]

const MESH: Record<string, number> = {
  glabella: 9, nasion: 168, noseBase: 2, chin: 152, eyeOuterL: 33, eyeInnerL: 133, eyeInnerR: 362, eyeOuterR: 263,
  noseL: 48, noseR: 278, mouthL: 61, mouthR: 291, lipTop: 0, lipBottom: 17, faceL: 234, faceR: 454, jawL: 58, jawR: 288,
}

/** Points the model finds, plus a first guess for the hairline and neck, which it does not see. */
export function frontPoints(landmarks: Point[], width: number, height: number): Points {
  const at = (index: number) => ({ x: landmarks[index].x * width, y: landmarks[index].y * height })
  const points: Points = Object.fromEntries(Object.entries(MESH).map(([id, index]) => [id, at(index)]))
  const { glabella, chin, jawL, jawR } = points
  const up = { x: glabella.x - chin.x, y: glabella.y - chin.y }
  const inside = (point: Point) => ({ x: Math.max(0, Math.min(width, point.x)), y: Math.max(0, Math.min(height, point.y)) })
  points.hairline = inside({ x: glabella.x + up.x * 0.36, y: glabella.y + up.y * 0.36 })
  const neck = (jaw: Point, other: Point) => inside({ x: jaw.x + (other.x - jaw.x) * 0.17 - up.x * 0.42, y: jaw.y - up.y * 0.42 })
  points.neckL = neck(jawL, jawR)
  points.neckR = neck(jawR, jawL)
  return points
}

export const SIDE_POINTS: PointInfo[] = [
  { id: 'glabella', label: 'Forehead', help: 'The most forward point between the brows' },
  { id: 'nasion', label: 'Nose bridge', help: 'The deepest point of the bridge, near the eye' },
  { id: 'noseTip', label: 'Nose tip', help: 'The most forward point of the nose' },
  { id: 'columella', label: 'Under the nose tip', help: 'The most forward point of the strip between the nostrils' },
  { id: 'noseBase', label: 'Base of the nose', help: 'The corner where the nose meets the upper lip' },
  { id: 'lipUpper', label: 'Upper lip', help: 'The most forward point of the upper lip edge' },
  { id: 'lipLower', label: 'Lower lip', help: 'The most forward point of the lower lip edge' },
  { id: 'chinFold', label: 'Fold above the chin', help: 'The deepest point between lower lip and chin' },
  { id: 'pogonion', label: 'Chin', help: 'The most forward point of the chin' },
  { id: 'menton', label: 'Bottom of the chin', help: 'The lowest point of the chin' },
  { id: 'throat', label: 'Throat corner', help: 'Where the underside of the chin turns into the neck' },
  { id: 'gonion', label: 'Jaw corner', help: 'The corner of the jaw below the ear' },
  { id: 'tragus', label: 'Ear', help: 'The small bump in front of the ear canal' },
]
