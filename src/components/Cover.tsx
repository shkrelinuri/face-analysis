import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Commons, type Credit } from './Commons'
import { Crop, Zoom, openForCrop, type Chosen, type Place } from './Crop'

const COVER = [800, 1000] as const

type Props = {
  /** Who to search for. */
  name: string
  title: string
  children: ReactNode
  action: string
  /** Shown next to the finished cover, above the button. */
  extra?: ReactNode
  blocked?: boolean
  onSave: (picture: Blob, credit: Credit) => Promise<void>
  onCancel?: () => void
}

/** Lets the owner find a free photo and crop it to a cover. */
export function Cover({ name, title, children, action, extra, blocked, onSave, onCancel }: Props) {
  const [photo, setPhoto] = useState<Chosen & { credit: Credit }>()
  const [place, setPlace] = useState<Place>({ x: 0, y: 0, zoom: 1 })
  const [state, setState] = useState('')
  const [problem, setProblem] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  const pick = async (_use: 'cover', file: File, credit: Credit) => {
    try {
      const chosen = await openForCrop(file, COVER)
      setPlace(chosen.place)
      setPhoto({ ...chosen.photo, credit })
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
      await onSave(blob, { ...photo!.credit, text: `${photo!.credit.text.slice(0, 191)}, cropped` })
    } catch (error) { setProblem((error as Error).message); setState('') }
  }

  if (!photo) return (
    <div className="change-cover">
      <Commons busy={false} start={name} uses={[{ id: 'cover', label: 'Use as cover', done: 'Ready' }]} onPick={pick}>
        {children}
      </Commons>
      {onCancel && <button type="button" className="text" onClick={onCancel}>Cancel</button>}
    </div>
  )
  return (
    <div className="change-cover cover-crop">
      <Crop canvas={canvas} photo={photo} place={place} size={COVER} label="The new cover" onPlace={setPlace} />
      <div>
        <h2>{title}</h2>
        <p>Drag the photo to move it.</p>
        <Zoom photo={photo} place={place} size={COVER} onPlace={setPlace} />
        <p className="small">Photo: {photo.credit.text}</p>
        {extra}
        <div className="row"><button type="button" className="primary" disabled={state !== '' || blocked} onClick={save}>{state || action}</button><button type="button" className="secondary" disabled={state !== ''} onClick={() => setPhoto(undefined)}>Pick another photo</button>{onCancel && <button type="button" className="text" disabled={state !== ''} onClick={onCancel}>Cancel</button>}</div>
        {problem && <p className="notice" role="alert">{problem}</p>}
      </div>
    </div>
  )
}
