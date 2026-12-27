import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FACE_OUTLINE, analyze, measureBlur, measureLight, ramp, type FaceInput } from '../src/analysis/metrics.ts'

const width = 128
const height = 160
const crop = (paint: (x: number, y: number) => number) => ({
  luma: Uint8ClampedArray.from({ length: width * height }, (_, i) => paint(i % width, Math.floor(i / width))),
  mask: new Uint8Array(width * height).fill(1),
  width,
  height,
})
const checker = (low: number, high: number) => crop((x, y) => ((x >> 3) + (y >> 3)) % 2 ? high : low)

// A simple oval face, facing the camera, filling `size` of the photo height.
function face(changes: Partial<FaceInput> & { size?: number; centerX?: number } = {}): FaceInput {
  const { size = 0.5, centerX = 0.5, ...rest } = changes
  const landmarks = Array.from({ length: 478 }, () => ({ x: centerX, y: 0.5 }))
  FACE_OUTLINE.forEach((index, i) => {
    const angle = (i / FACE_OUTLINE.length) * 2 * Math.PI
    landmarks[index] = { x: centerX + Math.sin(angle) * size * 0.4, y: 0.5 - Math.cos(angle) * size * 0.5 }
  })
  landmarks[33] = { x: centerX - size * 0.25, y: 0.47 }
  landmarks[263] = { x: centerX + size * 0.25, y: 0.47 }
  landmarks[133] = { x: centerX - size * 0.1, y: 0.47 }
  landmarks[362] = { x: centerX + size * 0.1, y: 0.47 }
  landmarks[9] = { x: centerX, y: 0.44 }
  landmarks[2] = { x: centerX, y: 0.57 }
  return {
    landmarks,
    blendshapes: {},
    matrix: [1, 0, 0, 0, 0, 0.994, 0.105, 0, 0, -0.105, 0.994, 0, 0, 0, -50, 1],
    photoWidth: 1200,
    photoHeight: 1200,
    crop: checker(90, 170),
    ...rest,
  }
}
const score = (input: FaceInput, id: string) => analyze(input).checks.find((check) => check.id === id)!.score

test('a clean, centered photo passes every check', () => {
  const result = analyze(face())
  assert.ok(result.score >= 95, `score ${result.score}`)
  assert.equal(result.fixFirst, null)
})

test('ramp works in both directions and stays between 0 and 100', () => {
  assert.equal(ramp(5, 10, 20), 100)
  assert.equal(ramp(15, 10, 20), 50)
  assert.equal(ramp(30, 10, 20), 0)
  assert.equal(ramp(0.05, 0.3, 0.1), 0)
})

test('skin tone does not change the light score', () => {
  const light = score(face({ crop: checker(150, 215) }), 'light')
  const dark = score(face({ crop: checker(38, 105) }), 'light')
  assert.equal(light, 100)
  assert.equal(dark, 100)
})

test('uneven, blown out and very dark photos lose light points', () => {
  const uneven = crop((x) => (x < width / 2 ? 190 : 60))
  assert.ok(measureLight(uneven).stops > 2)
  assert.ok(score(face({ crop: uneven }), 'light') < 40)
  assert.ok(score(face({ crop: checker(150, 255) }), 'light') < 40)
  assert.ok(score(face({ crop: checker(4, 20) }), 'light') < 20)
})

test('the light tip names the darker side', () => {
  const check = analyze(face({ crop: crop((x) => (x < width / 2 ? 40 : 200)) })).checks[0]
  assert.match(check.measured, /darker on the left side/)
  assert.match(check.tip, /left side/)
})

test('blur lowers sharpness', () => {
  const sharp = checker(60, 190)
  const smooth = crop((x, y) => 125 + 60 * Math.sin(x / 12) * Math.cos(y / 12))
  assert.ok(measureBlur(sharp) < measureBlur(smooth))
  assert.ok(score(face({ crop: smooth }), 'sharpness') < 30)
})

test('small, cut-off and off-center faces lose framing points', () => {
  assert.ok(score(face({ size: 0.12 }), 'framing') < 30)
  assert.ok(score(face({ size: 1.05 }), 'framing') <= 20)
  assert.ok(score(face({ centerX: 0.8 }), 'framing') < 50)
})

test('closed eyes pull the whole score down', () => {
  const result = analyze(face({ blendshapes: { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 } }))
  assert.equal(result.fixFirst?.id, 'eyes')
  assert.ok(result.score < 70)
})

test('a turned head is reported in degrees', () => {
  const turn = (40 * Math.PI) / 180
  const matrix = [Math.cos(turn), 0, -Math.sin(turn), 0, 0, 0.994, 0.105, 0, Math.sin(turn), -0.105, Math.cos(turn), 0, 0, 0, -50, 1]
  const check = analyze(face({ matrix })).checks.find((item) => item.id === 'head')!
  assert.match(check.measured, /turned 40°/)
  assert.ok(check.score < 40)
})

test('small photos lose detail points', () => {
  assert.ok(score(face({ photoWidth: 200, photoHeight: 200 }), 'detail') < 30)
})
