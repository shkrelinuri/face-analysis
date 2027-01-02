import { SIDE_INNER, innerPoints } from '../face/points'
import type { FaceLandmarker, FaceLandmarkerResult, ImageSegmenter } from '@mediapipe/tasks-vision'
import { asymmetry, type Points } from '../face/measure'
import type { FrontExtras } from '../face/points'
import { readFrontHair, readSideHair, type FrontHair, type SideHair } from '../face/hair'
import { faceSide, headBox, readProfile, type Facing } from '../face/profile'
import { SIZE, findSide, readNetwork, type Network, type Turn } from '../face/sidenet'
import { readSkin, skinAreas, type SkinStats } from '../face/skin'
import { FACE_OUTLINE, analyze, headPose, type Analysis, type Point } from './metrics'

/** What the face model returns for one face. */
export type Detection = { landmarks: Point[]; blendshapes: Record<string, number>; matrix: number[]; readings?: Point[][]; extras?: FrontExtras; hair?: FrontHair }
export type FrontResult = {
  quality: Analysis
  landmarks: Point[]
  /** The same photo read several times, slightly zoomed and turned. Shows how sure each value is. */
  readings: Point[][]
  extras: FrontExtras
  hair?: FrontHair
  width: number
  height: number
  smiling: boolean
  eyesClosed: boolean
  asymmetry: number
  /** Undefined when the photo is too small or blurry to tell. */
  skin?: SkinStats
}

const MAX_SIDE = 1600
const CROP_WIDTH = 256
const base = import.meta.env.BASE_URL

const loadVision = async () => {
  const vision = await import('@mediapipe/tasks-vision')
  return { vision, files: await vision.FilesetResolver.forVisionTasks(`${base}vision`) }
}

let landmarker: Promise<FaceLandmarker> | null = null
/** Downloads the model the first time (about 7 MB) and keeps it. */
function getLandmarker() {
  landmarker ??= loadVision().then(({ vision, files }) => vision.FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${base}models/face_landmarker.task`, delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 4,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  }))
  landmarker.catch(() => { landmarker = null })
  return landmarker
}

const segmenters: Record<string, Promise<ImageSegmenter>> = {}
/** `person` marks the whole person, `hair` only the hair. */
function getSegmenter(kind: 'person' | 'hair') {
  segmenters[kind] ??= loadVision().then(({ vision, files }) => vision.ImageSegmenter.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${base}models/${kind}_segmenter.tflite`, delegate: 'CPU' },
    runningMode: 'IMAGE',
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  }))
  segmenters[kind].catch(() => { delete segmenters[kind] })
  return segmenters[kind]
}

let network: Promise<Network> | null = null
function getNetwork() {
  network ??= fetch(`${base}models/side_points.bin`).then(async (response) => { if (!response.ok) throw new Error(); return readNetwork(await response.arrayBuffer()) })
  network.catch(() => { network = null })
  return network
}

/** Looks for a head from the side. The network only knows heads that look right, so the photo is mirrored for the others. */
async function findSidePoints(source: HTMLCanvasElement, mask: { data: Float32Array; width: number; height: number }, known?: Facing) {
  const { width, height } = source
  const net = await getNetwork()
  // The same picture with everything behind the person painted grey.
  const cover = document.createElement('canvas')
  cover.width = mask.width
  cover.height = mask.height
  const paint = cover.getContext('2d')!
  const grey = paint.createImageData(mask.width, mask.height)
  for (let index = 0; index < mask.data.length; index += 1) { grey.data.fill(128, index * 4, index * 4 + 3); grey.data[index * 4 + 3] = 255 * (1 - mask.data[index]) }
  paint.putImageData(grey, 0, 0)
  const small = document.createElement('canvas')
  small.width = SIZE
  small.height = SIZE
  const context = small.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  const look = (mirrored: boolean) => {
    const cut = ({ a, b, c, d }: Turn, plain: boolean) => {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.fillStyle = '#808080'
      context.fillRect(0, 0, SIZE, SIZE)
      context.setTransform(a, b, -b, a, c, d)
      if (mirrored) context.transform(-1, 0, 0, 1, width, 0)
      context.drawImage(source, 0, 0)
      if (plain) context.drawImage(cover, 0, 0, width, height)
      return context.getImageData(0, 0, SIZE, SIZE).data
    }
    // The head fills about half of this picture. Try a few sizes, in case the outline was misread.
    const wide = [1.35, 1, 1.8].map((zoom): Turn => { const scale = (SIZE / height) * zoom; return { a: scale, b: 0, c: SIZE / 2 - (width / 2) * scale, d: SIZE / 2 - height * 0.47 * scale } })
    const found = findSide(net, cut, wide)
    return found && { ...found, facing: mirrored ? 'left' as const : 'right' as const, points: mirrored ? Object.fromEntries(Object.entries(found.points).map(([id, { x, y }]) => [id, { x: width - x, y }])) : found.points }
  }
  const right = known === 'left' ? null : look(false)
  await pause()
  const left = known === 'right' ? null : look(true)
  return right && (!left || right.sure >= left.sure) ? right : left
}

