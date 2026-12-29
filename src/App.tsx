import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccountMenu } from './account/AccountMenu'
import { PassDialog } from './account/PassDialog'
import { Scans } from './account/Scans'
import { accountsOn, loadCelebrities, openReport, paymentsOn, useAccount, type Celebrity, type Scan } from './account/account'
import { analyzeFront, analyzeSide, type Detection, type FrontResult } from './analysis/detect'
import { Camera } from './components/Camera'
import { Landing } from './components/Landing'
import { PhotoCanvas } from './components/PhotoCanvas'
import { Commons, type Credit } from './components/Commons'
import { PointStep } from './components/PointStep'
import { Result } from './components/Result'
import { measure, type Point, type Points, type Reference, type View } from './face/measure'
import { rate } from './face/pillars'
import type { Facing } from './face/profile'
import { FRONT_POINTS, SIDE_POINTS, frontPoints } from './face/points'
import { hairStage, type SideHair } from './face/hair'
import { straightener } from './face/straight'
import { Celebrities } from './pages/Celebrities'
import { Method } from './pages/Method'
import { Support } from './pages/Support'
import { forget, keep, recall, tidy, type KeptPhoto } from './photo/keep'
import { cameraDistance, readLens } from './photo/lens'
import { cropTo, openPhoto, type Box, type Photo } from './photo/photo'

const SAMPLE = { front: './samples/front.jpg', side: './samples/side.jpg', frontPoints: './samples/front-points.json', sidePoints: './samples/side-points.json', width: 900, height: 1125 }
// The written feedback needs its own server, so it only appears when that is set up.
const WrittenReport = import.meta.env.VITE_API_URL ? lazy(() => import('./report/WrittenReport')) : null

type Page = 'home' | 'method' | 'stars' | 'support' | 'scans'
type Step = Page | 'photos' | 'front' | 'side' | 'report'
/** Pages have their own address, so links and the back button work. The photo steps share one, because photos are not in it. */
const ADDRESS: Record<Page, string> = { home: '', method: '#/how-it-scores', stars: '#/celebs', support: '#/support', scans: '#/reports' }
const MEASURE = '#/measure'
const isPage = (step: Step): step is Page => step in ADDRESS
function readAddress(): { step: Step; star?: string } {
  const [, page, star] = window.location.hash.split('/')
  if (page === 'celebs' || page === 'celebrities') return { step: 'stars', star }
  return { step: page === 'how-it-scores' ? 'method' : page === 'support' ? 'support' : page === 'reports' ? 'scans' : page === 'measure' ? 'photos' : 'home' }
}
/** `hidden` holds the points the person can't see, so nothing that needs them is scored. */
type Side = Photo & { crop: Box; points: Points; found: Points; hidden: string[]; /** Points the person has confirmed. */ seen: string[]; /** Who took it, for photos from Wikimedia Commons. */ credit?: Credit }
type Front = Side & { result: FrontResult; file?: File; /** Camera distance in centimeters, when known. */ distance?: number; /** The distance as the phone wrote it into the photo. */ read?: number }
type SidePhoto = Side & { hair?: SideHair; turned?: boolean; facing?: Facing }
/** What a refresh brings back, apart from the two pictures. */
type Work = { step: Step; reference: Reference; adult: boolean; hair?: number | null; opened?: string; stored: boolean; front: Front | null; side: SidePhoto | null }

const INFO = { front: FRONT_POINTS, side: SIDE_POINTS }
/** The model only knows roughly where these are, or hair hides them. */
const CHECK = { front: ['hairline', 'neckL', 'neckR'], side: ['tragus', 'gonion', 'alar', 'crown', 'occiput'] }

/** Points that are hidden or that nobody has looked at yet. */
const unsure = (view: View, { hidden, seen }: Side) => [...hidden, ...CHECK[view].filter((id) => !seen.includes(id))]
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

/** The gap between the lips, compared with the width of the mouth. */
const lipsApart = ({ landmarks: at, width, height }: FrontResult) => ((at[14].y - at[13].y) * height) / Math.hypot((at[291].x - at[61].x) * width, (at[291].y - at[61].y) * height) > 0.05

