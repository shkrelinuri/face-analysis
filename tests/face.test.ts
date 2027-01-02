import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { DEFINITIONS, GROUPS, SOURCES, angleAt, asymmetry, matchFor, measure, normFor, scoreFor, type Points } from '../src/face/measure.ts'
import { BACKGROUNDS, DIFFERENT, MOVE } from '../src/face/averages.ts'
import { FRONT_POINTS, SIDE_INNER, SIDE_POINTS, frontPoints, innerPoints, wholePoint } from '../src/face/points.ts'
import { hairStage, readFrontHair, readSideHair } from '../src/face/hair.ts'
import { faceSide, headBox, readProfile } from '../src/face/profile.ts'
import { FOUND, SIZE, back, findIn, forth, readNetwork, upright } from '../src/face/sidenet.ts'
import { readSkin, skinScore } from '../src/face/skin.ts'
import { AREAS, DIFFER, EDGES, FEATURES, FEATURE_SHARE, VIEW_SHARE, APART, PILLARS, SHARES, doubts, impacts, rate, rateSaved, oneIn, scale, skinAt, standing, symmetryAt, together, type Scored } from '../src/face/pillars.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'))
/** A drawn head that looks to the right. The outline tests build a whole head around it. */
const drawn: Points = JSON.parse(readFileSync(new URL('./side-points.json', import.meta.url), 'utf8'))
const side: Points = { ...innerPoints(drawn), ...drawn }
const mesh = load('front-points.json').landmarks
const front = frontPoints(mesh, 900, 1125)

const change = (points: Points, move: (x: number, y: number) => [number, number]): Points =>
  Object.fromEntries(Object.entries(points).map(([id, { x, y }]) => { const [nx, ny] = move(x, y); return [id, { x: nx, y: ny }] }))
const values = (view: 'front' | 'side', points: Points) => DEFINITIONS.filter((item) => item.view === view).map((item) => item.value(points))
const close = (a: number[], b: number[]) => a.forEach((value, index) => assert.ok(Math.abs(value - b[index]) < 1e-6, `${index}: ${value} and ${b[index]}`))
const turn = (angle: number) => (x: number, y: number): [number, number] => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)]

test('angles are right for known shapes', () => {
  assert.equal(Math.round(angleAt({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 1, y: 0 })), 90)
  assert.equal(Math.round(angleAt({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })), 180)
})

test('photo size and a tilted head do not change the values', () => {
  close(values('front', change(front, (x, y) => [x * 3, y * 3])), values('front', front))
  close(values('front', change(front, turn(0.2))), values('front', front))
  close(values('side', change(side, turn(-0.15))), values('side', side))
})

test('a profile facing left gives the same values as one facing right', () => {
  close(values('side', change(side, (x, y) => [-x, y])), values('side', side))
})

test('the three thirds add up to the whole face', () => {
  const [upper, middle, lower] = values('front', front)
  assert.ok(Math.abs(upper + middle + lower - 100) < 1e-6)
})

test('outer eye corners that are higher give a positive tilt', () => {
  const tilt = (points: Points) => DEFINITIONS.find((item) => item.id === 'eyeTilt')!.value(points)
  const level = { ...front, eyeOuterL: { x: 300, y: 480 }, eyeInnerL: { x: 400, y: 480 }, eyeInnerR: { x: 500, y: 480 }, eyeOuterR: { x: 600, y: 480 } }
  assert.ok(Math.abs(tilt(level)) < 1e-6)
  assert.ok(tilt({ ...level, eyeOuterL: { x: 300, y: 470 }, eyeOuterR: { x: 600, y: 470 } }) > 5)
})

test('a set-back midface reads above 180 degrees', () => {
  const value = DEFINITIONS.find((item) => item.id === 'convexity')!.value
  assert.ok(value(side) < 180)
  assert.ok(value({ ...side, noseBase: { ...side.noseBase, x: side.noseBase.x - 60 } }) > 180)
})

test('the lower lip is negative behind the E-line and positive in front', () => {
  const value = DEFINITIONS.find((item) => item.id === 'lipLine')!.value
  assert.ok(value({ ...side, lipLower: { ...side.lipLower, x: side.lipLower.x - 40 } }) < 0)
  assert.ok(value({ ...side, lipLower: { ...side.lipLower, x: side.lipLower.x + 40 } }) > 0)
})

test('scores fall with distance from the average, in both directions', () => {
  assert.deepEqual([0, 1, 2, 3].map(scoreFor), [100, 78, 37, 11])
  assert.equal(scoreFor(-2), scoreFor(2))
})