/** How sure the network has to be of an eye, mouth or ear point, 0 to 1. */
const SEEN = 0.4

async function segment(kind: 'person' | 'hair', canvas: HTMLCanvasElement) {
  const result = (await getSegmenter(kind)).segment(canvas)
  const mask = result.confidenceMasks!.at(-1)!
  const read = { data: mask.getAsFloat32Array().slice(), width: mask.width, height: mask.height }
  result.close()
  return read
}

function drawTo(source: CanvasImageSource, width: number, height: number, area: [number, number, number, number]) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, ...area, 0, 0, width, height)
  return { canvas, context }
}

function cropFace(image: HTMLImageElement, outline: Point[]) {
  const xs = outline.map((point) => point.x * image.naturalWidth)
  const ys = outline.map((point) => point.y * image.naturalHeight)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const faceWidth = Math.max(...xs) - left
  const faceHeight = Math.max(...ys) - top
  // Never enlarge: that would make a small sharp photo look blurry.
  const width = Math.max(48, Math.round(Math.min(CROP_WIDTH, faceWidth)))
  const height = Math.round((faceHeight / faceWidth) * width)
  const { context } = drawTo(image, width, height, [left, top, faceWidth, faceHeight])
  const pixels = context.getImageData(0, 0, width, height).data

  context.clearRect(0, 0, width, height)
  context.beginPath()
  outline.forEach((_, index) => context.lineTo(((xs[index] - left) / faceWidth) * width, ((ys[index] - top) / faceHeight) * height))
  context.fill()
  const inside = context.getImageData(0, 0, width, height).data

  const luma = new Uint8ClampedArray(width * height)
  const mask = new Uint8Array(width * height)
  for (let index = 0; index < luma.length; index += 1) {
    luma[index] = pixels[index * 4] * 0.2126 + pixels[index * 4 + 1] * 0.7152 + pixels[index * 4 + 2] * 0.0722
    mask[index] = inside[index * 4 + 3] > 127 ? 1 : 0
  }
  return { luma, mask, width, height }
}

function detectIn(model: FaceLandmarker, image: HTMLImageElement, area: [number, number, number, number]): FaceLandmarkerResult {
  const [left, top, width, height] = area
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  const found = model.detect(drawTo(image, Math.round(width * scale), Math.round(height * scale), area).canvas)
  // Back to coordinates of the whole photo.
  const faceLandmarks = found.faceLandmarks.map((face) => face.map((point) => ({
    ...point,
    x: (left + point.x * width) / image.naturalWidth,
    y: (top + point.y * height) / image.naturalHeight,
    z: (point.z * width) / image.naturalWidth,
  })))
  return { ...found, faceLandmarks }
}

/** The model can miss a face that is small in the photo, so look again at overlapping parts of it. */
function findFaces(model: FaceLandmarker, image: HTMLImageElement) {
  const { naturalWidth: width, naturalHeight: height } = image
  const whole = detectIn(model, image, [0, 0, width, height])
  if (whole.faceLandmarks.length) return whole
  const side = Math.min(width, height) * 0.6
  const steps = [0.5, 0, 1]
  for (const down of steps) {
    for (const across of steps) {
      const found = detectIn(model, image, [(width - side) * across, (height - side) * down, side, side])
      if (found.faceLandmarks.length) return found
    }
  }
  return whole
}

let webGL: boolean | undefined

/** The model reads photos through WebGL, which some browsers and work computers turn off. */
function hasWebGL() {
  webGL ??= Boolean(document.createElement('canvas').getContext('webgl2'))
  return webGL
}

