import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { asymmetry, measure } from '../src/face/measure.ts'
import { frontPoints } from '../src/face/points.ts'
import { straightener, type Deep } from '../src/face/straight.ts'
import { cameraDistance, readLens } from '../src/photo/lens.ts'

const [WIDTH, HEIGHT] = [900, 1125]
const face = JSON.parse(readFileSync(new URL('../public/samples/front-points.json', import.meta.url), 'utf8')).landmarks as Required<Deep>[]

/** The same face, moved in space: leaning, turned, or seen from close by. */
function moved({ pitch = 0, yaw = 0, distance = 0 }) {
  const [p, y] = [pitch, yaw].map((degrees) => (degrees * Math.PI) / 180)
  const center = { x: face[168].x * WIDTH, y: ((face[168].y + face[152].y) / 2) * HEIGHT, z: face[168].z * WIDTH }
  const far = distance * (Math.hypot((face[454].x - face[234].x) * WIDTH, (face[454].y - face[234].y) * HEIGHT) / 14)
  return face.map((point) => {
    const [a, b, c] = [point.x * WIDTH - center.x, point.y * HEIGHT - center.y, point.z * WIDTH - center.z]
    const [b1, c1] = [b * Math.cos(p) - c * Math.sin(p), c * Math.cos(p) + b * Math.sin(p)]
    const [a2, c2] = [a * Math.cos(y) - c1 * Math.sin(y), c1 * Math.cos(y) + a * Math.sin(y)]
    const size = distance ? far / (far + c2) : 1
    return { x: (a2 * size + center.x) / WIDTH, y: (b1 * size + center.y) / HEIGHT, z: (c2 + center.z) / WIDTH }
  })
}
const values = (landmarks: Deep[], fix: boolean, distance?: number) => {
  const points = frontPoints(landmarks, WIDTH, HEIGHT)
  return measure('front', fix ? straightener(landmarks, WIDTH, HEIGHT, distance)!.apply(points) : points, 'male').filter((item) => item.z !== undefined && item.id !== 'neckToFace')
}
const error = (landmarks: Deep[], fix: boolean, distance?: number) => {
  const right = values(face, fix)
  const found = values(landmarks, fix, distance)
  return found.reduce((sum, item, index) => sum + Math.abs(item.z! - right[index].z!), 0) / found.length
}

test('a leaning head measures almost the same as a level one', () => {
  for (const pitch of [-15, -8, 8, 15]) assert.ok(error(moved({ pitch }), true) < error(moved({ pitch }), false) * 0.5, `${pitch}`)
})

test('the stretch of a close selfie is taken out when the distance is known', () => {
  for (const distance of [30, 50, 80]) assert.ok(error(moved({ distance }), true, distance) < error(moved({ distance }), false) * 0.5, `${distance}`)
})

test('a turned head does not look crooked', () => {
  const [level, turned] = [face, moved({ yaw: 12 })].map((landmarks) => asymmetry(landmarks, WIDTH, HEIGHT))
  assert.ok(Math.abs(turned - level) < 0.1, `${level} ${turned}`)
})

test('photos read before depth was kept are measured as they are', () => {
  assert.equal(straightener(face.map(({ x, y }) => ({ x, y })), WIDTH, HEIGHT), undefined)
})

/** A JPEG with nothing but camera data: focal length and size. */
function jpeg(little: boolean, focal: number, width: number, height: number) {
  const data = new DataView(new ArrayBuffer(120))
  const [short, long] = [(at: number, value: number) => data.setUint16(at, value, little), (at: number, value: number) => data.setUint32(at, value, little)]
  const entry = (at: number, tag: number, type: number, value: number) => { short(at, tag); short(at + 2, type); long(at + 4, 1); if (type === 3) short(at + 8, value); else long(at + 8, value) }
  data.setUint16(0, 0xffd8); data.setUint16(2, 0xffe1); data.setUint16(4, 100); data.setUint32(6, 0x45786966)
  const start = 12
  short(start, little ? 0x4949 : 0x4d4d); short(start + 2, 42); long(start + 4, 8)
  short(start + 8, 1); entry(start + 10, 0x8769, 4, 26)
  short(start + 26, 3); entry(start + 28, 0xa002, 4, width); entry(start + 40, 0xa003, 4, height); entry(start + 52, 0xa405, 3, focal)
  return data.buffer
}

test('the camera distance comes from the focal length in the photo', () => {
  for (const little of [true, false]) assert.deepEqual(readLens(jpeg(little, 24, 3024, 4032)), { focal: 24, width: 3024, height: 4032 })
  assert.equal(readLens(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).buffer), undefined)
  assert.equal(readLens(new ArrayBuffer(1)), undefined)
  // A face of a third of the width at 24 mm is roughly at arm's length.
  const near = cameraDistance({ focal: 24, width: 3024, height: 4032 }, { width: 3024, height: 4032 }, 1000)!
  assert.ok(near > 35 && near < 45, `${near}`)
  // Cropped after it was taken, so the focal length says nothing any more.
  assert.equal(cameraDistance({ focal: 24, width: 3024, height: 4032 }, { width: 2000, height: 2000 }, 1000), undefined)
})
