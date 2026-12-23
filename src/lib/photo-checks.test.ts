import { describe, expect, it } from 'vitest'
import { checkPhoto, type FaceFacts } from './checks'
import { headAngles, measureFace, type Point } from './measure'

// A simple, perfectly even face: 468 points, only the ones the code reads are placed
function evenFace(): Point[] {
  const points: Point[] = Array.from({ length: 468 }, () => ({ x: 0, y: 0, z: 0 }))
  const set = (i: number, x: number, y: number, z = 0) => { points[i] = { x, y, z } }
  const pair = (right: number, left: number, x: number, y: number, z = 0) => { set(right, -x, y, z); set(left, x, y, z) }
  set(10, 0, -90); set(9, 0, -40); set(168, 0, -30); set(6, 0, -20); set(1, 0, 10, -30); set(2, 0, 20, -15)
  set(0, 0, 35, -12); set(17, 0, 50, -10); set(152, 0, 80)
  pair(33, 263, 45, -20); pair(133, 362, 15, -20); pair(159, 386, 30, -25); pair(145, 374, 30, -15)
  pair(70, 300, 50, -40); pair(105, 334, 30, -45); pair(107, 336, 12, -40); pair(98, 327, 12, 18)
  pair(61, 291, 25, 42); pair(234, 454, 70, 0, 40); pair(172, 397, 55, 50, 25); pair(150, 379, 30, 72, 8)
  return points
}
const turnHead = (points: Point[], degrees: number) => {
  const a = (degrees * Math.PI) / 180
  return points.map((p) => ({ x: p.x * Math.cos(a) - p.z * Math.sin(a), y: p.y, z: p.x * Math.sin(a) + p.z * Math.cos(a) }))
}

describe('measureFace', () => {
  it('measures an even face', () => {
    const result = measureFace(evenFace())
    expect(result.symmetry).toBeCloseTo(100, 5)
    expect(result.middleShare).toBeCloseTo(50, 5)
    expect(result.eyeSpacing).toBeCloseTo(1, 5)
  })
  it('gives the same result when the head is slightly turned', () => {
    expect(measureFace(turnHead(evenFace(), 10)).symmetry).toBeGreaterThan(99)
  })
  it('notices a real difference between the sides', () => {
    const face = evenFace()
    face[61] = { ...face[61], y: face[61].y + 14 }
    expect(measureFace(face).symmetry).toBeLessThan(99.5)
  })
  it('reads the head direction', () => {
    expect(headAngles(turnHead(evenFace(), 30)).turn).toBeCloseTo(30, 5)
  })
})

describe('checkPhoto', () => {
  const good: FaceFacts = { faces: 1, turn: 2, tilt: 1, size: 0.4, brightness: 140, sideLight: 10, sharpness: 80, resolution: 1200 }
  const levels = (kind: 'front' | 'side', facts: Partial<FaceFacts>) => checkPhoto(kind, { ...good, ...facts }).map((c) => c.level)

  it('accepts a good front photo', () => expect(new Set(levels('front', {}))).toEqual(new Set(['good'])))
  it('stops a front photo without a face', () => expect(levels('front', { faces: 0 })).toEqual(['bad']))
  it('only warns for a profile it cannot read', () => expect(levels('side', { faces: 0 })).toEqual(['warn']))
  it('stops a photo with two people', () => expect(levels('front', { faces: 2 })).toContain('bad'))
  it('asks to turn when the profile is a front photo', () => expect(levels('side', {})).toContain('warn'))
  it.each([{ brightness: 40 }, { sideLight: 80 }, { sharpness: 3 }, { size: 0.1 }, { turn: 25 }, { tilt: 15 }])('warns about %o', (facts) => expect(levels('front', facts)).toContain('warn'))
})