/** Reads a zoomed and slightly turned copy of the face, and returns the points in whole-photo coordinates. */
function readAgain(model: FaceLandmarker, image: HTMLImageElement, landmarks: Point[], zoom: number, angle: number): Point[] | null {
  const { naturalWidth: width, naturalHeight: height } = image
  const outline = FACE_OUTLINE.map((index) => ({ x: landmarks[index].x * width, y: landmarks[index].y * height }))
  const xs = outline.map((point) => point.x)
  const ys = outline.map((point) => point.y)
  const center = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
  const side = 640
  const scale = side / ((Math.max(...ys) - Math.min(...ys)) * zoom)
  const canvas = document.createElement('canvas')
  canvas.width = side
  canvas.height = side
  const context = canvas.getContext('2d')!
  context.translate(side / 2, side / 2)
  context.rotate(angle)
  context.scale(scale, scale)
  context.drawImage(image, -center.x, -center.y)
  const face = model.detect(canvas).faceLandmarks[0]
  if (!face) return null
  const [cos, sin] = [Math.cos(-angle), Math.sin(-angle)]
  return face.map((point) => {
    const [x, y] = [(point.x * side - side / 2) / scale, (point.y * side - side / 2) / scale]
    return { x: (x * cos - y * sin + center.x) / width, y: (x * sin + y * cos + center.y) / height, z: (point.z * side) / scale / width }
  })
}