test('every measurement uses known points, and every average has a source', () => {
  const known = { front: new Set(FRONT_POINTS.map((item) => item.id)), side: new Set(SIDE_POINTS.map((item) => item.id)) }
  for (const item of DEFINITIONS) {
    item.lines.flat().forEach((id) => assert.ok(known[item.view].has(id), `${item.id}: ${id}`))
    assert.equal(Boolean(item.norm), Boolean(item.source && SOURCES[item.source]), item.id)
  }
  assert.ok(FRONT_POINTS.every((item) => front[item.id]))
})

test('a missing pillar passes its weight on instead of counting as zero', () => {
  const measured = [...measure('front', front, 'male'), ...measure('side', side, 'male')]
  const alone = rate(measured, 'male')
  assert.equal(alone.pillars.features, undefined)
  assert.ok(alone.overall > 0)
  assert.ok(rate(measured, 'male', { marks: 0, asymmetry: 0.3 }).overall > rate(measured, 'male', { marks: 0.2, asymmetry: 6 }).overall)
})

test('a measurement is not scored while one of its points is only a guess', () => {
  const ids = (guessed: string[]) => measure('side', side, 'male', [], guessed).filter((item) => item.score !== undefined).map((item) => item.id)
  const missing = ids([]).filter((id) => !ids(['tragus', 'gonion', 'alar']).includes(id))
  assert.deepEqual(missing, ['wingDepth', 'noseTurn', 'noseOut', 'jawAngle', 'jawPlane', 'chinBack', 'mouthToJaw', 'eyeDepth', 'browOverEye', 'eyeToEar', 'middleAngle', 'lowerAngle', 'faceDepth', 'zAngle', 'skullHeight', 'faceToSkull', 'behindEar', 'aboveBrows', 'headShape', 'foreheadSlope', 'earTilt'])
  assert.equal(measure('side', side, 'male', [], ['gonion']).find((item) => item.id === 'jawAngle')!.unsure, 'gonion')
})

test('the skull is measured level, however the photo is tilted', () => {
  const skull = (points: Points) => measure('side', points, 'male').filter((item) => item.group === 'head').map((item) => item.value)
  close(skull(change(side, turn(0.3))), skull(side))
  close(skull(change(side, (x, y) => [900 - x, y])), skull(side))
  assert.ok(skull(side).every((value) => value > 0))
})

test('raising a value that lifts the score would cost points without it', () => {
  const measured = [...measure('front', front, 'male'), ...measure('side', side, 'male')]
  const list = impacts(measured, 'male', { marks: 0.02 })
  assert.equal(list.length, measured.filter((item) => item.score !== undefined).length)
  assert.ok(list[0].points > 0 && list.at(-1)!.points < 0)
  assert.ok(list.every(({ points }) => Math.abs(points) < 1.5), 'no single measurement decides the score')
})

/** A face with every measurement the same distance from the average. */
const person = (z: number, reference: 'male' | 'female' = 'male'): Scored[] => DEFINITIONS.filter((item) => item.norm?.[reference]).map(({ id, view, group }) => ({ id, view, group, z, score: matchFor(z) }))

test('the four weights add up to 100 for men and women', () => {
  for (const reference of ['male', 'female'] as const) assert.equal(PILLARS.reduce((sum, { id }) => sum + SHARES[reference][id], 0), 100)
})

test('5 is the average on every pillar', () => {
  assert.equal(scale(0), 5)
  for (const reference of ['male', 'female'] as const) {
    const { angularity, dimorphism } = rate(person(0, reference), reference).pillars
    // The middle was set on real people, whose values are never all average at once.
    assert.ok([angularity!, dimorphism!].every((score) => Math.abs(score - 5) < 0.6), `${reference} ${angularity} ${dimorphism}`)
  }
  assert.ok(skinAt(0) > 1 && Math.abs(skinAt(0.0025)) < 0.3 && skinAt(0.04) < -2)
  assert.ok(Math.abs(symmetryAt(0.0038 * 100)) < 0.01 && symmetryAt(0.2) > 1 && symmetryAt(1) < -1.5)
})

