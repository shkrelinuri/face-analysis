import { useEffect, useRef, useState } from 'react'
import { changeCover, type Celebrity } from '../account/account'
import { findOutlines, openImage } from '../analysis/detect'
import { openPhoto, type Photo } from '../photo/photo'
import { Commons, type Credit } from './Commons'

const [WIDE, TALL] = [800, 1000]
type Place = { x: number; y: number; /** 1 shows as much of the photo as fits. */ zoom: number }
type Chosen = Photo & { image: HTMLImageElement; credit: Credit }

/** How many photo pixels fit into the cover from left to right. */
const widthOf = ({ width, height }: Photo, zoom: number) => Math.min(width, height * (WIDE / TALL)) / zoom
/** Keeps the cover inside the photo. */
function inside(photo: Photo, { x, y, zoom }: Place): Place {
  const wide = widthOf(photo, zoom)
  const tall = wide * (TALL / WIDE)
  return { zoom, x: Math.max(wide / 2, Math.min(photo.width - wide / 2, x)), y: Math.max(tall / 2, Math.min(photo.height - tall / 2, y)) }
}
/** Starts around the face. A photo without a readable face starts in the middle. */
async function around(photo: Chosen): Promise<Place> {
  const middle = { x: photo.width / 2, y: photo.height * 0.45, zoom: 1 }
  try {
    const [landmarks] = await findOutlines(photo.image)
    if (!landmarks) return inside(photo, middle)
    const [xs, ys] = [landmarks.map((point) => point.x * photo.width), landmarks.map((point) => point.y * photo.height)]
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    return inside(photo, { x: (left + right) / 2, y: (top + bottom) / 2, zoom: Math.max(1, Math.min(4, widthOf(photo, 1) / ((right - left) * 2.3))) })
  } catch { return inside(photo, middle) }
}

/** Lets the owner put a free photo on a celebrity's page. The measurements and the scores stay the same. */
export function Cover({ star, onDone, onCancel }: { star: Celebrity; onDone: () => void; onCancel: () => void }) {
  const [photo, setPhoto] = useState<Chosen>()
  const [place, setPlace] = useState<Place>({ x: 0, y: 0, zoom: 1 })
  const free = Boolean(star.photo.front) && [star.front_credit, star.side_credit].every((credit) => credit.includes('Wikimedia Commons'))
  const [remove, setRemove] = useState(!free)
  const [state, setState] = useState('')
  const [problem, setProblem] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const from = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (!photo || !canvas.current) return
    const wide = widthOf(photo, place.zoom)
    const tall = wide * (TALL / WIDE)
    canvas.current.getContext('2d')!.drawImage(photo.image, place.x - wide / 2, place.y - tall / 2, wide, tall, 0, 0, WIDE, TALL)
  }, [photo, place])
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  const pick = async (_use: 'cover', file: File, credit: Credit) => {
    try {
      const opened = await openPhoto(file)
      const chosen = { ...opened, image: await openImage(opened.url), credit }
      setPlace(await around(chosen))
      setPhoto(chosen)
      setProblem('')
      return ''
    } catch { return 'This photo could not be opened. Try another one.' }
  }
  const save = async () => {
    setState('Saving')
    setProblem('')
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.current!.toBlob(resolve, 'image/jpeg', 0.86))
      if (!blob) throw new Error('This photo could not be saved. Try another one.')
      // The licenses ask to say that the photo was changed.
      await changeCover(star.id, blob, { ...photo!.credit, text: `${photo!.credit.text.slice(0, 191)}, cropped` }, Boolean(star.photo.front) && !remove)
      onDone()
    } catch (error) { setProblem((error as Error).message); setState('') }
  }
  const move = (x: number, y: number) => setPlace((now) => inside(photo!, { ...now, x: now.x + x, y: now.y + y }))

  if (!photo) return (
    <div className="change-cover">
      <Commons busy={false} start={star.name} uses={[{ id: 'cover', label: 'Use as cover', done: 'Ready' }]} onPick={pick}>
        <h2>Change the cover photo</h2>
        <p>Only you see this. It searches Wikimedia Commons for photos you may publish, and fills in the credit. The report and the scores stay the same.</p>
      </Commons>
      <button type="button" className="text" onClick={onCancel}>Cancel</button>
    </div>
  )
  return (
    <div className="change-cover cover-crop">
      <canvas
        ref={canvas} width={WIDE} height={TALL} tabIndex={0} role="img" aria-label="The new cover. Drag it, or use the arrow keys, to move the photo."
        onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); from.current = { x: event.clientX, y: event.clientY } }}
        onPointerMove={(event) => {
          if (!from.current) return
          const scale = widthOf(photo, place.zoom) / event.currentTarget.clientWidth
          move((from.current.x - event.clientX) * scale, (from.current.y - event.clientY) * scale)
          from.current = { x: event.clientX, y: event.clientY }
        }}
        onPointerUp={() => { from.current = null }} onPointerCancel={() => { from.current = null }}
        onKeyDown={(event) => {
          const step = widthOf(photo, place.zoom) * 0.03
          const way = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[event.key]
          if (way) { event.preventDefault(); move(...way) }
        }}
      />
      <div>
        <h2>New cover for {star.name}</h2>
        <p>Drag the photo to move it.</p>
        <div className="sliders"><label>Zoom <input type="range" min="1" max="4" step="0.05" value={place.zoom} onChange={(event) => setPlace(inside(photo, { ...place, zoom: Number(event.target.value) }))} /><b>{place.zoom.toFixed(1)}</b></label></div>
        <p className="small">Photo: {photo.credit.text}</p>
        {star.photo.front && <label className="keep"><input type="checkbox" checked={remove} onChange={(event) => setRemove(event.target.checked)} /><span>Also delete the front and side photos I measured from the site. Do this when they are not free to publish. The scores stay, but the photos can&apos;t be brought back.</span></label>}
        <div className="row"><button type="button" className="primary" disabled={state !== ''} onClick={save}>{state || 'Save the cover'}</button><button type="button" className="secondary" disabled={state !== ''} onClick={() => setPhoto(undefined)}>Pick another photo</button><button type="button" className="text" disabled={state !== ''} onClick={onCancel}>Cancel</button></div>
        {problem && <p className="notice" role="alert">{problem}</p>}
      </div>
    </div>
  )
}