/** Finds where the hair starts above the brows, and the narrowest part of the neck. */
async function findExtras(image: HTMLImageElement, landmarks: Point[]): Promise<{ extras: FrontExtras; hair?: FrontHair }> {
  const { naturalWidth: width, naturalHeight: height } = image
  const at = (index: number) => ({ x: landmarks[index].x * width, y: landmarks[index].y * height })
  const [brow, chin, left, right] = [at(9), at(152), at(234), at(454)]
  const face = Math.hypot(chin.x - brow.x, chin.y - brow.y)
  const up = { x: (brow.x - chin.x) / face, y: (brow.y - chin.y) / face }
  const across = { x: -up.y, y: up.x }
  const area: [number, number, number, number] = [brow.x - face * 1.4, brow.y - face * 1.1, face * 2.8, face * 3]
  const scale = 640 / area[3]
  const { canvas } = drawTo(image, Math.round(area[2] * scale), 640, area)
  const [hair, person] = [await segment('hair', canvas), await segment('person', canvas)]
  const sample = (mask: typeof hair, x: number, y: number) => {
    const column = Math.round(((x - area[0]) / area[2]) * mask.width)
    const row = Math.round(((y - area[1]) / area[3]) * mask.height)
    return column < 0 || row < 0 || column >= mask.width || row >= mask.height ? 0 : mask.data[row * mask.width + column]
  }
  const extras: FrontExtras = {}

  // Go up from the brows until most of a small strip is hair. A bald head or a hat gives no hairline.
  const step = face / 200
  for (let distance = face * 0.12; distance < face * 0.85; distance += step) {
    const spot = { x: brow.x + up.x * distance, y: brow.y + up.y * distance }
    const hits = [0, 0.02, 0.04, 0.06].filter((more) => [-0.05, 0, 0.05].filter((aside) => sample(hair, spot.x + up.x * face * more + across.x * face * aside, spot.y + up.y * face * more + across.y * face * aside) > 0.5).length >= 2)
    if (hits.length < 4) continue
    if (spot.y > height * 0.005) extras.hairline = spot
    break
  }

  // Measure the person from the middle line outward, always between the chin and the shoulders. Higher up the
  // jaw is wider than the neck. The narrowest height counts, taken over a few rows so one stray lock does not decide.
  const mean = Math.hypot(right.x - left.x, right.y - left.y)
  type Row = { center: Point; distance: number; collar: boolean; reach: [number, number]; hidden: [boolean, boolean] }
  const rows: Row[] = []
  const jaw = Math.hypot(at(288).x - at(58).x, at(288).y - at(58).y)
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  /** Average color of a small patch, in the photo's own coordinates. */
  const colorAt = (x: number, y: number) => {
    const [column, row] = [Math.round((x - area[0]) * scale), Math.round((y - area[1]) * scale)]
    const sum = [0, 0, 0, 0]
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const [px, py] = [column + dx, row + dy]
      if (px < 0 || py < 0 || px >= pixels.width || py >= pixels.height) continue
      const index = (py * pixels.width + px) * 4
      for (let channel = 0; channel < 3; channel += 1) sum[channel] += pixels.data[index + channel]
      sum[3] += 1
    }
    return sum.slice(0, 3).map((value) => value / (sum[3] || 1))
  }
  const apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  /** The clearest color edge between the middle of the neck and `limit`. */
  const skinEnd = (center: Point, direction: number, limit: number) => {
    const color = (far: number) => colorAt(center.x + across.x * far * direction, center.y + across.y * far * direction)
    const edges: { far: number; change: number }[] = []
    for (let far = jaw * 0.3; far < limit; far += step) edges.push({ far, change: apart(color(far - jaw * 0.018), color(far + jaw * 0.018)) })
    const most = Math.max(0, ...edges.map(({ change }) => change))
    if (most < 30) return 0
    // From the middle outward the first clear edge is the skin. The edge of the collar behind it is often stronger.
    const first = edges.findIndex(({ change }) => change > Math.max(28, most * 0.4))
    let best = first
    while (best + 1 < edges.length && edges[best + 1].change >= edges[best].change) best += 1
    return edges[best].far
  }
  for (let distance = face * 0.01; distance < face * 0.34; distance += step * 2) {
    const center = { x: chin.x - up.x * distance, y: chin.y - up.y * distance }
    if (center.y >= height || sample(person, center.x, center.y) < 0.5) break
    const look = (direction: number): [number, boolean] => {
      for (let far = step; far < mean; far += step) {
        const spot = { x: center.x + across.x * far * direction, y: center.y + across.y * far * direction }
        // Long hair beside the neck is not neck, and may cover part of it.
        if (sample(hair, spot.x, spot.y) > 0.5) return [far, true]
        if (sample(person, spot.x, spot.y) < 0.5) return [far, false]
      }
      return [mean, false]
    }
    const outline = [look(-1), look(1)]
    // A collar belongs to the outline too. When that is wider than a neck can be, look for where the skin ends.
    const collar = outline[0][0] + outline[1][0] >= jaw * 1.12
    const [one, two] = !collar ? outline : outline.map(([far, hidden], side): [number, boolean] => {
      const end = skinEnd(center, side ? 1 : -1, Math.min(far, jaw * 0.75))
      return end ? [end, false] : [far, hidden]
    })
    rows.push({ center, distance, collar, reach: [one[0], two[0]], hidden: [one[1], two[1]] })
  }
  const smooth = rows.slice(2, -2).map((row, index) => {
    const near = rows.slice(index, index + 5)
    const middle = (side: 0 | 1) => near.map(({ reach }) => reach[side]).sort((a, b) => a - b)[2]
    return { ...row, reach: [middle(0), middle(1)] as [number, number] }
  }).map((row) => {
    // A side behind hair is taken from the other one.
    const [one, two] = row.reach
    if (row.hidden[0] && !row.hidden[1]) return { ...row, reach: [Math.max(one, two), two] as [number, number] }
    if (row.hidden[1] && !row.hidden[0]) return { ...row, reach: [one, Math.max(one, two)] as [number, number] }
    return row
  }).filter(({ reach: [one, two], hidden }) => (!(hidden[0] && hidden[1]) || one + two > jaw * 0.72) && one > mean * 0.18 && two > mean * 0.18 && one + two < jaw * 1.3)
  // Further down a collar closes in on the neck, so with one only the rows right below the chin count.
  const bare = smooth.filter(({ collar }) => !collar)
  const covered = smooth.filter(({ distance }) => distance < face * 0.13).sort((a, b) => a.reach[0] + a.reach[1] - b.reach[0] - b.reach[1])
  const chosen = bare.length > 2 ? bare.reduce((best, row) => (row.reach[0] + row.reach[1] < best.reach[0] + best.reach[1] ? row : best)) : covered[covered.length >> 1]
  if (chosen) {
    const { center, reach } = chosen
    const edges = [reach[0] * -1, reach[1]].map((far) => ({ x: center.x + across.x * far, y: center.y + across.y * far })).sort((a, b) => a.x - b.x)
    extras.neckL = edges[0]
    extras.neckR = edges[1]
  }
  return { extras, hair: readFrontHair((x, y) => sample(hair, x, y), brow, chin, mean, { person: (x, y) => sample(person, x, y), color: colorAt, seen: (x, y) => x >= 0 && x < width && y >= 0 && y < height }) }
}

