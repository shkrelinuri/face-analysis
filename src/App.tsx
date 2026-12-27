import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { analyzeFront, analyzeSide, openImage, type Detection, type FrontResult } from './analysis/detect'
import { Camera } from './components/Camera'
import { HairPicker } from './components/HairPicker'
import { PhotoCanvas } from './components/PhotoCanvas'
import { PointEditor } from './components/PointEditor'
import { Result } from './components/Result'
import { DEFINITIONS, NORWOOD, SOURCES, measure, rate, type Point, type Points, type Reference, type View } from './face/measure'
import { FRONT_POINTS, SIDE_POINTS, frontPoints } from './face/points'
import { skinScore } from './face/skin'
import { cropTo, openPhoto, type Box, type Photo } from './photo/photo'

const SAMPLE = { front: './samples/front.jpg', side: './samples/side.jpg', frontPoints: './samples/front-points.json', sidePoints: './samples/side-points.json' }
// The written feedback needs an account and a server, so it only appears when both are set up.
const WrittenReport = import.meta.env.VITE_SUPABASE_URL ? lazy(() => import('./report/WrittenReport')) : null
const SCORED = DEFINITIONS.filter((item) => item.norm).length

type Step = 'start' | 'check' | 'result'
/** `guessed` holds the points that still need a look from the person. */
type Side = Photo & { crop: Box; points: Points; guessed: string[] }
type Front = Side & { result: FrontResult; file?: File }

const INFO = { front: FRONT_POINTS, side: SIDE_POINTS }
/** The outline shows where these are only roughly, so the person confirms them. */
const SIDE_GUESSES = ['tragus', 'gonion', 'alar']

const readJson = async <T,>(url: string) => (await (await fetch(url)).json()) as T
const cropFront = (points: Points, photo: Omit<Photo, 'url'>) => cropTo([points.hairline, points.chin, points.faceL, points.faceR, points.neckL, points.neckR], photo, 1.7)
/** The head reaches further back than the last point, so the box is stretched that way. */
function cropSide(points: Points, photo: Omit<Photo, 'url'>) {
  const { noseTip, tragus, glabella, throat } = points
  if (!tragus) return cropTo([], photo, 1)
  const height = throat.y - glabella.y
  return cropTo([noseTip, { x: tragus.x + (tragus.x - noseTip.x) * 0.55, y: glabella.y - height * 0.45 }, throat], photo, 1.35)
}

