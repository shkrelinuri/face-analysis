import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { analyzePhoto, type Detection, type PhotoResult } from './analysis/detect'
import { PhotoStage } from './components/PhotoStage'
import { Report } from './components/Report'

const MAX_PHOTOS = 6
const SAMPLES = [
  { name: 'Sample 1', url: './samples/even-light.jpg' },
  { name: 'Sample 2', url: './samples/side-light.jpg' },
  { name: 'Sample 3', url: './samples/out-of-focus.jpg' },
]
// The written report needs an account and a server, so it only appears when both are set up.
const WrittenReport = import.meta.env.VITE_SUPABASE_URL ? lazy(() => import('./report/WrittenReport')) : null

async function samplePoints(url: string): Promise<Detection> {
  const response = await fetch('./samples/points.json')
  return (await response.json())[url]
}

type Photo = { id: number; name: string; url: string; file?: File; result?: PhotoResult; error?: string }

function initialTheme() {
  try {
    const saved = window.localStorage.getItem('facescore-theme')
    if (saved) return saved
  } catch { /* storage can be blocked */ }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [guides, setGuides] = useState(true)
  const [notice, setNotice] = useState('')
  const [dragging, setDragging] = useState(false)
  const [theme, setTheme] = useState(initialTheme)
  const input = useRef<HTMLInputElement>(null)
  const nextId = useRef(1)
  const queue = useRef(Promise.resolve())
  const work = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const switchTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try { window.localStorage.setItem('facescore-theme', next) } catch { /* storage can be blocked */ }
  }

  const check = useCallback((added: Photo[]) => {
    // One at a time: the model works on a single photo per call.
    for (const photo of added) {
      queue.current = queue.current.then(async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 30))
        const outcome = await analyzePhoto(photo.url, photo.file ? undefined : () => samplePoints(photo.url)).then(
          (result) => ({ result }),
          (error: Error) => ({ error: error.message }),
        )
        setPhotos((current) => current.map((item) => (item.id === photo.id ? { ...item, ...outcome } : item)))
      })
    }
  }, [])

  const add = (items: Omit<Photo, 'id'>[]) => {
    const added = items.map((item) => ({ ...item, id: nextId.current++ }))
    setPhotos((current) => [...current, ...added])
    setSelectedId(added[0].id)
    check(added)
    work.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  const addFiles = (files: FileList | null) => {
    const chosen = [...(files ?? [])]
    const images = chosen.filter((file) => file.type.startsWith('image/'))
    if (input.current) input.current.value = ''
    if (!images.length) {
      if (chosen.length) setNotice('Choose image files, such as JPEG, PNG or WebP.')
      return
    }
    const room = MAX_PHOTOS - photos.length
    setNotice(images.length > room ? `You can compare up to ${MAX_PHOTOS} photos. Start over to check more.` : '')
    if (room > 0) add(images.slice(0, room).map((file) => ({ name: file.name, url: URL.createObjectURL(file), file })))
  }

  const reset = () => {
    photos.forEach((photo) => { if (photo.file) URL.revokeObjectURL(photo.url) })
    setPhotos([])
    setSelectedId(null)
    setNotice('')
  }

  const selected = photos.find((photo) => photo.id === selectedId)
  const scored = photos.filter((photo) => photo.result)
  const best = scored.length > 1 ? scored.reduce((top, photo) => (photo.result!.analysis.score > top.result!.analysis.score ? photo : top)) : null
  const [size, setSize] = useState<Record<string, [number, number]>>({})

  return (
    <>
      <header className="bar">
        <a className="wordmark" href="./"><img src="./icon.svg" alt="" />FaceScore</a>
        <nav>
          <a href="#method">How it scores</a>
          <a href="https://github.com/shkrelinuri/face-analysis">Code</a>
          <button type="button" className="plain" onClick={switchTheme}>{theme === 'dark' ? 'Light' : 'Dark'} mode</button>
        </nav>
      </header>

      <main>
        <section className="intro">
          <h1>Check a portrait before you post it</h1>
          <div>
            <p>FaceScore measures the light, sharpness, framing and head position in a photo, then tells you what to fix. Add a few and it finds the best one.</p>
            <p className="promise">{WrittenReport ? 'Your photos stay on your device unless you ask for written feedback.' : 'Your photos stay on your device. Nothing is uploaded.'}</p>
          </div>
        </section>

        <div
          ref={work}
          className={`work${photos.length ? '' : ' empty'}${dragging ? ' dragging' : ''}`}
          onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files) }}
        >
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={(event) => addFiles(event.target.files)} />

          {!selected && (
            <div className="start">
              <img className="start-photo" src="./samples/even-light.jpg" alt="Drawn sample portrait" width={900} height={1125} />
              <div>
                <h2>Add up to {MAX_PHOTOS} photos</h2>
                <p>One person per photo, facing the camera.</p>
                <div className="actions">
                  <button type="button" className="primary" onClick={() => input.current?.click()}>Choose photos</button>
                  <button type="button" className="secondary" onClick={() => { setNotice(''); add(SAMPLES) }}>Try the samples</button>
                </div>
                {notice && <p className="notice" role="status">{notice}</p>}
              </div>
            </div>
          )}

          {selected && (
            <>
              <div className="viewer">
                <PhotoStage
                  url={selected.url}
                  name={selected.name}
                  width={selected.result?.width ?? size[selected.id]?.[0] ?? 4}
                  height={selected.result?.height ?? size[selected.id]?.[1] ?? 5}
                  landmarks={selected.result?.landmarks}
                  guides={guides}
                  busy={!selected.result && !selected.error}
                />
                <label className="guides"><input type="checkbox" checked={guides} onChange={(event) => setGuides(event.target.checked)} />Show face points</label>
                <ul className="strip">
                  {photos.map((photo) => (
                    <li key={photo.id}>
                      <button type="button" aria-pressed={photo.id === selectedId} aria-label={`Show ${photo.name}`} onClick={() => setSelectedId(photo.id)}>
                        <img src={photo.url} alt="" onLoad={(event) => {
                          const { naturalWidth, naturalHeight } = event.currentTarget
                          setSize((current) => ({ ...current, [photo.id]: [naturalWidth, naturalHeight] }))
                        }} />
                        <span>{photo.result ? photo.result.analysis.score : photo.error ? 'Error' : '…'}{photo === best && <b>Best</b>}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="actions">
                  {photos.length < MAX_PHOTOS && <button type="button" className="primary" onClick={() => input.current?.click()}>Add photos</button>}
                  <button type="button" className="secondary" onClick={reset}>Start over</button>
                </div>
                {notice && <p className="notice" role="status">{notice}</p>}
              </div>
              <div aria-live="polite">
                {selected.result && <Report analysis={selected.result.analysis} name={selected.name} />}
                {selected.error && <div className="report"><h2>This photo could not be scored</h2><p>{selected.error}</p></div>}
                {!selected.result && !selected.error && <div className="report"><h2>Checking {selected.name}</h2><p>The first photo takes a little longer while the face model loads.</p></div>}
                {WrittenReport && selected.file && selected.result && <Suspense fallback={null}><WrittenReport key={selected.id} file={selected.file} /></Suspense>}
              </div>
            </>
          )}
        </div>

        <section className="method" id="method">
          <h2>How it scores</h2>
          <p>A face model finds 478 points on the face. The rest is arithmetic on those points and the pixels between them. The score is about the photo, never about how someone looks.</p>
          <table>
            <thead><tr><th scope="col">Check</th><th scope="col">What it measures</th><th scope="col">Weight</th></tr></thead>
            <tbody>
              <tr><th scope="row">Light</th><td>The difference between the two sides of the face, and areas that are pure white or black. Skin tone doesn't affect it.</td><td>25%</td></tr>
              <tr><th scope="row">Sharpness</th><td>How much the edges on the face change when the photo is blurred again.</td><td>25%</td></tr>
              <tr><th scope="row">Framing</th><td>The size and position of the face, and the space above it.</td><td>15%</td></tr>
              <tr><th scope="row">Head position</th><td>How far the head is tilted, turned, raised or lowered.</td><td>15%</td></tr>
              <tr><th scope="row">Eyes</th><td>Whether both eyes are open and looking at the camera.</td><td>15%</td></tr>
              <tr><th scope="row">Detail</th><td>How many pixels the face has.</td><td>5%</td></tr>
            </tbody>
          </table>
          <p>The weakest check pulls the total down, because closed eyes spoil a photo even when the light is perfect. The limits suit a profile photo. An artistic portrait can score low and still be a great picture.</p>
        </section>

        <section className="method" id="privacy">
          <h2>What happens to your photos</h2>
          <p>The model runs inside this page, so your photos are read by your own phone or computer. {WrittenReport ? 'They are only uploaded if you ask for written feedback, which is sent to OpenAI after you agree.' : 'They are not uploaded or saved, and closing the page clears them. The page is also blocked from contacting any other website.'}</p>
        </section>
      </main>

      <footer>Built by <a href="https://shkrelinuri.github.io/portfolio/">Nuri Shkreli</a>. The face model is MediaPipe Face Landmarker by Google.</footer>
    </>
  )
}