/**
 * The outermost point of each ear. The face model ends in front of the ears, so this follows the outline of the person
 * outward from the edge of the face, between the brows and the nose base. An ear under hair is left out, not guessed.
 */
async function findEars(image: HTMLImageElement, landmarks: Point[]): Promise<FrontExtras> {
  const { naturalWidth: width, naturalHeight: height } = image
  const at = (index: number) => ({ x: landmarks[index].x * width, y: landmarks[index].y * height })
  const [brow, chin, left, right] = [at(9), at(152), at(234), at(454)]
  const face = Math.hypot(chin.x - brow.x, chin.y - brow.y)
  const wide = Math.hypot(right.x - left.x, right.y - left.y)
  const across = { x: (right.x - left.x) / wide, y: (right.y - left.y) / wide }
  const down = { x: (chin.x - brow.x) / face, y: (chin.y - brow.y) / face }
  // Closer than for the neck, so an ear is more than a few pixels of the mask.
  const size = Math.max(wide * 1.7, face * 1.6)
  const middle = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }
  const area: [number, number, number, number] = [middle.x - size / 2, middle.y - size / 2, size, size]
  const { canvas } = drawTo(image, 640, 640, area)
  const [hair, person] = [await segment('hair', canvas), await segment('person', canvas)]
  const sample = (mask: typeof hair, x: number, y: number) => {
    const [column, row] = [Math.round(((x - area[0]) / size) * mask.width), Math.round(((y - area[1]) / size) * mask.height)]
    return column < 0 || row < 0 || column >= mask.width || row >= mask.height ? 0 : mask.data[row * mask.width + column]
  }
  const step = wide / 250
  const ear = (edge: Point, side: 1 | -1): Point | undefined => {
    const rows: { far: number; spot: Point; hidden: boolean }[] = []
    for (let lower = -0.16; lower <= 0.26; lower += 0.015) {
      const start = { x: edge.x + down.x * face * lower, y: edge.y + down.y * face * lower }
      let [far, covered] = [0, 0]
      for (; far < wide * 0.3; far += step) {
        const spot = { x: start.x + across.x * far * side, y: start.y + across.y * far * side }
        if (sample(person, spot.x, spot.y) < 0.5) break
        if (sample(hair, spot.x, spot.y) > 0.5) covered += step
      }
      rows.push({ far, spot: { x: start.x + across.x * far * side, y: start.y + across.y * far * side }, hidden: covered > wide * 0.012 || far >= wide * 0.3 })
    }
    // Three rows in a line have to agree, so one stray lock or a glasses arm does not decide.
    const clear = rows.slice(1, -1).flatMap((row, index) => (!row.hidden && !rows[index].hidden && !rows[index + 2].hidden ? [{ ...row, far: [rows[index].far, row.far, rows[index + 2].far].sort((a, b) => a - b)[1] }] : []))
    if (clear.length < rows.length * 0.4) return undefined
    const best = clear.reduce((most, row) => (row.far > most.far ? row : most))
    return best.far > wide * 0.02 && best.far < wide * 0.22 ? best.spot : undefined
  }
  const [earL, earR] = [ear(left, -1), ear(right, 1)]
  return { ...(earL && { earL }), ...(earR && { earR }) }
}

const pause = () => new Promise((resolve) => window.setTimeout(resolve, 0))

/** The outlines of all faces in a photo, also turned ones, the largest first. Only for framing a picture. */
export async function findOutlines(image: HTMLImageElement): Promise<Point[][]> {
  const size = (points: Point[]) => Math.max(...points.map((point) => point.y)) - Math.min(...points.map((point) => point.y))
  return hasWebGL() ? findFaces(await getLandmarker(), image).faceLandmarks.sort((a, b) => size(b) - size(a)) : []
}

