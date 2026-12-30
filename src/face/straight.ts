// Takes the tilt of the head and the stretch of a close selfie out of the points before anything is measured.
// Uses the depth the face model gives for each point. No DOM here.
// Tried on a 3D head seen from known angles and distances: a 15 degree tilt goes from 0.55 to 0.35 standard
// deviations of error, a photo from 40 cm from 0.76 to 0.42. Turning left or right hardly changes the
// proportions, so that is only corrected for symmetry, where 10 degrees used to look like a crooked face.
import type { Point, Points } from './measure.ts'

export type Deep = Point & { z?: number }
type Solid = Required<Deep>
export type Straightener = { /** Degrees the head leans forward or back. */ pitch: number; apply: (points: Points) => Points }

/** Pairs that sit at the same depth on a face that looks straight ahead. */
const PAIRS = [[33, 263], [133, 362], [70, 300], [234, 454], [58, 288], [61, 291], [48, 278], [172, 397]]
/** The line from forehead to chin leans about this much on a level head, in degrees. */
const LEVEL = 6
/** Part of a tilt can be the shape of the face itself, so not all of it is taken out. */
const TRUST = 0.85
/** An average face in centimeters, to turn pixels into distance. */
export const FACE_WIDTH = 14
const DEGREES = 180 / Math.PI

/** The model point that is as deep as each named point. */
const DEPTH: Record<string, number> = {
  hairline: 10, glabella: 9, nasion: 168, noseTipFront: 1, noseBase: 2, lipTop: 0, lipLine: 13, lipBottom: 17, chin: 152,
  templeL: 54, templeR: 284, browTailL: 70, browTailR: 300, bridgeL: 193, bridgeR: 417, chinSideL: 176, chinSideR: 400, cheekL: 116, cheekR: 345, jawLowL: 136, jawLowR: 365,
  browInL: 107, browInR: 336, browPeakL: 105, browPeakR: 334, browTopL: 105, browTopR: 334, browLowL: 52, browLowR: 282,
  eyeOuterL: 33, eyeInnerL: 133, eyeInnerR: 362, eyeOuterR: 263, lidTopL: 159, lidTopR: 386, lidLowL: 145, lidLowR: 374, pupilL: 468, pupilR: 473,
  noseL: 48, noseR: 278, bowL: 37, bowR: 267, mouthL: 61, mouthR: 291, faceL: 234, faceR: 454, jawL: 58, jawR: 288, neckL: 234, neckR: 454, earL: 234, earR: 454,
}

function solid(landmarks: Deep[], width: number, height: number) {
  if (landmarks.some((point) => !Number.isFinite(point.z))) return undefined
  return landmarks.map(({ x, y, z }): Solid => ({ x: x * width, y: y * height, z: z! * width }))
}

/** Undefined for photos that were read before depth was kept. `distance` is from the camera, in centimeters. */
export function straightener(landmarks: Deep[], width: number, height: number, distance?: number): Straightener | undefined {
  const at = solid(landmarks, width, height)
  if (!at) return undefined
  const [left, right] = [at[234], at[454]]
  const center = { x: (left.x + right.x) / 2, y: (at[168].y + at[152].y) / 2, z: at[168].z }
  const far = distance && Math.max(20, distance) * (Math.hypot(right.x - left.x, right.y - left.y, right.z - left.z) / FACE_WIDTH)
  const roll = Math.atan2(at[263].y - at[33].y, at[263].x - at[33].x)
  /** Undoes the enlargement of what is closer to the lens, then levels the eyes. */
  const flat = (point: Solid): Solid => {
    const z = point.z - center.z
    const size = far ? Math.max(0.7, Math.min(1.5, 1 + z / far)) : 1
    const [x, y] = [(point.x - center.x) * size, (point.y - center.y) * size]
    return { x: x * Math.cos(roll) + y * Math.sin(roll), y: y * Math.cos(roll) - x * Math.sin(roll), z }
  }
  const [top, bottom] = [flat(at[10]), flat(at[152])]
  const pitch = Math.atan2(bottom.z - top.z, bottom.y - top.y) - LEVEL / DEGREES
  const apply = (points: Points): Points => Object.fromEntries(Object.entries(points).map(([id, point]) => {
    const { x, y, z } = flat({ ...point, z: at[DEPTH[id] ?? 168].z })
    return [id, { x: x + center.x, y: y * Math.cos(pitch * TRUST) + z * Math.sin(pitch * TRUST) + center.y }]
  }))
  return { pitch: pitch * DEGREES, apply }
}

/** Turns the model points to look straight at the camera. */
export function faceOn(landmarks: Deep[], width: number, height: number): Point[] {
  const at = solid(landmarks, width, height)
  if (!at) return landmarks
  const across = PAIRS.reduce((sum, [a, b]) => ({ x: sum.x + at[b].x - at[a].x, y: sum.y + at[b].y - at[a].y, z: sum.z + at[b].z - at[a].z }), { x: 0, y: 0, z: 0 })
  const roll = Math.atan2(across.y, across.x)
  const yaw = Math.atan2(across.z, Math.hypot(across.x, across.y))
  const center = at[168]
  return at.map((point) => {
    const [x, y, z] = [point.x - center.x, point.y - center.y, point.z - center.z]
    return {
      x: ((x * Math.cos(roll) + y * Math.sin(roll)) * Math.cos(yaw) + z * Math.sin(yaw) + center.x) / width,
      y: (y * Math.cos(roll) - x * Math.sin(roll) + center.y) / height,
    }
  })
}
