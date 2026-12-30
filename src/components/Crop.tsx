import { useEffect, useRef, type RefObject } from 'react'
import { findOutlines, openImage } from '../analysis/detect'
import { openPhoto, type Photo } from '../photo/photo'

export type Place = { x: number; y: number; /** 1 shows as much of the photo as fits. */ zoom: number }
export type Chosen = Photo & { image: HTMLImageElement }
type Size = readonly [wide: number, tall: number]

/** How many photo pixels fit into the crop from left to right. */
const widthOf = ({ width, height }: Photo, zoom: number, [wide, tall]: Size) => Math.min(width, height * (wide / tall)) / zoom
/** Keeps the crop inside the photo. */
export function inside(photo: Photo, { x, y, zoom }: Place, size: Size): Place {
  const wide = widthOf(photo, zoom, size)
  const tall = wide * (size[1] / size[0])
  return { zoom, x: Math.max(wide / 2, Math.min(photo.width - wide / 2, x)), y: Math.max(tall / 2, Math.min(photo.height - tall / 2, y)) }
}
/** Opens a file and starts around the face. A photo without a readable face starts in the middle. */
export async function openForCrop(file: Blob, size: Size): Promise<{ photo: Chosen; place: Place }> {
  const opened = await openPhoto(file)
  const photo = { ...opened, image: await openImage(opened.url) }
  const middle = { x: photo.width / 2, y: photo.height * 0.45, zoom: 1 }
  try {
    const [landmarks] = await findOutlines(photo.image)
    if (!landmarks) return { photo, place: inside(photo, middle, size) }
    const [xs, ys] = [landmarks.map((point) => point.x * photo.width), landmarks.map((point) => point.y * photo.height)]
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    return { photo, place: inside(photo, { x: (left + right) / 2, y: (top + bottom) / 2, zoom: Math.max(1, Math.min(4, widthOf(photo, 1, size) / ((right - left) * 2.3))) }, size) }
  } catch { return { photo, place: inside(photo, middle, size) } }
}

/** The part of a photo that will be saved. It can be moved by dragging and with the arrow keys. */
export function Crop({ canvas, photo, place, size, label, onPlace }: { canvas: RefObject<HTMLCanvasElement | null>; photo: Chosen; place: Place; size: Size; label: string; onPlace: (change: (now: Place) => Place) => void }) {
  const from = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const wide = widthOf(photo, place.zoom, size)
    const tall = wide * (size[1] / size[0])
    canvas.current?.getContext('2d')!.drawImage(photo.image, place.x - wide / 2, place.y - tall / 2, wide, tall, 0, 0, size[0], size[1])
  }, [canvas, photo, place, size])
  const move = (x: number, y: number) => onPlace((now) => inside(photo, { ...now, x: now.x + x, y: now.y + y }, size))
  return (
    <canvas
      ref={canvas} width={size[0]} height={size[1]} tabIndex={0} role="img" aria-label={`${label}. Drag it, or use the arrow keys, to move the photo.`}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); from.current = { x: event.clientX, y: event.clientY } }}
      onPointerMove={(event) => {
        if (!from.current) return
        const scale = widthOf(photo, place.zoom, size) / event.currentTarget.clientWidth
        move((from.current.x - event.clientX) * scale, (from.current.y - event.clientY) * scale)
        from.current = { x: event.clientX, y: event.clientY }
      }}
      onPointerUp={() => { from.current = null }} onPointerCancel={() => { from.current = null }}
      onKeyDown={(event) => {
        const step = widthOf(photo, place.zoom, size) * 0.03
        const way = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[event.key]
        if (way) { event.preventDefault(); move(...way) }
      }}
    />
  )
}

export function Zoom({ photo, place, size, onPlace }: { photo: Chosen; place: Place; size: Size; onPlace: (change: (now: Place) => Place) => void }) {
  return <div className="sliders"><label>Zoom <input type="range" min="1" max="4" step="0.05" value={place.zoom} onChange={(event) => { const zoom = Number(event.target.value); onPlace((now) => inside(photo, { ...now, zoom }, size)) }} /><b>{place.zoom.toFixed(1)}</b></label></div>
}