export async function detectFace(image: HTMLImageElement): Promise<Detection> {
  if (!hasWebGL()) throw new Error('Graphics acceleration (WebGL) is off in this browser, and the face model needs it. Turn it on in the browser settings, or open this page on your phone.')
  let model: FaceLandmarker
  try {
    model = await getLandmarker()
  } catch {
    throw new Error('The face model did not load. Check your connection and choose the photo again.')
  }
  const found = findFaces(model, image)
  if (!found.faceLandmarks.length) throw new Error('No face found. Use a photo where the face is clear and turned toward the camera.')
  if (found.faceLandmarks.length > 1) throw new Error('More than one face found. Crop the photo to one person.')
  const first = found.faceLandmarks[0].map(({ x, y, z }) => ({ x, y, z }))
  if (Math.abs(headPose(first, found.facialTransformationMatrixes[0].data, image.naturalWidth / image.naturalHeight).yaw) > 32) {
    throw new Error('The face is turned too far. Use a photo that looks straight at the camera.')
  }

  // One reading can be off by a pixel or two. Several slightly different ones, averaged, are steadier.
  const readings: Point[][] = []
  for (const [zoom, angle] of [[1.5, 0], [1.7, 0.07], [1.7, -0.07], [2, 0.03], [2, -0.03]]) {
    await pause()
    const again = readAgain(model, image, first, zoom, angle)
    if (again) readings.push(again)
  }
  const landmarks = readings.length < 3 ? first : first.map((_, index) => ({
    x: readings.reduce((sum, reading) => sum + reading[index].x, 0) / readings.length,
    y: readings.reduce((sum, reading) => sum + reading[index].y, 0) / readings.length,
    z: readings.reduce((sum, reading) => sum + reading[index].z!, 0) / readings.length,
  }))
  await pause()
  // The outline models are a bonus. If they fail, the hairline and neck stay a first guess.
  const { extras, hair } = await findExtras(image, landmarks).catch(() => ({ extras: {}, hair: undefined }))
  await pause()
  const ears = await findEars(image, landmarks).catch(() => ({}))
  return {
    landmarks,
    readings,
    extras: { ...extras, ...ears },
    hair,
    blendshapes: Object.fromEntries(found.faceBlendshapes[0].categories.map((item) => [item.categoryName, item.score])),
    matrix: [...found.facialTransformationMatrixes[0].data],
  }
}

const SKIN_WIDTH = 420
const SKIN_MINIMUM = 220

function skinPatch(image: HTMLImageElement, landmarks: Point[]) {
  const at = (point: Point) => ({ x: point.x * image.naturalWidth, y: point.y * image.naturalHeight })
  const areas = skinAreas(landmarks).map((area) => ({ ...area, points: area.points.map(at) }))
  const outline = FACE_OUTLINE.map((index) => at(landmarks[index]))
  const left = Math.min(...outline.map((point) => point.x))
  const top = Math.min(...outline.map((point) => point.y))
  const faceWidth = Math.max(...outline.map((point) => point.x)) - left
  const faceHeight = Math.max(...outline.map((point) => point.y)) - top
  if (faceWidth < SKIN_MINIMUM) return null
  const width = Math.round(Math.min(SKIN_WIDTH, faceWidth))
  const height = Math.round((faceHeight / faceWidth) * width)
  const { context } = drawTo(image, width, height, [left, top, faceWidth, faceHeight])
  const rgb = context.getImageData(0, 0, width, height).data
  const mask = new Uint8Array(width * height)
  for (const { kind, points } of areas) {
    context.clearRect(0, 0, width, height)
    context.beginPath()
    points.forEach((point) => context.lineTo(((point.x - left) / faceWidth) * width, ((point.y - top) / faceHeight) * height))
    context.fill()
    const drawn = context.getImageData(0, 0, width, height).data
    for (let index = 0; index < mask.length; index += 1) if (drawn[index * 4 + 3] > 127 && !mask[index]) mask[index] = kind
  }
  return { rgb, mask, width, height }
}

/** Reads the skin of a saved photo again, for reports from before the way it is read was changed. */
export async function readSkinAgain(url: string, landmarks: Point[]) {
  const patch = skinPatch(await openImage(url), landmarks)
  return patch ? readSkin(patch) : undefined
}

export async function openImage(url: string) {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch {
    throw new Error('This file could not be opened. Save it as a JPEG or PNG and try again.')
  }
  return image
}