test('every point is harder to reach than the one before', () => {
  assert.equal(scale(0), 5)
  assert.ok(Math.abs(scale(1) + scale(-1) - 10) < 1e-9)
  const steps = [0, 1, 2, 3, 4, 5].map(scale).map((value, index, all) => value - (all[index - 1] ?? value)).slice(1)
  assert.ok(steps.every((step, index) => step > 0 && step <= (steps[index - 1] ?? 9)), `${steps}`)
  assert.ok(scale(20) <= 9.6 && scale(-20) >= 0.4)
  assert.equal(standing({ above: 99, overall: 9 }), 'About 1 in 20,000')
  assert.equal(standing({ above: 97, overall: 8 }), 'About 1 in 300')
  assert.ok(oneIn(8.3) > 600 && oneIn(8.3) < 1500 && oneIn(8.5) >= 2000 && oneIn(8.5) <= 3000)
  assert.equal(standing({ above: 91 }), 'Top 9%')
  assert.equal(standing({ above: 31 }), 'Higher than 30% of people')
})

test('average people get about 5, an all average face about 7, and only near perfect ones get close to 10', () => {
  for (const reference of ['male', 'female'] as const) {
    const plain = { marks: 0.0025, asymmetry: 0.42, hair: 0 }
    const { overall } = rate(person(0, reference), reference, plain)
    assert.ok(overall >= 5.8 && overall <= 7.6, `${reference} ${overall}`)
    const best = person(0, reference).map((item) => {
      const sign = Object.assign({}, ...EDGES.map(({ from }) => from))[item.id] ?? Math.sign(DIFFER[item.id] ?? 0) * (reference === 'male' ? 1 : -1)
      return { ...item, z: 1.2 * sign, score: matchFor(1.2 * sign) }
    })
    assert.ok(rate(best, reference, { marks: 0, asymmetry: 0.2, hair: 0 }).overall > 8.8, reference)
  }
})

test('the overall score is the average of the pillars, by weight', () => {
  const four = (value: number) => ({ harmony: value, features: value, angularity: value, dimorphism: value })
  assert.equal(together(four(6.5), 'male'), 6.5)
  assert.ok(together({ ...four(6), harmony: 8 }, 'male') > together({ ...four(6), angularity: 8 }, 'male'))
  for (const z of [-1.5, -0.4, 0.3, 1.2]) for (const reference of ['male', 'female'] as const) {
    const { overall, pillars, ahead } = rate(person(z, reference), reference, { marks: 0.001, asymmetry: 0.3, hair: 1 })
    const scores = Object.values(pillars)
    assert.ok(overall >= Math.min(...scores) - 0.05 && overall <= Math.max(...scores) + 0.05, `${overall} ${scores}`)
    assert.deepEqual(Object.keys(ahead).sort(), Object.keys(pillars).sort())
  }
})

test('harmony is the average of the front and the side, and shows what each is made of', () => {
  const mixed = person(0).map((item) => (item.view === 'side' ? { ...item, z: 1.2, score: matchFor(1.2) } : item))
  const { views, pillars, parts } = rate(mixed, 'male')
  assert.ok(Math.abs(pillars.harmony! - (views.front! * VIEW_SHARE.front + views.side! * VIEW_SHARE.side) / 100) < 0.11)
  assert.deepEqual(Object.keys(parts.front).sort(), ['eyes', 'jaw', 'mouth', 'nose', 'proportions'])
  assert.deepEqual(Object.keys(parts.side).sort(), ['eyes', 'head', 'jaw', 'mouth', 'nose', 'profile'])
})

test('dimorphism is the average of its areas, and width is not sharpness', () => {
  for (const { from } of AREAS) assert.ok(from.every((id) => DIFFER[id]), `${from}`)
  const { areas, pillars } = rate(person(0.4), 'male')
  const total = AREAS.reduce((sum, { share }) => sum + share, 0)
  assert.ok(Math.abs(AREAS.reduce((sum, { id, share }) => sum + areas[id]! * share, 0) / total - pillars.dimorphism!) < 0.1)
  const wide = person(0).map((item) => (item.id === 'jawWidth' ? { ...item, z: 2 } : item))
  assert.equal(rate(wide, 'male').pillars.angularity, rate(person(0), 'male').pillars.angularity)
  assert.ok(rate(wide, 'male').areas.jaw! > 5)
})

test('a sharp jaw counts for men, and full lips cost little', () => {
  const only = (changes: Record<string, number>, reference: 'male' | 'female') => rate(person(0, reference).map((item) => (changes[item.id] === undefined ? item : { ...item, z: changes[item.id], score: matchFor(changes[item.id]) })), reference)
  const sharp = { jawAngle: -1, jawPlane: -1 }
  assert.ok(only(sharp, 'male').pillars.dimorphism! > only({}, 'male').pillars.dimorphism! + 0.1)
  assert.equal(only(sharp, 'female').pillars.dimorphism, only({}, 'female').pillars.dimorphism)
  const full = only({ lips: 1 }, 'male')
  assert.ok(full.areas.lips! > 2.5 && full.areas.lips! < 5)
  assert.ok(only({}, 'male').pillars.dimorphism! - full.pillars.dimorphism! < 0.3)
})

