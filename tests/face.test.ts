import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { DEFINITIONS, GROUPS, SOURCES, angleAt, asymmetry, matchFor, measure, normFor, scoreFor, type Points } from '../src/face/measure.ts'
import { FRONT_POINTS, SIDE_POINTS, frontPoints } from '../src/face/points.ts'
import { hairStage, readFrontHair, readSideHair } from '../src/face/hair.ts'
import { faceSide, headBox, readProfile } from '../src/face/profile.ts'
import { FOUND, SIZE, back, findIn, forth, readNetwork, upright } from '../src/face/sidenet.ts'
import { readSkin, skinScore } from '../src/face/skin.ts'
import { APART, PILLARS, impacts, rate, rateSaved, scale, skinScale, symmetryScale, together, type Scored } from '../src/face/pillars.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL(`../public/samples/${name}`, import.meta.url), 'utf8'))
/** A drawn head that looks to the right. The outline tests build a whole head around it. */
const side: Points = JSON.parse(readFileSync(new URL('./side-points.json', import.meta.url), 'utf8'))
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
  assert.deepEqual(missing, ['wingDepth', 'jawAngle', 'middleAngle', 'lowerAngle', 'faceDepth', 'skullHeight', 'faceToSkull', 'behindEar', 'aboveBrows', 'headShape'])
  assert.equal(measure('side', side, 'male', [], ['gonion']).find((item) => item.id === 'jawAngle')!.unsure, 'gonion')
})

test('the skull is measured level, however the photo is tilted', () => {
  const skull = (points: Points) => measure('side', points, 'male').filter((item) => item.group === 'head').map((item) => item.value)
  close(skull(change(side, turn(0.3))), skull(side))
  close(skull(change(side, (x, y) => [900 - x, y])), skull(side))
  assert.ok(skull(side).every((value) => value > 0))
})

test('skull values that were only measured in men are not scored for women', () => {
  const women = measure('side', side, 'female').filter((item) => item.menOnly)
  assert.deepEqual(women.map((item) => item.id), ['behindEar', 'aboveBrows', 'headShape'])
  assert.ok(women.every((item) => item.score === undefined))
})

test('raising a value that lifts the score would cost points without it', () => {
  const measured = [...measure('front', front, 'male'), ...measure('side', side, 'male')]
  const list = impacts(measured, 'male', { marks: 0.02 })
  assert.equal(list.length, measured.filter((item) => item.score !== undefined).length)
  assert.ok(list[0].points > 0 && list.at(-1)!.points < 0)
  assert.ok(list.every(({ points }) => Math.abs(points) < 1.5), 'no single measurement decides the score')
})

/** A face with every measurement the same distance from the average. */
const person = (z: number, reference: 'male' | 'female' = 'male'): Scored[] => DEFINITIONS.filter((item) => item.norm?.[reference]).map(({ id, view, group }) => ({ id, view, group, z, score: scoreFor(z) }))

test('the four weights add up to 100', () => {
  assert.equal(PILLARS.reduce((sum, { share }) => sum + share, 0), 100)
})

test('5 is the average on every pillar', () => {
  assert.equal(scale(0), 5)
  for (const reference of ['male', 'female'] as const) {
    const { angularity, dimorphism } = rate(person(0, reference), reference).pillars
    assert.deepEqual([angularity, dimorphism], [5, 5])
  }
  assert.ok(skinScale(0) === 7.5 && skinScale(0.01) < 5.2 && skinScale(0.01) > 4.6 && skinScale(0.04) < 3.2)
  assert.equal(symmetryScale(0.9), 5)
})

test('a weak pillar pulls more than a strong one lifts', () => {
  const four = (a: number, b: number) => together({ harmony: 7, features: a, angularity: b, dimorphism: 7 })
  assert.ok(Math.abs(together({ harmony: 7, features: 7, angularity: 7, dimorphism: 7 }) - 7) < 1e-9)
  assert.ok(7 - four(7, 4) > four(7, 10) - 7)
})