function warnings({ result, distance }: Front) {
  const { quality, smiling, eyesClosed } = result
  const score = (id: string) => quality.checks.find((check) => check.id === id)!.score
  return [
    eyesClosed && 'The eyes look closed, so the eye values will be wrong.',
    score('head') < 75 && 'The head is turned or tilted, which changes the widths.',
    smiling && 'You are smiling, which widens the mouth and nose.',
    lipsApart(result) && 'The lips are apart, which makes them measure too full and the lower face too long.',
    distance !== undefined && distance < 80 && 'This was taken from close up. The stretch is taken out as well as possible, but a photo from 2 meters is more exact.',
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
    measured: [...measure('front', straightener(detection.landmarks, size.width, size.height)?.apply(points) ?? points, 'male'), ...measure('side', sidePoints, 'male')],
  }
}
type Sample = Awaited<ReturnType<typeof loadSample>>

/** Sign-in and payment open in their own tab, which has nothing to do after it comes back. */
const returned = ['signin', 'paid'].find((mark) => new URLSearchParams(window.location.search).has(mark))

export default function App() {
  const account = useAccount()
  const [theme, setTheme] = useState(initialTheme)
  const [step, setStep] = useState<Step>(() => readAddress().step)
  const [star, setStar] = useState(() => readAddress().star)
  const [stars, setStars] = useState<Celebrity[]>([])
  /** The name of a saved report that was opened again. */
  const [opened, setOpened] = useState<string>()
  const [reference, setReference] = useState<Reference>('male')
  const [adult, setAdult] = useState(false)
  const [front, setFront] = useState<Front | null>(null)
  const [side, setSide] = useState<SidePhoto | null>(null)
  /** Undefined means: use what the photos show. */
  const [hair, setHair] = useState<number | null | undefined>(undefined)
  const [demo, setDemo] = useState<Sample | null>(null)
  const [busy, setBusy] = useState<View | 'report' | null>(null)
  const [notice, setNotice] = useState('')
  const [camera, setCamera] = useState<View | null>(null)
  const [passOpen, setPassOpen] = useState(false)
  const [deleted, setDeleted] = useState(false)
  /** The point a report asked to check. */
  const [focus, setFocus] = useState<string>()
  /** This report is in the account already. */
  const [stored, setStored] = useState(false)
  /** False until the work from before a refresh is back. */
  const [awake, setAwake] = useState(Boolean(returned))

  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  useEffect(() => { void loadSample().then(setDemo) }, [])
  const findStars = useCallback(() => { loadCelebrities().then(setStars).catch(() => {}) }, [])
  useEffect(findStars, [findStars])
  useEffect(() => {
    const follow = () => {
      const next = readAddress()
      setStar(next.star)
      // Going back to the photo steps returns to where the person was, if the photos are still there.
      setStep((current) => (next.step === 'photos' ? (isPage(current) ? 'photos' : current) : next.step))
      window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    }
    window.addEventListener('popstate', follow)
    return () => window.removeEventListener('popstate', follow)
  }, [])

  useEffect(() => {
    if (returned) return
    void (async () => {
      const work = await recall<Work>('work')
      const [one, two] = await Promise.all([work?.front ? recall<KeptPhoto>('front') : undefined, work?.side ? recall<KeptPhoto>('side') : undefined])
      const show = <T extends Side>(photo: T | null | undefined, kept?: KeptPhoto): T | null => {
        if (!photo || !kept) return null
        const blob = new Blob([kept.data], { type: kept.type })
        return { ...photo, blob, url: URL.createObjectURL(blob) }
      }
      if (work) {
        const [first, second] = [show(work.front, one), show(work.side, two)]
        setFront((now) => now ?? first)
        setSide((now) => now ?? second)
        setReference(work.reference)
        setAdult(work.adult)
        setHair(work.hair)
        setOpened(work.opened)
        setStored(work.stored)
        // The address only says that photos are being measured, not at which step.
        if (first && second) setStep((now) => (now === 'photos' ? work.step : now))
      }
      setAwake(true)
      void tidy()
    })()
  }, [])
  const last = useRef<Step>('photos')
  if (!isPage(step)) last.current = step
  useEffect(() => {
    if (!awake || returned || (!front && !side)) return undefined
    const timer = window.setTimeout(() => {
      const bare = <T extends Side>(photo: T | null) => photo && { ...photo, url: '', blob: undefined, file: undefined }
      void keep('work', { step: last.current, reference, adult, hair, opened, stored, front: bare(front), side: bare(side) } satisfies Work)
    }, 200)
    return () => window.clearTimeout(timer)
  }, [awake, step, front, side, reference, adult, hair, opened, stored])
  // The pictures only change when a new one is added, so they are kept apart from the points.
  const keepPhoto = (name: View, blob?: Blob) => { if (blob) void blob.arrayBuffer().then((data) => keep(name, { data, type: blob.type } satisfies KeptPhoto)) }
  useEffect(() => { if (awake) keepPhoto('front', front?.blob) }, [awake, front?.blob])
  useEffect(() => { if (awake) keepPhoto('side', side?.blob) }, [awake, side?.blob])

  const switchTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try { window.localStorage.setItem('facescore-theme', next) } catch { /* storage can be blocked */ }
  }

  const go = (next: Step, id?: string, point?: string) => {
    setFocus(point)
    const address = isPage(next) ? ADDRESS[next] + (id ? `/${id}` : '') : MEASURE
    if (window.location.hash !== address) window.history.pushState(null, '', address || window.location.pathname)
    setStep(next)
    setStar(id)
    setNotice('')
    window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  }

  /** Gives back what went wrong, or nothing. */
  const attempt = async (what: View | 'report', work: () => Promise<void>) => {
    let problem = ''
    setBusy(what)
    setNotice('')
    // Let the busy text show before the model takes over the page.
    await new Promise((resolve) => window.setTimeout(resolve, 40))
    try { await work() } catch (error) { problem = error instanceof Error ? error.message : 'Something went wrong. Try another photo.' }
    setNotice(problem)
    setBusy(null)
    return problem
  }
  const release = (photo: Side | null) => { if (photo?.url.startsWith('blob:')) URL.revokeObjectURL(photo.url) }

  const addPhoto = (target: View, file: File, credit?: Credit) => attempt(target, async () => {
    const photo = await openPhoto(file)
    setStored(false)
    setOpened(undefined)
    try {
      if (target === 'front') {
        const result = await analyzeFront(photo.url)
        const points = frontPoints(result.landmarks, result.width, result.height, result.extras)
        const lens = readLens(await file.arrayBuffer())
        const read = lens && cameraDistance(lens, photo, Math.hypot(points.faceR.x - points.faceL.x, points.faceR.y - points.faceL.y))
        release(front)
        setFront({ ...photo, file, result, points, found: points, crop: cropFront(points, photo), hidden: [], seen: [], read, distance: read, credit })
        setHair(undefined)
      } else {
        const { points, hair: seen, turned, facing } = await analyzeSide(photo.url)
        release(side)
        setSide({ ...photo, points, found: points, crop: cropSide(points, photo), hidden: [], seen: [], hair: seen, turned, facing, credit })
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
    setOpened(undefined)
    setStored(false)
    void forget()
  }
  const start = () => { if (opened !== undefined) clear(); go('photos') }

  const openSaved = (scan: Scan) => attempt('report', async () => {
    const report = await openReport(scan.id)
    clear()
    setFront({ ...report.front, crop: cropFront(report.front.points, report.front) })
    setSide({ ...report.side, crop: cropSide(report.side.points, report.side) })
    setHair(report.hair)
    setReference(report.reference)
    setAdult(true)
    setOpened(scan.label || new Date(scan.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }))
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
    // Measured with the head level. The photo and its points stay as they are.
    const straight = straightener(result.landmarks, result.width, result.height, front.distance)
    const level = (points: Points) => straight?.apply(points) ?? points
    const measured = [...measure('front', level(front.points), reference, readings.map(level), unsure('front', front)), ...measure('side', side.points, reference, [], unsure('side', side))]
    const seen = hairStage(result.hair, side.hair)
    const stage = hair === undefined ? seen.stage : hair
    const extras = { marks: result.skin?.marks, hair: reference === 'male' && stage !== null ? stage : undefined, asymmetry: result.asymmetry }
    return { measured, seen, stage, extras, rating: rate(measured, reference, extras) }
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

  const update = (view: View, change: (value: Side) => Side) => { setStored(false); return (view === 'front' ? setFront((value) => value && { ...value, ...change(value) }) : setSide((value) => value && { ...value, ...change(value) })) }
  const canvasPhoto = (photo: Side | null, view: View) => photo ? { ...photo, points: INFO[view].filter((item) => photo.points[item.id]).map((item) => photo.points[item.id]) } : undefined
  const todo = !front ? 'Add your front photo.' : !side ? 'Now add your side photo.' : !adult ? 'Tick the box about age and consent.' : ''
  const steps: [Step, string, boolean][] = [['photos', 'Photos', true], ['front', 'Front points', Boolean(front && side && adult)], ['side', 'Side points', Boolean(front && side && adult)], ['report', 'Report', complete && adult]]
  const inFlow = steps.some(([id]) => id === step)

  const pointStep = (view: View) => {
    const photo = view === 'front' ? front : side
    if (!photo) return null
    return (
      <PointStep
        key={view + photo.url + (view === 'side' ? side?.facing : '')}
        view={view}
        photo={photo}
        info={INFO[view]}
        hidden={photo.hidden}
        seen={photo.seen}
        focus={focus}
        onSeen={(ids) => update(view, (value) => ({ ...value, seen: [...value.seen, ...ids] }))}
        sample={{ url: SAMPLE[view], width: SAMPLE.width, height: SAMPLE.height, points: demo?.[view].points ?? null }}
        warnings={view === 'front' ? (front ? warnings(front) : []) : side?.turned ? ['The head is not fully sideways, so the side values will be off. A photo at exactly 90 degrees works best.'] : []}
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
          {!inFlow && (
            <div className="pages">
              <button type="button" aria-current={step === 'method' ? 'page' : undefined} onClick={() => go('method')}>How it scores</button>
              <button type="button" aria-current={step === 'stars' ? 'page' : undefined} onClick={() => go('stars')}>Celebs</button>
              <button type="button" aria-current={step === 'support' ? 'page' : undefined} onClick={() => go('support')}>Support</button>
              {account.user && <button type="button" aria-current={step === 'scans' ? 'page' : undefined} onClick={() => go('scans')}>My reports</button>}
            </div>
          )}
          <button type="button" className="theme" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} onClick={switchTheme}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{theme === 'dark' ? <><circle cx="12" cy="12" r="4.4" /><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7" /></> : <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2Z" />}</svg>
          </button>
          {accountsOn && <AccountMenu account={account} onResults={() => { setDeleted(false); go('scans') }} />}
        </nav>
      </div></header>

      <main>
        {step === 'home' && <Landing sample={demo} measured={demo?.measured ?? []} stars={stars} onStart={start} onMethod={() => go('method')} onStars={(id) => go('stars', id)} />}
        {step === 'method' && <Method onStart={start} />}
        {step === 'stars' && <Celebrities list={stars} id={star} owner={account.owner} onOpen={(id) => go('stars', id)} onStart={start} onChanged={findStars} />}

        {step === 'support' && <Support onMethod={() => go('method')} />}

        {!isPage(step) && !awake && <p className="page lead" role="status">Opening your photos</p>}
        {step === 'photos' && awake && (
          <section className="photos">
            <div className="photos-text">
              <h1>Add both photos</h1>
              <p className="lead">A close selfie makes the nose look wider and the skull smaller, so the photo decides how fair the score is.</p>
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
              {front && (
                <label className="pick distance">How far was the camera from the face?
                  <select value={front.distance ?? ''} onChange={(event) => { const distance = Number(event.target.value) || undefined; setStored(false); setFront((value) => value && { ...value, distance }) }}>
                    {front.read && <option value={front.read}>{front.read < 100 ? `${front.read} cm` : `${(front.read / 100).toFixed(1)} meters`}, read from the photo</option>}
                    <option value="">2 meters or more, or not sure</option>
                    <option value="101">About 1 meter</option>
                    <option value="50">Arm's length, a selfie</option>
                  </select>
                </label>
              )}
              <ul className="tips">
                <li><b>Distance</b>Stand 2 meters away and use the back camera at 2x zoom.</li>
                <li><b>Level</b>Camera at eye height, head straight, chin not lowered.</li>
                <li><b>Light</b>Face a window. No lamp from above, no filter, no portrait mode.</li>
                <li><b>Face</b>Lips closed, glasses off, hair brushed back, neck visible.</li>
              </ul>
              <p className="small">Click or tap a canvas, drop a photo on it, or paste one.</p>
              {account.owner && (
                <Commons
                  busy={busy !== null}
                  uses={[{ id: 'front', label: 'Use as front', done: 'Added as the front photo' }, { id: 'side', label: 'Use as side', done: 'Added as the side photo' }]}
                  onPick={async (view, file, credit) => {
                    const problem = await addPhoto(view, file, credit)
                    if (!problem) document.querySelector('.canvases')?.scrollIntoView({ block: 'center' })
                    return problem
                  }}
                >
                  <h2>Find free photos</h2>
                  <p>Only you see this. It searches Wikimedia Commons for photos you may publish. Pick one front and one side photo, and the credits fill in by themselves.</p>
                  <p>The side photo has to be taken exactly from the side, with only one eye showing. Most photos here are not, so try the name with <b>profile</b> or <b>side view</b>.</p>
                </Commons>
              )}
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
              hair={{ seen: outcome.seen, stage: outcome.stage, corrected: hair !== undefined }}
              onHair={setHair}
              reference={reference}
              onReference={setReference}
              onFix={(view, point) => { update(view, (value) => ({ ...value, hidden: value.hidden.filter((id) => id !== point) })); go(view, undefined, point) }}
              opened={opened}
              extras={outcome.extras}
              report={{ reference, hair, front, side }}
              account={account}
              stored={stored}
              onStored={() => setStored(true)}
              credits={{ front: front.credit, side: side.credit }}
              onPass={() => setPassOpen(true)}
              onResults={() => go('scans')}
              onCelebrities={() => { findStars(); go('stars') }}
            />
            {WrittenReport && front.file && <Suspense fallback={null}><WrittenReport file={front.file} /></Suspense>}
            <div className="page row after">
              <button type="button" className="secondary" onClick={() => go('front')}>Edit the points</button>
              {opened !== undefined && <button type="button" className="secondary" onClick={() => go('scans')}>Back to my reports</button>}
              <button type="button" className="secondary" onClick={() => { clear(); go('photos') }}>Use new photos</button>
            </div>
          </>
        )}

        {step === 'scans' && notice && <p className="page notice" role="alert">{notice}</p>}
        {step === 'scans' && (account.user ? <Scans account={account} busy={busy !== null} onOpen={openSaved} onNew={() => { clear(); go('photos') }} onDeleted={() => { clear(); setDeleted(true) }} /> : <section className="page back"><h1>{deleted ? 'Your account is deleted' : 'You are signed out'}</h1><p className="lead">{deleted ? 'Your sign-in and all saved reports with their photos are gone. You can still measure your face without an account.' : 'Your saved reports are safe. Sign in again to see them.'}</p><div className="row"><button type="button" className="primary" onClick={() => go('home')}>Back to the start</button></div></section>)}
      </main>

      {camera && <Camera view={camera} onPhoto={onCameraPhoto} onClose={() => setCamera(null)} />}
      {passOpen && <PassDialog account={account} onClose={() => setPassOpen(false)} />}
      <footer className="page">
        <p>Built by <a href="https://shkrelinuri.github.io/portfolio/">Nuri Shkreli</a>. The face, hair and outline models are MediaPipe models by Google. This is not a medical tool.</p>
        <p><a href="#/support" onClick={(event) => { event.preventDefault(); go('support') }}>Support</a> <a href="https://github.com/shkrelinuri/face-analysis">Code</a>{accountsOn && <> <a href="./terms.html">Terms{paymentsOn && ' and refunds'}</a> <a href="./privacy.html">Privacy</a></>}</p>
      </footer>
    </>
  )
}
