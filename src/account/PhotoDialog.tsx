import { useEffect, useRef, useState } from 'react'
import { Crop, Zoom, openForCrop, type Chosen, type Place } from '../components/Crop'
import { ReportPhoto } from './ReportPhoto'
import type { Account, Scan, Settings } from './account'
import { nameOf } from './words'

const ROUND = [512, 512] as const

/** Changes the profile picture: any photo from the device, or the front photo of a saved report. */
export function PhotoDialog({ account, settings, scans, current, onClose }: { account: Account; settings: Settings; scans: Scan[]; current?: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [photo, setPhoto] = useState<Chosen>()
  const [place, setPlace] = useState<Place>({ x: 0, y: 0, zoom: 1 })
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  const attempt = async (doing: string, work: () => Promise<void>) => {
    setBusy(doing)
    setProblem('')
    try { await work() } catch (error) { setProblem((error as Error).message) }
    setBusy('')
  }
  const open = (file?: File) => {
    if (!file) return
    void attempt('Opening the photo', async () => {
      const opened = await openForCrop(file, ROUND).catch(() => { throw new Error('This photo could not be opened. Try a JPG or PNG.') })
      setPlace(opened.place)
      setPhoto(opened.photo)
    })
  }
  const done = () => dialog.current?.close()
  const save = () => attempt('Saving', async () => {
    const blob = await new Promise<Blob | null>((resolve) => canvas.current!.toBlob(resolve, 'image/jpeg', 0.88))
    if (!blob) throw new Error('This photo could not be saved. Try another one.')
    await account.changePhoto(blob)
    done()
  })
  const use = (scan: string) => attempt('Saving', async () => { await account.changePhoto(null, scan); done() })
  const pictures = scans.filter((scan) => scan.photos).slice(0, 10)

  return (
    <dialog ref={dialog} className="sheet photo-sheet" onClose={onClose} onCancel={(event) => { if (busy) event.preventDefault() }} aria-labelledby="photo-title">
      <h2 id="photo-title">Profile picture</h2>
      <input ref={input} type="file" accept="image/*" hidden onChange={(event) => { open(event.target.files?.[0]); event.target.value = '' }} />
      {photo ? (
        <>
          <p>Drag the photo to move it.</p>
          <Crop canvas={canvas} photo={photo} place={place} size={ROUND} label="The new profile picture" onPlace={setPlace} />
          <Zoom photo={photo} place={place} size={ROUND} onPlace={setPlace} />
          <button type="button" className="primary" disabled={busy !== ''} onClick={() => void save()}>{busy || 'Save picture'}</button>
          <div className="row"><button type="button" className="text" disabled={busy !== ''} onClick={() => input.current?.click()}>Pick another photo</button><button type="button" className="text" disabled={busy !== ''} onClick={done}>Cancel</button></div>
        </>
      ) : (
        <>
          <p>Only you see it. It is stored in your private folder.</p>
          <button type="button" className="primary" disabled={busy !== ''} onClick={() => input.current?.click()}>{busy || 'Choose a photo'}</button>
          {pictures.length > 0 && (
            <>
              <h3>Or use one from a report</h3>
              <div className="pictures" role="group" aria-label="Photos from your reports">{pictures.map((scan) => <button key={scan.id} type="button" aria-pressed={!settings.photo && current === scan.id} aria-label={nameOf(scan)} disabled={busy !== ''} onClick={() => void use(scan.id)}><ReportPhoto scan={scan.id} fallback="" /></button>)}</div>
            </>
          )}
          <div className="row">
            {settings.photo && <button type="button" className="text danger" disabled={busy !== ''} onClick={() => void attempt('Removing', async () => { await account.changePhoto(null); done() })}>Remove my photo</button>}
            <button type="button" className="text" disabled={busy !== ''} onClick={done}>Cancel</button>
          </div>
        </>
      )}
      {problem && <p className="notice" role="alert">{problem}</p>}
    </dialog>
  )
}
