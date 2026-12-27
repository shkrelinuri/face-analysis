import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccountMenu } from './account/AccountMenu'
import { PassDialog } from './account/PassDialog'
import { Scans } from './account/Scans'
import { accountsOn, paymentsOn, useAccount } from './account/account'
import { analyzeFront, analyzeSide, openImage, type Detection, type FrontResult } from './analysis/detect'
import { Camera } from './components/Camera'
import { Landing } from './components/Landing'
import { PhotoCanvas } from './components/PhotoCanvas'
import { PointStep } from './components/PointStep'
import { Result } from './components/Result'
import { NORWOOD, measure, rate, type Point, type Points, type Reference, type View } from './face/measure'
import type { Facing } from './face/profile'
import { FRONT_POINTS, SIDE_POINTS, frontPoints } from './face/points'
import { hairStage, type SideHair } from './face/hair'
import { skinScore } from './face/skin'
import { cropTo, openPhoto, type Box, type Photo } from './photo/photo'

const SAMPLE = { front: './samples/front.jpg', side: './samples/side.jpg', frontPoints: './samples/front-points.json', sidePoints: './samples/side-points.json', width: 900, height: 1125 }
/** What the hair model reads on the side picture of the sample. */
const SAMPLE_HAIR: SideHair = { top: 1, back: 1 }
// The written feedback needs its own server, so it only appears when that is set up.
const WrittenReport = import.meta.env.VITE_API_URL ? lazy(() => import('./report/WrittenReport')) : null

type Step = 'home' | 'photos' | 'front' | 'side' | 'report' | 'scans'
/** `hidden` holds the points the person can't see, so nothing that needs them is scored. */
type Side = Photo & { crop: Box; points: Points; found: Points; hidden: string[]; /** Points the person has confirmed. */ seen: string[] }
type Front = Side & { result: FrontResult; file?: File }

const INFO = { front: FRONT_POINTS, side: SIDE_POINTS }
/** The model only knows roughly where these are, or hair hides them. */
const CHECK = { front: ['hairline', 'neckL', 'neckR'], side: ['tragus', 'gonion', 'alar', 'crown', 'occiput'] }

/** Points that are hidden or that nobody has looked at yet. */
const unsure = (view: View, { hidden, seen }: Side) => [...hidden, ...CHECK[view].filter((id) => !seen.includes(id))]
/** The points to confirm, plus the throat when it was clearly put in the wrong place. */
const toCheck = (view: View, points: Points) => {
  const lost = view === 'side' && points.throat && points.glabella ? measure('side', points, 'male').some((item) => item.unsure === 'throat') : false
  return lost ? [...CHECK[view], 'throat'] : CHECK[view]
}
const readJson = async <T,>(url: string) => (await (await fetch(url)).json()) as T
type Size = Omit<Photo, 'url'>
const cropFront = (points: Points, photo: Size) => cropTo([points.hairline, points.chin, points.faceL, points.faceR, points.neckL, points.neckR], photo, 1.6)
const cropSide = (points: Points, photo: Size) => cropTo(points.crown && points.occiput ? [points.noseTip, points.crown, points.occiput, points.throat] : [], photo, 1.36)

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

async function loadSample() {
  const [detection, sidePoints] = await Promise.all([readJson<Detection>(SAMPLE.frontPoints), readJson<Points>(SAMPLE.sidePoints)])
  const size = { width: SAMPLE.width, height: SAMPLE.height }
  const points = frontPoints(detection.landmarks, size.width, size.height, detection.extras)
  return {
    detection,
    front: { url: SAMPLE.front, ...size, points, crop: cropFront(points, size) },
    side: { url: SAMPLE.side, ...size, points: sidePoints, crop: cropSide(sidePoints, size) },
    measured: [...measure('front', points, 'male'), ...measure('side', sidePoints, 'male')],
  }
}
type Sample = Awaited<ReturnType<typeof loadSample>>

/** Sign-in and payment open in their own tab, which has nothing to do after it comes back. */
const returned = ['signin', 'paid'].find((mark) => new URLSearchParams(window.location.search).has(mark))

