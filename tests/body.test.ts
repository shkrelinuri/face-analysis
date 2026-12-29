import assert from 'node:assert/strict'
import { test } from 'node:test'
import { combined, rateBody, shared } from '../src/face/body.ts'

test('taller men score higher, and it levels off', () => {
  const at = (height: number) => rateBody({ height }, 'male').height!
  assert.ok(at(165) < at(175) && at(175) < at(185))
  assert.equal(at(195), at(205))
})
test('height matters less for women', () => {
  const spread = (reference: 'male' | 'female') => rateBody({ height: 180 }, reference).height! - rateBody({ height: 165 }, reference).height!
  assert.ok(Math.abs(spread('female')) < Math.abs(spread('male')))
})
test('weights below the healthy range are never scored', () => {
  for (const [body, reference] of [[{ height: 170, weight: 48 }, 'female'], [{ fat: 11 }, 'female'], [{ fat: 4 }, 'male'], [{ height: 180, weight: 55 }, 'male']] as const) {
    const rating = rateBody(body, reference)
    assert.equal(rating.build, undefined)
    assert.ok(rating.note)
  }
})
test('leaner is not better inside the healthy range', () => {
  assert.equal(rateBody({ fat: 20 }, 'female').build, rateBody({ fat: 25 }, 'female').build)
  assert.equal(rateBody({ fat: 11 }, 'male').build, rateBody({ fat: 15 }, 'male').build)
})
test('an average man gets about 5', () => {
  const rating = rateBody({ height: 175, weight: 82, fat: 28 }, 'male')
  assert.ok(Math.abs(rating.height! - 5) < 0.3 && Math.abs(rating.build! - 5.5) < 1, JSON.stringify(rating))
})
test('without height and build there is no combined score', () => {
  assert.equal(combined(7, rateBody({}, 'male'), 'male'), undefined)
  assert.equal(combined(7, rateBody({ weight: 80 }, 'male'), 'male'), undefined)
  assert.ok(combined(7, rateBody({ height: 190 }, 'male'), 'male')! > 7)
})
test('a comparison only uses what both people have', () => {
  assert.deepEqual(shared({ height: 180, weight: 80 }, { height: 185, fat: 12 }), [{ height: 180 }, { height: 185 }])
  assert.deepEqual(shared({ height: 180 }, {}), [{}, {}])
})