test('one wrong point costs little, is named, and counts once', () => {
  const ordinary = person(0).map((item, index) => { const z = (index % 2 ? 1 : -1) * 0.7; return { ...item, z, score: matchFor(z) } })
  const fold = ['mentolabial', 'chinAhead', 'upperLipAhead', 'lowerLipAhead', 'chinHeight']
  const wrong = ordinary.map((item) => (fold.includes(item.id) ? { ...item, z: 3, score: matchFor(3) } : item))
  const [before, after] = [ordinary, wrong].map((items) => rate(items, 'male'))
  assert.ok(before.views.side! - after.views.side! < 1.7, `${before.views.side} ${after.views.side}`)
  assert.ok(before.pillars.harmony! - after.pillars.harmony! < 1)
  assert.deepEqual(doubts(wrong, 'male'), [{ view: 'side', point: 'chinFold' }])
  assert.deepEqual(doubts(ordinary, 'male'), [])
  assert.deepEqual(wholePoint('neck', 'front'), { id: 'neckL', name: 'neck edge' })
})

test('no single measurement decides a view', () => {
  for (const reference of ['male', 'female'] as const) {
    const ordinary = person(0, reference).map((item, index) => { const z = (index % 2 ? 1 : -1) * 0.75; return { ...item, z, score: matchFor(z) } })
    const before = rate(ordinary, reference)
    for (const { id, view } of ordinary) for (const z of [-4, 4]) {
      const after = rate(ordinary.map((item) => (item.id === id ? { ...item, z, score: matchFor(z) } : item)), reference)
      assert.ok(before.views[view]! - after.views[view]! <= 1.5, `${id} ${before.views[view]} ${after.views[view]}`)
      assert.ok(Math.abs(before.overall - after.overall) <= 0.8, `${id} ${before.overall} ${after.overall}`)
    }
  }
})

test('an ordinary person gets about the same from the front and the side', () => {
  let seed = 7
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const people = Array.from({ length: 1500 }, () => rate(person(0).map((item) => { const z = 0.93 * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random()); return { ...item, z, score: matchFor(z) } }), 'male').views)
  const middle = (view: 'front' | 'side') => people.map((views) => views[view]!).sort((a, b) => a - b)[750]
  assert.ok(Math.abs(middle('front') - middle('side')) < 0.5, `${middle('front')} ${middle('side')}`)
})

test('a slightly sharper profile is not near the top in angularity', () => {
  const sharper = person(0).map((item) => { const sign = Object.assign({}, ...EDGES.map(({ from }) => from))[item.id]; return sign ? { ...item, z: 0.5 * sign, score: matchFor(0.5) } : item })
  const { angularity } = rate(sharper, 'male').pillars
  assert.ok(angularity! > 5.8 && angularity! < 8, `${angularity}`)
})

test('a head that is not sideways is noticed, and the side counts less', () => {
  const short = person(0).map((item) => (['noseDepth', 'wingDepth'].includes(item.id) ? { ...item, z: -2.2, score: matchFor(-2.2) } : item.view === 'side' ? { ...item, z: 1.8, score: matchFor(1.8) } : item))
  assert.deepEqual(doubts(short, 'male'), [{ view: 'side', turned: true }])
  const straight = short.map((item) => (item.id === 'noseDepth' ? { ...item, z: 1.8, score: matchFor(1.8) } : item))
  assert.ok(rate(short, 'male').pillars.harmony! > rate(straight, 'male').pillars.harmony!)
})

test('a background moves only the few averages that differ, and only halfway', () => {
  for (const { id: background } of BACKGROUNDS) for (const item of DEFINITIONS.filter(({ norm }) => norm)) {
    const [general, own] = [normFor(item, 'male')!, normFor(item, 'male', background)!]
    assert.equal(own.sd, general.sd)
    assert.ok(Math.abs(own.mean - general.mean - (DIFFERENT[item.id]?.[background] ?? 0) * MOVE * general.sd) < 1e-9)
    assert.ok(Math.abs(own.mean - general.mean) <= general.sd, item.id)
  }
  assert.ok(Object.keys(DIFFERENT).length < DEFINITIONS.length / 4)
  const total = Object.values(DIFFERENT).map((by) => Object.values(by).reduce((sum, value) => sum + value, 0))
  assert.ok(total.every((sum) => Math.abs(sum) < 1.2), 'the general average lies between the groups')
})

