import { useEffect, useRef, useState } from 'react'
import type { View } from '../face/measure'

/** Takes a photo with the device camera. The picture goes straight to the page and nowhere else. */
export function Camera({ view, onPhoto, onClose }: { view: View; onPhoto: (file: File) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [problem, setProblem] = useState('')
  const [ready, setReady] = useState(false)
  const [wait, setWait] = useState(3)
  const [left, setLeft] = useState(0)

  useEffect(() => { dialog.current?.showModal() }, [])

  useEffect(() => {
    let stream: MediaStream | undefined
    let closed = false
    setReady(false)
    if (!navigator.mediaDevices) { setProblem('This browser has no camera access. Add a photo from your files instead.'); return undefined }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1920 } } }).then((found) => {
      stream = found
      if (closed) return found.getTracks().forEach((track) => track.stop())
      setProblem('')
      video.current!.srcObject = found
      return video.current!.play()
    }).catch(() => { if (!closed) setProblem('The camera could not be opened. Allow it in your browser, or add a photo from your files.') })
    return () => { closed = true; stream?.getTracks().forEach((track) => track.stop()) }
  }, [facing])

  useEffect(() => {
    if (!left) return undefined
    const timer = window.setTimeout(() => {
      if (left > 1) { setLeft(left - 1); return }
      const source = video.current!
      const canvas = document.createElement('canvas')
      canvas.width = source.videoWidth
      canvas.height = source.videoHeight
      canvas.getContext('2d')!.drawImage(source, 0, 0)
      canvas.toBlob((blob) => { if (blob) onPhoto(new File([blob], `${view}.jpg`, { type: 'image/jpeg' })) }, 'image/jpeg', 0.95)
      setLeft(0)
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [left, onPhoto, view])

  return (
    <dialog ref={dialog} className="camera" onClose={onClose} aria-label={`Take the ${view} photo`}>
      <div className="viewfinder">
        <video ref={video} playsInline muted className={facing === 'user' ? 'mirrored' : undefined} onLoadedData={() => setReady(true)} />
        {left > 0 && <strong className="countdown" role="status">{left}</strong>}
        {problem && <p className="problem" role="alert">{problem}</p>}
      </div>
      <p>{view === 'front' ? 'Hold the camera at eye height, about 2 meters away.' : 'Turn exactly sideways. It is easier if someone else holds the camera.'}</p>
      <div className="row">
        <button type="button" className="primary" disabled={!ready || left > 0} onClick={() => setLeft(wait)}>Take photo</button>
        <label className="pick">Timer <select value={wait} onChange={(event) => setWait(Number(event.target.value))}><option value={3}>3 seconds</option><option value={5}>5 seconds</option><option value={10}>10 seconds</option></select></label>
        <button type="button" className="text" onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')}>Switch camera</button>
        <button type="button" className="text" onClick={() => dialog.current?.close()}>Close</button>
      </div>
    </dialog>
  )
}