export default function App() {
  const account = useAccount()
  const [theme, setTheme] = useState(initialTheme)
  const [step, setStep] = useState<Step>('home')
  const [reference, setReference] = useState<Reference>('male')
  const [adult, setAdult] = useState(false)
  const [front, setFront] = useState<Front | null>(null)
  const [side, setSide] = useState<(Side & { hair?: SideHair; turned?: boolean; facing?: Facing }) | null>(null)
  /** Undefined means: use what the photos show. */
  const [hair, setHair] = useState<number | null | undefined>(undefined)
  const [demo, setDemo] = useState<Sample | null>(null)
  const [sample, setSample] = useState(false)
  const [busy, setBusy] = useState<View | 'sample' | null>(null)
  const [notice, setNotice] = useState('')
  const [camera, setCamera] = useState<View | null>(null)
  const [passOpen, setPassOpen] = useState(false)
  const [deleted, setDeleted] = useState(false)

  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  useEffect(() => { void loadSample().then(setDemo) }, [])

  const switchTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try { window.localStorage.setItem('facescore-theme', next) } catch { /* storage can be blocked */ }
  }

  const go = (next: Step) => {
    setStep(next)
    setNotice('')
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
  const release = (photo: Side | null) => { if (photo?.url.startsWith('blob:')) URL.revokeObjectURL(photo.url) }

  const addPhoto = (target: View, file: File) => attempt(target, async () => {
    const photo = await openPhoto(file)
    try {
      if (target === 'front') {
        const result = await analyzeFront(photo.url)
        const points = frontPoints(result.landmarks, result.width, result.height, result.extras)
        release(front)
        setFront({ ...photo, file, result, points, found: points, crop: cropFront(points, photo), hidden: [], seen: [] })
        setHair(undefined)
      } else {
        const { points, hair: seen, turned, facing } = await analyzeSide(photo.url)
        release(side)
        setSide({ ...photo, points, found: points, crop: cropSide(points, photo), hidden: [], seen: [], hair: seen, turned, facing })
        setHair(undefined)
      }
    } catch (error) {
      URL.revokeObjectURL(photo.url)
      throw error
    }
  })

  /** Reads the side photo again as facing the other way. */
  const flip = () => attempt('side', async () => {
    if (!side) return
    const { points, hair: seen, turned, facing } = await analyzeSide(side.url, side.facing === 'left' ? 'right' : 'left')
    if (!points.noseTip) throw new Error('No face outline was found on that side. Drag the points instead.')
    setSide({ ...side, points, found: points, crop: cropSide(points, side), hidden: [], seen: [], hair: seen, turned, facing })
  })

  const clear = () => {
    release(front)
    release(side)
    setFront(null)
    setSide(null)
    setHair(undefined)
    setSample(false)
  }
  const start = () => { if (sample) clear(); go('photos') }

  const showSample = () => attempt('sample', async () => {
    const { detection, front: face, side: profile } = demo ?? await loadSample()
    const [result] = await Promise.all([analyzeFront(SAMPLE.front, async () => detection), openImage(SAMPLE.side)])
    clear()
    setFront({ ...face, found: face.points, hidden: [], seen: CHECK.front, result })
    setSide({ ...profile, found: profile.points, hidden: [], seen: CHECK.side, hair: SAMPLE_HAIR })
    setHair(undefined)
    setReference('male')
    setSample(true)
    go('report')
  })

  // Pasting a copied picture fills the first empty canvas.
  const paste = useRef<(file: File) => void>(() => {})
  paste.current = (file) => { if (step === 'photos' && !busy) void addPhoto(front ? 'side' : 'front', file) }
  useEffect(() => {
    const listen = (event: ClipboardEvent) => {
      const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith('image/'))
      if (file) paste.current(file)
    }
    window.addEventListener('paste', listen)
    return () => window.removeEventListener('paste', listen)
  }, [])
  const takePhoto = useRef<(file: File) => void>(() => {})
  takePhoto.current = (file) => { const target = camera!; setCamera(null); void addPhoto(target, file) }
  const onCameraPhoto = useCallback((file: File) => takePhoto.current(file), [])

  const complete = Boolean(front && side && SIDE_POINTS.every((item) => side.points[item.id]))
  const outcome = useMemo(() => {
    if (!front || !side || !complete) return null
    const { result } = front
    const readings = result.readings.map((reading) => frontPoints(reading, result.width, result.height, result.extras))
    const measured = [...measure('front', front.points, reference, readings, unsure('front', front)), ...measure('side', side.points, reference, [], unsure('side', side))]
    const seen = hairStage(result.hair, side.hair)
    const stage = hair === undefined ? seen.stage : hair
    return { measured, seen, stage, rating: rate(measured, result.skin && skinScore(result.skin.marks), reference === 'male' && stage !== null ? NORWOOD[stage].score : undefined) }
  }, [front, side, complete, reference, hair])
  const mesh = useMemo(() => front?.result.landmarks.map((point) => ({ x: point.x * front.width, y: point.y * front.height })), [front])

  if (returned) {
    return (
      <main className="page back">
        <h1>{returned === 'paid' ? 'Thank you' : account.user ? 'You are signed in' : 'Signing you in'}</h1>
        <p className="lead">{returned === 'paid' ? 'Your payment is being confirmed. Go back to the tab with your report. It opens by itself, usually within a minute.' : 'Go back to the tab with your report. You can close this one.'}</p>
        <button type="button" className="primary" onClick={() => { window.close(); window.location.replace(window.location.pathname) }}>Close this tab</button>
      </main>
    )
  }

  const update = (view: View, change: (value: Side) => Side) => (view === 'front' ? setFront((value) => value && { ...value, ...change(value) }) : setSide((value) => value && { ...value, ...change(value) }))
  const canvasPhoto = (photo: Side | null, view: View) => photo ? { ...photo, points: INFO[view].filter((item) => photo.points[item.id]).map((item) => photo.points[item.id]) } : undefined
  const todo = !front ? 'Add your front photo.' : !side ? 'Now add your side photo.' : !adult ? 'Tick the box about age and consent.' : ''
  const steps: [Step, string, boolean][] = [['photos', 'Photos', true], ['front', 'Front points', Boolean(front && side && adult)], ['side', 'Side points', Boolean(front && side && adult)], ['report', 'Report', complete && adult]]
  const inFlow = steps.some(([id]) => id === step) && !sample

  const pointStep = (view: View) => {
    const photo = view === 'front' ? front : side
    if (!photo) return null
    const all = SIDE_POINTS.map((item) => item.id)
    return (
      <PointStep
        key={view + photo.url + (view === 'side' ? side?.facing : '')}
        view={view}
        photo={photo}
        info={INFO[view]}
        check={view === 'side' && !photo.found.noseTip ? all : toCheck(view, photo.found)}
        hidden={photo.hidden}
        seen={photo.seen}
        onSeen={(id) => update(view, (value) => ({ ...value, seen: [...value.seen, id] }))}
        sample={{ url: SAMPLE[view], width: SAMPLE.width, height: SAMPLE.height, points: demo?.[view].points ?? null }}
        warnings={view === 'front' ? (front ? warnings(front.result) : []) : side?.turned ? ['The head is not fully sideways, so the side values will be off. A photo at exactly 90 degrees works best.'] : []}
        next={view === 'front' ? 'Next, the side points' : 'Show my report'}
        onChange={(id, point: Point) => update(view, (value) => ({ ...value, points: { ...value.points, [id]: point } }))}
        onHidden={(id, hidden) => update(view, (value) => ({ ...value, hidden: hidden ? [...value.hidden, id] : value.hidden.filter((other) => other !== id) }))}
        onReset={() => update(view, (value) => ({ ...value, points: value.found }))}
        onFlip={view === 'side' && side?.facing && !busy ? flip : undefined}
        problem={notice}
        onNext={() => {
          // After placing every point by hand there is a head to zoom in on.
          if (view === 'side') setSide((value) => value && { ...value, crop: cropSide(value.points, value) })
          go(view === 'front' ? 'side' : 'report')
        }}
        onBack={() => go(view === 'front' ? 'photos' : 'front')}
      />
    )
  }

  return (
    <>
      <header className={step === 'home' ? 'top home' : 'top'}><div className="bar">
        <button type="button" className="wordmark" onClick={() => go('home')}><img src="./icon.svg" alt="" />FaceScore</button>
        {inFlow && (
          <nav className="steps" aria-label="Steps">
            <ol>{steps.map(([id, label, open]) => <li key={id}><button type="button" aria-current={id === step ? 'step' : undefined} disabled={!open} onClick={() => go(id)}>{label}</button></li>)}</ol>
          </nav>
        )}
        <nav className="links">
          {step === 'home' && <a href="#method">How it scores</a>}
          <button type="button" className="theme" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} onClick={switchTheme}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{theme === 'dark' ? <><circle cx="12" cy="12" r="4.4" /><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7" /></> : <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2Z" />}</svg>
          </button>
          {accountsOn && <AccountMenu account={account} onResults={() => { setDeleted(false); go('scans') }} />}
        </nav>
      </div></header>

      <main>
        {step === 'home' && <><Landing sample={demo} measured={demo?.measured ?? []} busy={busy === 'sample'} onStart={start} onSample={showSample} />{notice && <p className="page notice" role="alert">{notice}</p>}</>}

        {step === 'photos' && (
          <section className="photos">
            <div className="photos-text">
              <h1>Add both photos</h1>
              <p className="lead">Stand about 2 meters from the camera and zoom in. A close selfie makes the nose look wider and the skull smaller.</p>
              <fieldset className="segment">
                <legend>Compare with</legend>
                <label><input type="radio" name="reference" checked={reference === 'male'} onChange={() => setReference('male')} />Men</label>
                <label><input type="radio" name="reference" checked={reference === 'female'} onChange={() => setReference('female')} />Women</label>
              </fieldset>
              <label className="tick-row"><input type="checkbox" checked={adult} onChange={(event) => setAdult(event.target.checked)} />The person in the photos is 18 or older and agrees to this.</label>
              <div className="row dock">
                <button type="button" className="primary big" disabled={Boolean(todo) || busy !== null} onClick={() => go('front')}>Next, check the points</button>
                {todo && <p className="todo">{todo}</p>}
              </div>
            </div>
            <div className="photos-main">
              <div className="canvases">
                {(['front', 'side'] as const).map((view) => (
                  <PhotoCanvas key={view} view={view} photo={canvasPhoto(view === 'front' ? front : side, view)} busy={busy === view} locked={busy !== null} onFile={(file) => addPhoto(view, file)} onCamera={() => setCamera(view)} />
                ))}
              </div>
              {notice && <p className="notice" role="alert">{notice}</p>}
              <p className="small">Click or tap a canvas, drop a photo on it, or paste one. For the hairline and skull, brush the hair back and keep it flat.</p>
            </div>
          </section>
        )}

        {step === 'front' && pointStep('front')}
        {step === 'side' && pointStep('side')}

        {step === 'report' && front && side && outcome && (
          <>
            <Result
              rating={outcome.rating}
              measured={outcome.measured}
              photos={{ front: { ...front, mesh }, side }}
              asymmetry={front.result.asymmetry}
              skin={front.result.skin}
              hair={{ seen: outcome.seen, stage: outcome.stage, corrected: hair !== undefined && !sample }}
              onHair={setHair}
              reference={reference}
              onReference={setReference}
              onFix={(view, point) => { update(view, (value) => ({ ...value, hidden: value.hidden.filter((id) => id !== point) })); go(view) }}
              sample={sample}
              account={account}
              onPass={() => setPassOpen(true)}
              onResults={() => go('scans')}
            />
            {WrittenReport && front.file && <Suspense fallback={null}><WrittenReport file={front.file} /></Suspense>}
            <div className="page row after">
              {!sample && <button type="button" className="secondary" onClick={() => go('front')}>Edit the points</button>}
              <button type="button" className={sample ? 'primary' : 'secondary'} onClick={() => { clear(); go('photos') }}>{sample ? 'Measure my face' : 'Use new photos'}</button>
            </div>
          </>
        )}

        {step === 'scans' && (account.user ? <Scans account={account} onNew={start} onDeleted={() => setDeleted(true)} /> : <section className="page back"><h1>{deleted ? 'Your account is deleted' : 'You are signed out'}</h1><p className="lead">{deleted ? 'Your sign-in and all saved results are gone. You can still measure your face without an account.' : 'Your saved results are safe. Sign in again to see them.'}</p><div className="row"><button type="button" className="primary" onClick={() => go('home')}>Back to the start</button></div></section>)}
      </main>

      {camera && <Camera view={camera} onPhoto={onCameraPhoto} onClose={() => setCamera(null)} />}
      {passOpen && <PassDialog account={account} onClose={() => setPassOpen(false)} />}
      <footer className="page">
        <p>Built by <a href="https://shkrelinuri.github.io/portfolio/">Nuri Shkreli</a>. The face, hair and outline models are MediaPipe models by Google. This is not a medical tool.</p>
        <p><a href="https://github.com/shkrelinuri/face-analysis">Code</a>{accountsOn && <> <a href="./terms.html">Terms{paymentsOn && ' and refunds'}</a> <a href="./privacy.html">Privacy</a></>}</p>
      </footer>
    </>
  )
}
