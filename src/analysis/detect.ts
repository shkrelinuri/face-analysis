import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision'
import { areaPoints, blemishShare } from '../face/skin'
import { asymmetry } from '../face/measure'
import { FACE_OUTLINE, analyze, headPose, type Analysis, type Point } from './metrics'

/** What the face model returns for one face. */
export type Detection = { landmarks: Point[]; blendshapes: Record<string, number>; matrix: number[] }
export type FrontResult = {
  quality: Analysis
  landmarks: Point[]
  width: number
  height: number
  smiling: boolean
  asymmetry: number
  /** Share of the skin with marks, or undefined when the photo is too small or blurry to tell. */
  blemishes?: number
}

const MAX_SIDE = 1600
const CROP_WIDTH = 256
const base = import.meta.env.BASE_URL

let landmarker: Promise<FaceLandmarker> | null = null

/** Downloads the model the first time (about 7 MB) and keeps it. */
function getLandmarker() {
  landmarker ??= (async () => {
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
    const files = await FilesetResolver.forVisionTasks(`${base}vision`)
    return FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${base}models/face_landmarker.task`, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numFaces: 4,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    })
  })()
  landmarker.catch(() => { landmarker = null })
  return landmarker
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
  return {
    landmarks: found.faceLandmarks[0].map(({ x, y }) => ({ x, y })),
    blendshapes: Object.fromEntries(found.faceBlendshapes[0].categories.map((item) => [item.categoryName, item.score])),
    matrix: [...found.facialTransformationMatrixes[0].data],
  }
}

const SKIN_WIDTH = 420
const SKIN_MINIMUM = 220

function skinPatch(image: HTMLImageElement, landmarks: Point[]) {
  const at = (point: Point) => ({ x: point.x * image.naturalWidth, y: point.y * image.naturalHeight })
  const areas = areaPoints(landmarks).map((area) => area.map(at))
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
  context.clearRect(0, 0, width, height)
  for (const area of areas) {
    context.beginPath()
    area.forEach((point) => context.lineTo(((point.x - left) / faceWidth) * width, ((point.y - top) / faceHeight) * height))
    context.fill()
  }
  const drawn = context.getImageData(0, 0, width, height).data
  return { rgb, mask: Uint8Array.from({ length: width * height }, (_, index) => (drawn[index * 4 + 3] > 127 ? 1 : 0)), width, height }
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
  const { landmarks, blendshapes, matrix } = !hasWebGL() && savedPoints ? await savedPoints() : await detectFace(image)
  if (Math.abs(headPose(landmarks, matrix, width / height).yaw) > 32) throw new Error('The face is turned too far. Use a photo that looks straight at the camera.')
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
    width,
    height,
    smiling: Math.max(blendshapes.mouthSmileLeft ?? 0, blendshapes.mouthSmileRight ?? 0) > 0.45,
    asymmetry: asymmetry(landmarks, width, height),
    blemishes: patch ? blemishShare(patch) : undefined,
  }
}