test('dimorphism goes up toward the average of the own group', () => {
  // A man with values further from the average of women scores higher, and the other way round.
  const toward = (reference: 'male' | 'female', sign: 1 | -1) => rate(person(0, reference).map((item) => ({ ...item, z: sign * Math.sign(DIFFER[item.id] ?? 0) })), reference).pillars.dimorphism!
  assert.ok(toward('male', 1) > 6 && toward('male', -1) < 4)
  assert.ok(toward('female', -1) > 6 && toward('female', 1) < 4)
})

test('one point in a wrong place cannot take a whole category down', () => {
  assert.equal(matchFor(2.5), matchFor(40))
  assert.ok(matchFor(-40) > 25)
})

test('a sharper jaw costs less harmony than a softer one', () => {
  const jaw = (z: number) => rate(person(-0.9).map((item) => (['jawWidth', 'jawToEyes'].includes(item.id) ? { ...item, z, score: matchFor(z) } : item)), 'male').views.front!
  assert.ok(jaw(0.8) > jaw(-0.8))
})

test('the front counts more than the side in harmony', () => {
  const half = (near: 'front' | 'side') => rate(person(0).map((item) => (item.view === near ? item : { ...item, z: 2, score: matchFor(2) })), 'male').pillars.harmony!
  assert.ok(half('front') > half('side'))
})

test('a throat point in the wrong place is not scored', () => {
  const wrong = { ...side, throat: { x: side.menton.x, y: side.menton.y + 200 } }
  const item = measure('side', wrong, 'male').find(({ id }) => id === 'neckAngle')!
  assert.equal(item.unsure, 'throat')
  assert.equal(item.score, undefined)
})

test('saved values give the same scores again', () => {
  const measured = [...measure('front', front, 'male'), ...measure('side', side, 'male')]
  const saved = Object.fromEntries(measured.map((item) => [item.id, Math.round(item.value * 100_000) / 100_000]))
  const extras = { marks: 0.01, hair: 1, asymmetry: 1.4 }
  assert.deepEqual(rateSaved(saved, 'male', extras), rate(measured, 'male', extras))
})

/** The drawn side face as a flat shape, drawn from its points, with a round head and a neck. */
function outline(mirrored: boolean) {
  const [width, height] = [900, 1125]
  const face = ['glabella', 'nasion', 'dorsum', 'noseTip', 'columella', 'noseBase', 'lipUpper', 'stomion', 'lipLower', 'chinFold', 'pogonion', 'menton', 'throat'].map((id) => side[id])
  const shape = [{ x: 380, y: 145 }, { x: 520, y: 165 }, { x: 605, y: 260 }, ...face, { x: 495, y: 1000 }, { x: 205, y: 1000 }, { x: 210, y: 600 }, { x: 130, y: 400 }, { x: 200, y: 220 }]
  const data = new Float32Array(width * height)
  for (let index = 0; index < data.length; index += 1) {
    const [x, y] = [mirrored ? width - 1 - (index % width) : index % width, Math.floor(index / width)]
    let inside = false
    shape.forEach((a, at) => {
      const b = shape[(at + 1) % shape.length]
      if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) inside = !inside
    })
    data[index] = inside ? 1 : 0
  }
  return { data, width, height }
}

test('the outline of a side photo gives the profile points, whichever way it faces', () => {
  for (const mirrored of [false, true]) {
    const mask = outline(mirrored)
    const found = readProfile(mask)!
    assert.equal(found.facing, mirrored ? 'left' : 'right')
    for (const id of ['nasion', 'noseTip', 'noseBase', 'chinFold', 'throat']) {
      const [x, y] = [mirrored ? 899 - side[id].x : side[id].x, side[id].y]
      const off = Math.hypot(found.points[id].x - x, found.points[id].y - y)
      assert.ok(off < 22, `${id} is ${off.toFixed(0)} pixels off`)
    }
    const [left, top, size, tall] = headBox(mask)!
    assert.ok(left < 130 && top < 145 && left + size > side.noseTip.x && top + tall > side.throat.y)
  }
})