function initialTheme() {
  try {
    const saved = window.localStorage.getItem('facescore-theme')
    if (saved) return saved
  } catch { /* storage can be blocked */ }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function warnings({ quality, smiling, eyesClosed }: FrontResult) {
  const score = (id: string) => quality.checks.find((check) => check.id === id)!.score
  return [
    eyesClosed && 'The eyes look closed, so the eye values will be wrong.',
    score('head') < 75 && 'The head is turned or tilted, which changes the widths.',
    smiling && 'You are smiling, which widens the mouth and nose.',
    score('light') < 40 && 'The light is uneven, so points and skin are less exact.',
    score('detail') < 40 && 'The face is small in this photo, so small features are less exact.',
  ].filter((text): text is string => Boolean(text))
}

export default function App() {
  const [theme, setTheme] = useState(initialTheme)
  const [step, setStep] = useState<Step>('start')
  const [reference, setReference] = useState<Reference>('male')
  const [adult, setAdult] = useState(false)
  const [front, setFront] = useState<Front | null>(null)
  const [side, setSide] = useState<Side | null>(null)
  const [hair, setHair] = useState<number | null>(null)
  const [sample, setSample] = useState(false)
  const [busy, setBusy] = useState<View | 'sample' | null>(null)
  const [notice, setNotice] = useState('')
  const [camera, setCamera] = useState<View | null>(null)
  const [view, setView] = useState<View>('front')
  /** Points to go through one by one. */
  const [queue, setQueue] = useState<string[]>([])
  const [every, setEvery] = useState(false)
  const [activePoint, setActivePoint] = useState<string | null>(null)

  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])

  const switchTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try { window.localStorage.setItem('facescore-theme', next) } catch { /* storage can be blocked */ }
  }

  const go = (next: Step) => {
    setStep(next)
    setNotice('')
    setActivePoint(null)
    window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  }

  const attempt = async (what: View | 'sample', work: () => Promise<void>) => {
    setBusy(what)
    setNotice('')
    // Let the busy text show before the model takes over the page.
    await new Promise((resolve) => window.setTimeout(resolve, 40))
    try { await work() } catch (error) { setNotice(error instanceof Error ? error.message : 'Something went wrong. Try another photo.') }
    setBusy(null)
  }

  const release = (photo: Side | null) => { if (photo && photo.url.startsWith('blob:')) URL.revokeObjectURL(photo.url) }

  const addPhoto = (target: View, file: File) => attempt(target, async () => {
    const photo = await openPhoto(file)
    try {
      if (target === 'front') {
        const result = await analyzeFront(photo.url)
        const points = frontPoints(result.landmarks, result.width, result.height, result.extras)
        release(front)
        setFront({ ...photo, file, result, points, crop: cropFront(points, photo), guessed: result.extras.hairline ? [] : ['hairline'] })
      } else {
        const { points } = await analyzeSide(photo.url)
        release(side)
        setSide({ ...photo, points, crop: cropSide(points, photo), guessed: points.noseTip ? SIDE_GUESSES : SIDE_POINTS.map((item) => item.id) })
      }
    } catch (error) {
      URL.revokeObjectURL(photo.url)
      throw error
    }
  })

  const showSample = () => attempt('sample', async () => {
    const [result, points, image] = await Promise.all([
      analyzeFront(SAMPLE.front, () => readJson<Detection>(SAMPLE.frontPoints)),
      readJson<Points>(SAMPLE.sidePoints),
      openImage(SAMPLE.side),
    ])
    const size = { width: image.naturalWidth, height: image.naturalHeight }
    // The hair model is made for photos and misses the drawn hair.
    const { hairline } = (await readJson<Detection>(SAMPLE.frontPoints)).extras!
    const found = frontPoints(result.landmarks, result.width, result.height, { ...result.extras, hairline })
    release(front)
    release(side)
    setFront({ url: SAMPLE.front, ...size, result, points: found, crop: cropFront(found, size), guessed: [] })
    setSide({ url: SAMPLE.side, ...size, points, crop: cropSide(points, size), guessed: [] })
    setHair(0)
    setSample(true)
    go('result')
  })

  const restart = () => {
    release(front)
    release(side)
    setFront(null)
    setSide(null)
    setHair(null)
    setSample(false)
    go('start')
  }

  // Pasting a copied picture fills the first empty canvas.
  const paste = useRef<(file: File) => void>(() => {})
  paste.current = (file) => { if (step === 'start' && !busy) void addPhoto(front ? 'side' : 'front', file) }
  useEffect(() => {
    const listen = (event: ClipboardEvent) => {
      const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith('image/'))
      if (file) paste.current(file)
    }
    window.addEventListener('paste', listen)
    return () => window.removeEventListener('paste', listen)
  }, [])

  const check = (target: View, ids?: string[]) => {
    setView(target)
    setQueue(ids ?? (target === 'front' ? front : side)?.guessed ?? [])
    go('check')
  }
  const edit = view === 'front' ? front : side
  const update = (change: (value: Side) => Side) => (view === 'front' ? setFront((value) => value && { ...value, ...change(value) }) : setSide((value) => value && change(value)))
  const movePoint = (id: string, point: Point) => update((value) => ({ ...value, points: { ...value.points, [id]: point } }))
  const placing = INFO[view].find((item) => item.id === queue[0])
  const total = useRef(0)
  total.current = Math.max(queue.length, step === 'check' ? total.current : 0)

  const confirm = () => {
    update((value) => ({ ...value, guessed: value.guessed.filter((id) => id !== queue[0]) }))
    setQueue(queue.slice(1))
  }
  const finish = () => {
    // After placing every point by hand there is a face to zoom in on.
    if (view === 'side') setSide((value) => value && { ...value, crop: cropSide(value.points, value) })
    total.current = 0
    go(complete ? back : 'start')
  }
  const [back, setBack] = useState<Step>('start')
  const complete = Boolean(front && side && SIDE_POINTS.every((item) => side.points[item.id]))

  const infoOf = (id: string | null) => INFO[view].find((item) => item.id === id)
  const notes = front ? warnings(front.result) : []
  const takePhoto = useRef<(file: File) => void>(() => {})
  takePhoto.current = (file) => { const target = camera!; setCamera(null); void addPhoto(target, file) }
  const onCameraPhoto = useCallback((file: File) => takePhoto.current(file), [])

  const outcome = useMemo(() => {
    if (!front || !side || !complete) return null
    const readings = front.result.readings.map((reading) => frontPoints(reading, front.result.width, front.result.height, front.result.extras))
    const measured = [...measure('front', front.points, reference, readings, front.guessed), ...measure('side', side.points, reference, [], side.guessed)]
    const { skin } = front.result
    return { measured, rating: rate(measured, skin && skinScore(skin.marks), reference === 'male' && hair !== null ? NORWOOD[hair].score : undefined) }
  }, [front, side, complete, reference, hair])
  const mesh = useMemo(() => front?.result.landmarks.map((point) => ({ x: point.x * front.width, y: point.y * front.height })), [front])

  const canvasPhoto = (photo: Side | null, kind: View) => photo ? { ...photo, points: INFO[kind].filter((item) => photo.points[item.id]).map((item) => photo.points[item.id]) } : undefined
  const todo = !front ? 'Add a front photo to start.' : !side ? 'Now add a side photo.' : !complete ? 'Place the points on the side photo.' : !adult ? 'Tick the box about age and consent.' : ''

  return (
    <>
      <header className="bar">
        <a className="wordmark" href="./"><img src="./icon.svg" alt="" />FaceScore</a>
        <nav>
          <a href="#method">How it scores</a>
          <a href="https://github.com/shkrelinuri/face-analysis">Code</a>
          <button type="button" className="text" onClick={switchTheme}>{theme === 'dark' ? 'Light' : 'Dark'} mode</button>
        </nav>
      </header>

      <main>
        {step === 'start' && (
          <section className="bench">
            <div className="intro">
              <h1>Your face, measured from two photos</h1>
              <p>{DEFINITIONS.length} measurements of the eyes, nose, mouth, jaw and profile. {SCORED} of them are scored against published studies.</p>
              <p className="promise">{WrittenReport ? 'Free. Your photos stay on your device unless you ask for written feedback.' : 'Free. Your photos stay on your device and are never uploaded.'}</p>
              <button type="button" className="secondary" disabled={busy !== null} onClick={showSample}>{busy === 'sample' ? 'Measuring the sample' : 'See a sample result'}</button>
            </div>

            <div className="canvases">
              {(['front', 'side'] as const).map((kind) => (
                <PhotoCanvas key={kind} view={kind} photo={canvasPhoto(kind === 'front' ? front : side, kind)} busy={busy === kind} locked={busy !== null}
                  onFile={(file) => addPhoto(kind, file)} onCamera={() => setCamera(kind)} onEdit={() => { setBack('start'); check(kind) }} />
              ))}
            </div>
            <p className="tips">Click or tap a canvas, drop a photo on it, or paste one. Best from about 2 meters away with zoom, because a close selfie makes the nose look wider.</p>
            {notice && <p className="notice" role="alert">{notice}</p>}
            {notes.length > 0 && <ul className="notes">{notes.map((note) => <li key={note}>{note}</li>)}</ul>}
            {front && front.guessed.length > 0 && !busy && (
              <div className="waiting">
                <p>The hairline was not clear. Show where it is, or the three face thirds will not be scored.</p>
                <button type="button" className="secondary" onClick={() => { setBack('start'); check('front') }}>Check the hairline</button>
              </div>
            )}
            {side && side.guessed.length > 0 && !busy && (
              <div className="waiting">
                <p>{complete ? 'The outline is done. The ear, jaw corner and nose wing need a quick look from you, or they will not be scored.' : 'The outline of this photo could not be read. You can place the points yourself, which takes about a minute.'}</p>
                <button type="button" className="secondary" onClick={() => { setBack('start'); check('side') }}>{complete ? `Check ${side.guessed.length} points` : 'Place the points'}</button>
              </div>
            )}

            <div className="options">
              <fieldset className="segment">
                <legend>Compare with</legend>
                <label><input type="radio" name="reference" checked={reference === 'male'} onChange={() => setReference('male')} />Men</label>
                <label><input type="radio" name="reference" checked={reference === 'female'} onChange={() => setReference('female')} />Women</label>
              </fieldset>
              {reference === 'male' && (
                <details className="hair-option">
                  <summary>Hair stage: {hair === null ? 'not included' : `${NORWOOD[hair].stage}, ${NORWOOD[hair].label.toLowerCase()}`}</summary>
                  <p>The Norwood scale for male hair loss, seen from above. A front photo can't show it reliably, so you choose it.</p>
                  <HairPicker value={hair} onChange={setHair} />
                </details>
              )}
              <label className="consent"><input type="checkbox" checked={adult} onChange={(event) => setAdult(event.target.checked)} />The person in the photos is 18 or older and agrees to this.</label>
              <div className="row">
                <button type="button" className="primary big" disabled={Boolean(todo) || busy !== null} onClick={() => { setBack('start'); go('result') }}>Show my score</button>
                {todo && <p className="todo">{todo}</p>}
              </div>
            </div>
          </section>
        )}

        {step === 'check' && edit && (
          <section className={placing ? 'check placing-step' : 'check'}>
            <PointEditor url={edit.url} alt={`Your ${view} photo`} width={edit.width} height={edit.height} crop={edit.crop} points={edit.points}
              info={INFO[view].filter((item) => placing || every || view === 'side' || item.main)} placing={placing} onActive={setActivePoint} onChange={movePoint} />
            <div>
              {placing ? (
                <>
                  <h2>{placing.label}</h2>
                  <p>{placing.help}. {edit.points[placing.id] ? 'Tap the right place if the yellow point is off.' : 'Tap the photo, or hold and drag.'}</p>
                  {view === 'side' && <Guide id={placing.id} />}
                  <p className="hint">Point {total.current - queue.length + 1} of {total.current}</p>
                  <div className="row actions">
                    <button type="button" className="primary" disabled={!edit.points[placing.id]} onClick={confirm}>This is right</button>
                    {edit.points[placing.id] && edit.guessed.includes(placing.id) && complete && <button type="button" className="secondary" onClick={() => setQueue(queue.slice(1))}>Can't see it</button>}
                    <button type="button" className="text" onClick={() => { total.current = 0; go(back) }}>Back</button>
                  </div>
                </>
              ) : (
                <>
                  <h2>Check the points</h2>
                  <p>{view === 'front' ? 'Drag any point that is off. The hairline and the neck are the ones most often wrong.' : 'Drag any point that is off.'}</p>
                  <p className="hint" aria-live="polite">{activePoint ? <><b>{infoOf(activePoint)?.label}</b> {infoOf(activePoint)?.help}</> : 'Touch a point to see its name.'}</p>
                  {view === 'front' && <label className="consent"><input type="checkbox" checked={every} onChange={(event) => setEvery(event.target.checked)} />Show all {FRONT_POINTS.length} points</label>}
                  <div className="row actions"><button type="button" className="primary" onClick={finish}>Done</button></div>
                </>
              )}
            </div>
          </section>
        )}

        {step === 'result' && front && side && outcome && (
          <>
            <Result
              rating={outcome.rating}
              measured={outcome.measured}
              photos={{ front: { ...front, mesh }, side }}
              asymmetry={front.result.asymmetry}
              skin={front.result.skin}
              reference={reference}
              onReference={setReference}
              onFix={(kind, point) => { setBack('result'); check(kind, [point]) }}
              sample={sample}
            />
            {WrittenReport && front.file && <Suspense fallback={null}><WrittenReport file={front.file} /></Suspense>}
            <div className="row after">
              {!sample && <button type="button" className="secondary" onClick={() => go('start')}>Back to the photos</button>}
              <button type="button" className={sample ? 'primary' : 'secondary'} onClick={restart}>{sample ? 'Measure your own photos' : 'Start over'}</button>
            </div>
          </>
        )}

        <section className="method" id="method">
          <h2>How it scores</h2>
          <div className="columns">
            <div>
              <p>Each measurement is compared with the average of a published study, counted in standard deviations. A value at the average gets 100, one deviation away gets 78, two get 37 and three get 11.</p>
              <p>Harmony is the mean of six categories, so a category with many measurements does not count more. The overall score is 70% harmony, 20% skin and 10% hair. If skin or hair is missing, its share goes to the rest.</p>
              <h3>What the score can't tell you</h3>
              <p>Studies do find that faces closer to the average <a href="https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11828934/">tend to be rated as more attractive</a>. But no formula predicts how attractive one person is, and many attractive faces are far from average. The weights, and the skin and hair scales, were chosen for this app and don't come from a study.</p>
              <p>The studies measured skin and bone with tools, 3D cameras, photos or X-rays, and some groups were small. Normal proportions also differ between populations. A lower score can simply mean a different background, or a different camera.</p>
            </div>
            <div>
              <h3>Where the averages come from</h3>
              <ul className="sources">{Object.entries(SOURCES).map(([id, source]) => <li key={id}><a href={source.url}>{source.label}</a><span>used for {DEFINITIONS.filter((item) => item.source === id).length}</span></li>)}</ul>
              <h3 id="privacy">What happens to your photos</h3>
              <p>{WrittenReport ? 'The photos are measured inside this page. The front photo is only uploaded if you ask for written feedback, which is sent to OpenAI after you agree.' : 'They are measured inside this page, by your own phone or computer. They are not uploaded or saved, and closing the page clears them. The page is also blocked from contacting any other website.'}</p>
            </div>
          </div>
        </section>
      </main>

      {camera && <Camera view={camera} onPhoto={onCameraPhoto} onClose={() => setCamera(null)} />}
      <footer>Built by <a href="https://shkrelinuri.github.io/portfolio/">Nuri Shkreli</a>. The face, hair and outline models are MediaPipe models by Google.</footer>
    </>
  )
}

/** A close-up of the sample with the wanted point marked. */
function Guide({ id }: { id: string }) {
  const [points, setPoints] = useState<Points | null>(null)
  useEffect(() => { void readJson<Points>(SAMPLE.sidePoints).then(setPoints) }, [])
  if (!points) return <div className="guide" />
  const { x, y } = points[id]
  return (
    <svg className="guide" viewBox={`${x - 140} ${y - 140} 280 280`} role="img" aria-label="Example of where the point goes">
      <image href={SAMPLE.side} width="900" height="1125" />
      <circle cx={x} cy={y} r="13" />
    </svg>
  )
}