export async function analyzeFront(url: string, savedPoints?: () => Promise<Detection>): Promise<FrontResult> {
  const image = await openImage(url)
  const { naturalWidth: width, naturalHeight: height } = image

  // The saved points let the sample run in browsers where the model can't.
  const { landmarks, blendshapes, matrix, readings = [], extras = {}, hair } = !hasWebGL() && savedPoints ? await savedPoints() : await detectFace(image)
  const quality = analyze({
    landmarks,
    blendshapes,
    matrix,
    photoWidth: width,
    photoHeight: height,
    crop: cropFace(image, FACE_OUTLINE.map((index) => landmarks[index])),
  })
  const sharp = quality.checks.find((check) => check.id === 'sharpness')!.score >= 50
  const patch = sharp ? skinPatch(image, landmarks) : null
  return {
    quality,
    landmarks,
    readings,
    extras,
    hair,
    width,
    height,
    eyesClosed: Math.min(blendshapes.eyeBlinkLeft ?? 0, blendshapes.eyeBlinkRight ?? 0) > 0.5,
    smiling: Math.max(blendshapes.mouthSmileLeft ?? 0, blendshapes.mouthSmileRight ?? 0) > 0.45,
    asymmetry: asymmetry(landmarks, width, height),
    skin: patch ? readSkin(patch) : undefined,
  }
}

export type SideResult = { width: number; height: number; points: Points; facing?: Facing; hair?: SideHair; /** The head is not fully sideways. */ turned?: boolean; /** Points that hair or glasses hide, so they are only a guess. */ unseen?: string[] }

/** Places the side points on the outline of the head. Returns no points when the outline can't be read. */
export async function analyzeSide(url: string, known?: Facing): Promise<SideResult> {
  const image = await openImage(url)
  const { naturalWidth: width, naturalHeight: height } = image
  const nothing = { width, height, points: {} }
  if (!hasWebGL()) return nothing

  try {
    const model = await getLandmarker()
    const scale = Math.min(1, 900 / Math.max(width, height))
    const { canvas } = drawTo(image, Math.round(width * scale), Math.round(height * scale), [0, 0, width, height])
    const found = model.detect(canvas)
    const matrix = found.facialTransformationMatrixes[0]?.data
    // A full side view hides one eye, and then this model finds no face at all.
    const yaw = matrix && headPose(found.faceLandmarks[0], matrix, width / height).yaw
    if (yaw !== undefined && Math.abs(yaw) < 40) throw new RangeError()
    const turned = yaw !== undefined && Math.abs(yaw) < 62

    await pause()
    const whole = await segment('person', canvas)
    const middle = Math.min(canvas.width, canvas.height)
    const box = headBox(whole) ?? [(canvas.width - middle) / 2, 0, middle, middle]
    // Look again at only the head, so its outline gets all of the model's detail.
    const area = box.map((value) => value / scale) as [number, number, number, number]
    const zoom = 900 / area[3]
    const head = drawTo(image, Math.round(area[2] * zoom), 900, area)
    const mask = await segment('person', head.canvas)
    await pause()
    const hairMask = await segment('hair', head.canvas)
    await pause()
    // Without the network the outline alone still gives most points.
    const seen = await findSidePoints(head.canvas, mask, known).catch(() => null)
    const sure = seen && (known || seen.sure > 0.25) ? seen : null
    const side = known ?? sure?.facing ?? (yaw === undefined ? faceSide(mask, hairMask.data) : yaw > 0 ? 'right' : 'left')
    const profile = readProfile({ ...mask, image: head.context.getImageData(0, 0, mask.width, mask.height).data }, side, sure?.points)
    if (!profile && turned) throw new RangeError()
    if (!profile) return nothing
    // An ear under hair can't be read. It gets an average place and is not scored until the person puts it right.
    const unseen = SIDE_INNER.filter((id) => !sure || sure.sureOf[id] < SEEN)
    const average = innerPoints(profile.points)
    for (const id of unseen) profile.points[id] = average[id]
    const at = (found: typeof mask) => (x: number, y: number) => (x < 0 || y < 0 || x >= found.width || y >= found.height ? 0 : found.data[Math.floor(y) * found.width + Math.floor(x)])
    const hair = readSideHair(at(hairMask), at(mask), profile.points)
    const points = Object.fromEntries(Object.entries(profile.points).map(([id, point]) => [id, { x: area[0] + point.x / zoom, y: area[1] + point.y / zoom }]))
    return { width, height, points, facing: profile.facing, hair, turned, unseen }
  } catch (error) {
    if (error instanceof RangeError) throw new Error('The head is turned toward the camera. Use a photo taken exactly from the side, with only one eye showing.')
    return nothing
  }
}