test('the network places the ear and the jaw corner, and wins over a misread outline', () => {
  for (const mirrored of [false, true]) {
    const at = (points: Points) => (mirrored ? change(points, (x, y) => [899 - x, y]) : points)
    // The network is a few pixels off, and one point is where the outline does not expect it.
    const seen = at({ ...change(side, (x, y) => [x + 4, y - 3]), menton: { x: side.menton.x - 60, y: side.menton.y + 2 } })
    const { points, facing } = readProfile(outline(mirrored), mirrored ? 'left' : 'right', seen)!
    assert.equal(facing, mirrored ? 'left' : 'right')
    for (const id of ['tragus', 'gonion', 'alar']) assert.deepEqual(points[id], seen[id])
    assert.ok(Math.hypot(points.menton.x - seen.menton.x, points.menton.y - seen.menton.y) < 30)
    assert.ok(Math.hypot(points.noseTip.x - at(side).noseTip.x, points.noseTip.y - side.noseTip.y) < 22)
    assert.ok(['crown', 'occiput', 'nape', 'foreheadTop'].every((id) => Number.isFinite(points[id].x)))
  }
  // Without any outline the network alone still gives every point.
  const { points } = readProfile({ data: new Float32Array(900 * 1125), width: 900, height: 1125 }, 'right', side)!
  assert.ok(SIDE_POINTS.every(({ id }) => Number.isFinite(points[id].x) && Number.isFinite(points[id].y)))
})

test('the network file opens, and points come back to where they were', () => {
  const file = readFileSync(new URL('../public/models/side_points.bin', import.meta.url))
  const found = findIn(readNetwork(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer), new Uint8ClampedArray(SIZE * SIZE * 4).fill(128))
  assert.deepEqual(Object.keys(found), [...FOUND])
  assert.ok(Object.values(found).every(({ sure }) => sure < 0.5), 'an empty picture has no head in it')
  const view = upright({ x: 610, y: 300 }, { x: 590, y: 640 })
  const there = forth(view, { x: 333, y: 444 })
  assert.ok(Math.hypot(back(view, there).x - 333, back(view, there).y - 444) < 1e-6)
  assert.ok(Math.abs(forth(view, { x: 610, y: 300 }).x - 0.9 * SIZE) < 1e-6)
})

test('hair tells which way the head looks', () => {
  for (const mirrored of [false, true]) {
    const mask = outline(mirrored)
    // Hair on the back half of the head, away from the face.
    const hair = Float32Array.from({ length: mask.data.length }, (_, index) => { const x = index % 900; return mask.data[index] && (mirrored ? 899 - x : x) < 400 && index < 900 * 600 ? 1 : 0 })
    assert.equal(faceSide(mask, hair), mirrored ? 'left' : 'right')
    assert.equal(faceSide(mask, new Float32Array(mask.data.length)), undefined)
  }
})

test('the hairline is read from the front, with and without receding temples', () => {
  const [brow, chin] = [{ x: 500, y: 500 }, { x: 500, y: 900 }]
  // Hair starts at a height above the brows that can be different at the temples.
  const head = (middle: number, temple: number) => (x: number, y: number) => (500 - y > 400 * (Math.abs(x - 500) > 70 ? temple : middle) && y > 100 ? 1 : 0)
  const stage = (middle: number, temple: number, sideHair = { top: 1, back: 1 }) => hairStage(readFrontHair(head(middle, temple), brow, chin, 400), sideHair).stage
  assert.equal(stage(0.4, 0.4), 0)
  assert.equal(stage(0.4, 0.45), 1)
  assert.equal(stage(0.4, 0.58), 2)
  assert.equal(stage(0.05, 0.05), null, 'a fringe hides the hairline')
  assert.equal(stage(0.4, 0.4, { top: 0.4, back: 0.9 }), 4)
  assert.equal(stage(0.4, 0.4, { top: 0, back: 0 }), 0, 'a clear hairline wins over a misread side photo')
  assert.equal(hairStage({ center: null, temples: null }, { top: 0, back: 0 }).stage, 6)
  assert.equal(hairStage(undefined, undefined).stage, null)
  const sideHair = { top: 1, back: 1 }
  assert.equal(hairStage({ center: null, temples: null, bare: true }, sideHair).stage, 6, 'a bald head counts, whatever the side photo says')
  assert.equal(hairStage({ center: 0.43, temples: 0.43, cover: 0 }, sideHair).stage, 4, 'skin shows through thin hair')
  assert.equal(hairStage({ center: 0.43, temples: null }, sideHair).stage, 3, 'no hair above the temples')
  const bald = (hair: number) => rate(person(0.5), 'male', { marks: 0.0025, asymmetry: 0.42, hair }).pillars.features!
  assert.ok(bald(0) - bald(6) > 2.5)
})

