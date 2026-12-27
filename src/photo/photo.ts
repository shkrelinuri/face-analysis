import { openImage } from '../analysis/detect'
import type { Point } from '../face/measure'

export type Box = [left: number, top: number, width: number, height: number]
export type Photo = { url: string; width: number; height: number; /** The picture itself, for keeping it over a refresh. */ blob?: Blob }

const MAX_SIDE = 2600

/** Redraws the photo upright and without its hidden data, such as the place it was taken. */
export async function openPhoto(file: Blob): Promise<Photo> {
  const original = URL.createObjectURL(file)
  try {
    const image = await openImage(original)
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale)
    canvas.height = Math.round(image.naturalHeight * scale)
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95))
    if (!blob) throw new Error('This photo could not be opened. Try a smaller one.')
    return { url: URL.createObjectURL(blob), blob, width: canvas.width, height: canvas.height }
  } finally {
    URL.revokeObjectURL(original)
  }
}

/** A smaller copy for saving. `scale` moves the points along with it. */
export async function shrink({ url, width, height }: Photo, side = 1400, most = 700_000): Promise<{ blob: Blob; width: number; height: number; scale: number }> {
  const image = await openImage(url)
  const scale = Math.min(1, side / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  for (const quality of [0.86, 0.75, 0.6, 0.45]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (blob && blob.size < most) return { blob, width: canvas.width, height: canvas.height, scale }
  }
  throw new Error('The photo is too large to save. Try a smaller one.')
}

const RATIO = 4 / 5

/** The part of the photo to show, so a small face in a big photo still fills the canvas. */
export function cropTo(points: Point[], { width, height }: Omit<Photo, 'url'>, room: number): Box {
  if (!points.length) return [0, 0, width, height]
  const [xs, ys] = [points.map((point) => point.x), points.map((point) => point.y)]
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const tall = Math.min(height, Math.max((bottom - top) * room, ((right - left) * room) / RATIO))
  const wide = Math.min(width, tall * RATIO)
  const place = (middle: number, size: number, limit: number) => Math.max(0, Math.min(limit - size, middle - size / 2))
  return [place((left + right) / 2, wide, width), place((top + bottom) / 2, tall, height), wide, tall]
}

export function saveFile(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