test('the overall score stays between the lowest and the highest pillar', () => {
  const { overall, pillars } = rate([...measure('front', front, 'male'), ...measure('side', side, 'male')], 'male', { marks: 0.01, hair: 0, asymmetry: 1 })
  assert.ok(overall >= Math.min(...Object.values(pillars)) && overall <= Math.max(...Object.values(pillars)))
})

test('dimorphism goes up toward the average of the own group', () => {
  // A man with values further from the average of women scores higher, and the other way round.
  const toward = (reference: 'male' | 'female', sign: 1 | -1) => rate(person(0, reference).map((item) => ({ ...item, z: sign * Math.sign(APART[item.id] ?? 0) })), reference).pillars.dimorphism!
  assert.ok(toward('male', 1) > 6 && toward('male', -1) < 4)
  assert.ok(toward('female', -1) > 6 && toward('female', 1) < 4)
})

test('one point in a wrong place cannot take a whole category down', () => {
  assert.equal(matchFor(2.5), matchFor(40))
  assert.ok(matchFor(-40) > 20)
})

test('a sharper jaw costs less harmony than a softer one', () => {
  const jaw = (z: number) => rate(person(0).map((item) => (['jawWidth', 'jawToEyes'].includes(item.id) ? { ...item, z, score: matchFor(z) } : item)), 'male').views.front!
  assert.ok(jaw(2) > jaw(-2))
})

test('every scored value has an average that fits photos', () => {
  for (const item of DEFINITIONS.filter(({ norm }) => norm?.male)) {
    const [study, photo] = [item.norm!.male!, normFor(item, 'male')!]
    assert.ok(Math.abs(photo.mean - study.mean) <= 2 * study.sd && photo.sd > study.sd, item.id)
  }
})

test('the front counts more than the side in harmony', () => {
  const half = (near: 'front' | 'side') => rate(person(0).map((item) => (item.view === near ? item : { ...item, z: 2, score: scoreFor(2) })), 'male').pillars.harmony!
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
  assert.equal(stage(0.4, 0.49), 1)
  assert.equal(stage(0.4, 0.58), 2)
  assert.equal(stage(0.05, 0.05), null, 'a fringe hides the hairline')
  assert.equal(stage(0.4, 0.4, { top: 0.4, back: 0.9 }), 4)
  assert.equal(stage(0.4, 0.4, { top: 0, back: 0 }), 0, 'a clear hairline wins over a misread side photo')
  assert.equal(hairStage({ center: null, temples: null }, { top: 0, back: 0 }).stage, 6)
  assert.equal(hairStage(undefined, undefined).stage, null)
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
  for (const id of ['jawAngle', 'nasofrontal', 'noseAngle', 'jawWidth', 'middleToLower']) {
    const { norm } = DEFINITIONS.find((item) => item.id === id)!
    assert.notEqual(norm!.male!.mean, norm!.female!.mean, id)
  }
  assert.ok(APART.jawAngle < 0 && APART.neckToFace > 0)
  assert.ok(DEFINITIONS.filter(({ group }) => group === 'head').every(({ id }) => APART[id] === undefined), 'hair changes the head, so it says nothing about men and women')
})

test('a thin neck costs points, a normal one does not, and an unread neck is not scored', () => {
  const neck = (share: number, unsure: string[] = []) => {
    const face = Math.hypot(front.faceR.x - front.faceL.x, front.faceR.y - front.faceL.y)
    const middle = (front.faceL.x + front.faceR.x) / 2
    const points = { ...front, neckL: { x: middle - (face * share) / 2, y: 800 }, neckR: { x: middle + (face * share) / 2, y: 800 } }
    return measure('front', points, 'male', [], unsure).find((item) => item.id === 'neckToFace')!.score
  }
  assert.ok(neck(0.87)! > 90)
  assert.ok(neck(0.5)! < 25)
  assert.equal(neck(0.87, ['neckL']), undefined)
})