test('light and contrast hardly change the skin score', () => {
  const [width, height] = [420, 300]
  let seed = 3
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5 }
  const dots = Array.from({ length: 60 }, () => [random() * 380 + 210, random() * 260 + 150])
  const look = (light: (value: number) => number, depth: number) => {
    const rgb = new Uint8ClampedArray(width * height * 4)
    for (let index = 0; index < width * height; index += 1) {
      const [x, y] = [index % width, Math.floor(index / width)]
      const shade = 1 + 0.12 * Math.sin(x / 60) + 0.1 * Math.cos(y / 50) + 0.03 * Math.sin(x / 2.1) * Math.sin(y / 2.3)
      const spot = dots.some(([dx, dy]) => Math.hypot(x - dx, y - dy) < 5) ? 1 - depth : 1
      ;[190, 140, 115].forEach((tone, channel) => { rgb[index * 4 + channel] = light(tone * shade * (channel ? spot : 1)) })
    }
    return readSkin({ rgb, mask: new Uint8Array(width * height).fill(1), width, height }).even
  }
  const plain = look((value) => value, 0.1)
  assert.ok(Math.abs(look((value) => value * 0.6, 0.1) - plain) < 0.2)
  assert.ok(look((value) => value, 0.3) < plain)
})

test('hair on top and back is read along the skull', () => {
  const inside = (x: number, y: number) => { const { data, width } = outlineRight; return data[Math.round(y) * width + Math.round(x)] ?? 0 }
  const outlineRight = outline(false)
  assert.deepEqual(readSideHair(() => 1, inside, side), { top: 1, back: 1 })
  assert.deepEqual(readSideHair(() => 0, inside, side), { top: 0, back: 0 })
  const sidesOnly = readSideHair((x) => (x < 300 ? 1 : 0), inside, side)
  assert.ok(sidesOnly.top === 0 && sidesOnly.back > 0.5)
})

test('an empty photo gives no profile', () => {
  assert.equal(readProfile({ data: new Float32Array(200 * 200), width: 200, height: 200 }), null)
})

test('a mirrored face has almost no left-right difference', () => {
  assert.ok(asymmetry(mesh, 900, 1125) < 0.6)
  const pushed = mesh.map((point: { x: number; y: number }, index: number) => (index === 291 ? { ...point, x: point.x + 0.1 } : point))
  assert.ok(asymmetry(pushed, 900, 1125) > asymmetry(mesh, 900, 1125) + 0.5)
})

function skin(tone: [number, number, number], spots: number) {
  const [width, height] = [300, 300]
  const rgb = new Uint8ClampedArray(width * height * 4)
  for (let index = 0; index < width * height; index += 1) {
    const [x, y] = [index % width, Math.floor(index / width)]
    // Soft light from one side, which should not count as a mark.
    const light = 1 - x / width / 3
    const spot = spots && x % spots < 7 && y % spots < 7
    tone.forEach((value, channel) => { rgb[index * 4 + channel] = value * light * (spot ? [0.92, 0.72, 0.72][channel] : 1) })
  }
  return readSkin({ rgb, mask: new Uint8Array(width * height).fill(1), width, height }).marks
}

test('skin tone and soft shadows do not count as marks, spots do', () => {
  for (const tone of [[235, 200, 180], [150, 105, 80], [85, 55, 42]] as [number, number, number][]) {
    assert.equal(skinScore(skin(tone, 0)), 100)
    const some = skinScore(skin(tone, 40))
    const many = skinScore(skin(tone, 22))
    assert.ok(some < 95 && many < some, `${tone}: ${some}, ${many}`)
  }
})

test('hair, lines and the edge of the face are not taken for skin marks', () => {
  const [width, height] = [300, 300]
  const read = (dark: (x: number, y: number) => boolean) => {
    const rgb = Uint8ClampedArray.from({ length: width * height * 4 }, (_, index) => { const pixel = index >> 2; return (dark(pixel % width, Math.floor(pixel / width)) ? [90, 50, 40, 255] : [210, 160, 140, 255])[index & 3] })
    return readSkin({ rgb, mask: new Uint8Array(width * height).fill(1), width, height }).marks
  }
  assert.equal(read(() => false), 0)
  assert.equal(read((x, y) => Math.abs(x - y / 3 - 80) < 2), 0, 'a hair')
  assert.equal(read((x) => x > 285), 0, 'shadow at the side')
  assert.equal(read((_, y) => Math.abs(y - 90) < 2), 0, 'a line on the forehead')
  assert.ok(read((x, y) => Math.hypot(x - 150, y - 150) < 4) > 0, 'a pimple')
})

