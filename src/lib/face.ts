import type { FaceMesh as FaceMeshType, NormalizedLandmarkList, Results } from '@mediapipe/face_mesh'
import type { Check, PhotoKind } from '../types'
import { checkPhoto } from './checks'
import { headAngles, measureFace, type Measurements, type Point } from './measure'

declare global {
  interface Window { FaceMesh?: new (config: { locateFile: (file: string) => string }) => FaceMeshType }
}

const MODEL_PATH = `${import.meta.env.BASE_URL}face-model/`
let model: Promise<FaceMeshType> | null = null
let queue: Promise<unknown> = Promise.resolve()

/** Loads the model the first time a photo is added. Everything runs on the user's device. */
function loadModel() {
  model ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = `${MODEL_PATH}face_mesh.js`
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Face model could not be loaded'))
    document.head.append(script)
  }).then(async () => {
    const mesh = new window.FaceMesh!({ locateFile: (file) => MODEL_PATH + file })
    mesh.setOptions({ maxNumFaces: 2, refineLandmarks: false, minDetectionConfidence: 0.5 })
    await mesh.initialize()
    return mesh
  }).catch((error) => {
    model = null
    throw error
  })
  return model
}

function findFaces(canvas: HTMLCanvasElement): Promise<NormalizedLandmarkList[]> {
  // The model handles one photo at a time
  const run = queue.then(async () => {
    const mesh = await loadModel()
    let found: NormalizedLandmarkList[] = []
    mesh.onResults((results: Results) => { found = results.multiFaceLandmarks ?? [] })
    mesh.reset()
    await mesh.send({ image: canvas })
    return found
  })
  queue = run.catch(() => undefined)
  return run
}

function lightAndSharpness(canvas: HTMLCanvasElement, box: { x: number; y: number; width: number; height: number }) {
  const size = 160
  const sample = document.createElement('canvas')
  sample.width = sample.height = size
  const context = sample.getContext('2d', { willReadFrequently: true })!
  context.drawImage(canvas, box.x, box.y, box.width, box.height, 0, 0, size, size)
  const { data } = context.getImageData(0, 0, size, size)
  const gray = new Float32Array(size * size)
  let left = 0, right = 0
  for (let i = 0; i < gray.length; i++) {
    gray[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114
    if (i % size < size / 2) left += gray[i]
    else right += gray[i]
  }
  // Variance of the Laplacian: low when edges are soft
  let sum = 0, squares = 0, count = 0
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x
      const value = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - size] - gray[i + size]
      sum += value
      squares += value * value
      count++
    }
  }
  const half = gray.length / 2
  return {
    brightness: (left + right) / gray.length,
    sideLight: Math.abs(left - right) / half,
    sharpness: squares / count - (sum / count) ** 2,
  }
}

export async function inspectPhoto(kind: PhotoKind, canvas: HTMLCanvasElement): Promise<{ checks: Check[]; measurements?: Measurements }> {
  const faces = await findFaces(canvas)
  const resolution = Math.min(canvas.width, canvas.height)
  if (!faces.length) {
    return { checks: checkPhoto(kind, { faces: 0, turn: 0, tilt: 0, size: 0, brightness: 0, sideLight: 0, sharpness: 0, resolution }) }
  }

  const points: Point[] = faces[0].map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height, z: p.z * canvas.width }))
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y)
  const x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys))
  const box = { x, y, width: Math.min(canvas.width, Math.max(...xs)) - x, height: Math.min(canvas.height, Math.max(...ys)) - y }
  const angles = headAngles(points)
  const checks = checkPhoto(kind, { faces: faces.length, ...angles, size: box.width / canvas.width, resolution, ...lightAndSharpness(canvas, box) })
  // Measurements are only meaningful when the face looks at the camera
  const measurable = kind === 'front' && faces.length === 1 && Math.abs(angles.turn) <= 12
  return { checks, measurements: measurable ? measureFace(points) : undefined }
}
