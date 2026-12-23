export type Point = { x: number; y: number; z: number }
export type Measurements = {
  /** How closely the left side mirrors the right, as a percentage of face width */
  symmetry: number
  /** Share of brow-to-chin height that sits above the base of the nose */
  middleShare: number
  /** Gap between the eyes, counted in eye widths */
  eyeSpacing: number
  /** Face height divided by face width */
  lengthRatio: number
}

// Landmark numbers of the MediaPipe face mesh
const FOREHEAD = 10, BROW = 9, NOSE_BASE = 2, CHIN = 152, RIGHT_EDGE = 234, LEFT_EDGE = 454
const EYES = { rightOuter: 33, rightInner: 133, leftInner: 362, leftOuter: 263 }
const MIDLINE = [10, 9, 168, 6, 1, 2, 0, 17, 152]
const PAIRS = [[33, 263], [133, 362], [159, 386], [145, 374], [70, 300], [105, 334], [107, 336], [98, 327], [61, 291], [234, 454], [172, 397], [150, 379]]

const degrees = (radians: number) => (radians * 180) / Math.PI
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** Head direction in degrees. Expects points in pixels, with z on the same scale as x. */
export function headAngles(points: Point[]) {
  const right = points[RIGHT_EDGE], left = points[LEFT_EDGE]
  return {
    turn: degrees(Math.atan2(left.z - right.z, left.x - right.x)),
    tilt: degrees(Math.atan2(points[EYES.leftOuter].y - points[EYES.rightOuter].y, points[EYES.leftOuter].x - points[EYES.rightOuter].x)),
  }
}

/** Turns the face upright and square to the camera, so a small head turn doesn't read as asymmetry. */
function straighten(points: Point[]): Point[] {
  const { tilt } = headAngles(points)
  const origin = points[BROW]
  const rotate = (list: Point[], angle: number, b: 'y' | 'z') => {
    const cos = Math.cos(angle), sin = Math.sin(angle)
    return list.map((p) => ({ ...p, x: p.x * cos + p[b] * sin, [b]: p[b] * cos - p.x * sin }))
  }
  const centred = points.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y, z: p.z - origin.z }))
  const upright = rotate(centred, (tilt * Math.PI) / 180, 'y')
  return rotate(upright, (headAngles(upright).turn * Math.PI) / 180, 'z')
}

export function measureFace(input: Point[]): Measurements {
  const points = straighten(input)
  const width = distance(points[RIGHT_EDGE], points[LEFT_EDGE])
  const middle = MIDLINE.reduce((sum, i) => sum + points[i].x, 0) / MIDLINE.length
  const difference = PAIRS.reduce((sum, [r, l]) => {
    const mirrored = { ...points[r], x: 2 * middle - points[r].x }
    return sum + distance(mirrored, points[l])
  }, 0) / PAIRS.length

  const upper = Math.abs(points[NOSE_BASE].y - points[BROW].y)
  const lower = Math.abs(points[CHIN].y - points[NOSE_BASE].y)
  const eyeWidth = (distance(points[EYES.rightOuter], points[EYES.rightInner]) + distance(points[EYES.leftOuter], points[EYES.leftInner])) / 2

  return {
    symmetry: Math.max(0, 100 - (difference / width) * 100),
    middleShare: (upper / (upper + lower)) * 100,
    eyeSpacing: distance(points[EYES.rightInner], points[EYES.leftInner]) / eyeWidth,
    lengthRatio: distance(points[FOREHEAD], points[CHIN]) / width,
  }
}