test('women and men are compared with their own averages, also for the jaw angle', () => {
  for (const id of ['jawAngle', 'nasofrontal', 'noseAngle', 'jawWidth', 'cheekWidth']) {
    const { norm } = DEFINITIONS.find((item) => item.id === id)!
    assert.notEqual(norm!.male!.mean, norm!.female!.mean, id)
  }
  const jaw = DEFINITIONS.find(({ id }) => id === 'jawAngle')!.norm!
  assert.ok(jaw.male.mean < jaw.female.mean && APART.jawWidth > 0 && APART.cheekWidth < 0)
  assert.ok(DEFINITIONS.filter(({ group }) => group === 'head').every(({ id }) => APART[id] === undefined), 'hair changes the head, so it says nothing about men and women')
})

test('a thin neck costs points, a normal one does not, and an unread neck is not scored', () => {
  const neck = (share: number, unsure: string[] = []) => {
    const face = Math.hypot(front.faceR.x - front.faceL.x, front.faceR.y - front.faceL.y)
    const middle = (front.faceL.x + front.faceR.x) / 2
    const points = { ...front, neckL: { x: middle - (face * share) / 2, y: 800 }, neckR: { x: middle + (face * share) / 2, y: 800 } }
    return measure('front', points, 'male', [], unsure).find((item) => item.id === 'neckWidth')!.score
  }
  const { mean } = normFor(DEFINITIONS.find(({ id }) => id === 'neckWidth')!, 'male')!
  assert.ok(neck(mean / 100)! > 95)
  assert.ok(neck(0.5)! < 40)
  assert.equal(neck(0.87, ['neckL']), undefined)
})

test('a low dimorphism means close to the average of the other group', () => {
  for (const [reference, other] of [['male', 'female'], ['female', 'male']] as const) {
    const items = DEFINITIONS.filter((item) => item.norm).map(({ id, view, group, norm }) => { const z = (norm![other].mean - norm![reference].mean) / norm![reference].sd; return { id, view, group, z, score: matchFor(z) } })
    const { dimorphism } = rate(items, reference).pillars
    assert.ok(dimorphism! > 0.8 && dimorphism! < 2.5, `${reference} ${dimorphism}`)
  }
})

test('ears count only when they can be seen, and never as masculine or feminine', () => {
  const points = { ...front, earL: { x: front.faceL.x - 40, y: front.faceL.y }, earR: { x: front.faceR.x + 40, y: front.faceR.y } }
  const ears = (guessed: string[]) => measure('front', points, 'male', [], guessed).find(({ id }) => id === 'earOut')!
  assert.ok(ears([]).value > 0 && ears([]).score !== undefined)
  assert.equal(ears(['earL']).score, undefined)
  assert.equal(APART.earOut, undefined)
})

test('features and angularity come from their parts, and more spots or a softer jaw lower them', () => {
  const extras = { marks: 0.002, asymmetry: 0.4, hair: 1 }
  const { features, edges, pillars } = rate(person(0), 'male', extras)
  assert.deepEqual(Object.keys(features), [...FEATURES])
  assert.deepEqual(Object.keys(edges), EDGES.map(({ id }) => id))
  assert.ok(FEATURES.every((id) => FEATURE_SHARE[id] > 0))
  assert.ok(rate(person(0), 'male', { ...extras, marks: 0.02 }).pillars.features! < pillars.features!)
  const soft = person(0).map((item) => (item.id === 'jawAngle' ? { ...item, z: 1.5 } : item))
  assert.ok(rate(soft, 'male', extras).pillars.angularity! < pillars.angularity!)
})

test('the points inside the side view get a place on every head, facing either way', () => {
  const inner = innerPoints(drawn)
  assert.deepEqual(Object.keys(inner).sort(), [...SIDE_INNER].sort())
  assert.ok(inner.earTop.y < drawn.tragus.y && inner.earLow.y > drawn.tragus.y && inner.eyeFront.x < drawn.nasion.x)
  const mirrored = innerPoints(change(drawn, (x, y) => [-x, y]))
  for (const id of SIDE_INNER) assert.ok(Math.abs(mirrored[id].x + inner[id].x) < 1e-6 && Math.abs(mirrored[id].y - inner[id].y) < 1e-6, id)
})
