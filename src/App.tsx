import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react'
import { analyzeFront, openImage, type Detection, type FrontResult } from './analysis/detect'
import { HairPicker } from './components/HairPicker'
import { PointEditor } from './components/PointEditor'
import { Result } from './components/Result'
import { NORWOOD, measure, rate, type Points, type Reference } from './face/measure'
import { FRONT_POINTS, SIDE_POINTS, frontPoints } from './face/points'
import { skinScore } from './face/skin'

const SAMPLE = { front: './samples/front.jpg', side: './samples/side.jpg', frontPoints: './samples/front-points.json', sidePoints: './samples/side-points.json' }
// The written feedback needs an account and a server, so it only appears when both are set up.
const WrittenReport = import.meta.env.VITE_SUPABASE_URL ? lazy(() => import('./report/WrittenReport')) : null

type Step = 'start' | 'front' | 'side' | 'hair' | 'result'
type Front = { url: string; file?: File; result: FrontResult; points: Points }
type Side = { url: string; width: number; height: number; points: Points }

const readJson = async <T,>(url: string) => (await (await fetch(url)).json()) as T

function initialTheme() {
  try {
    const saved = window.localStorage.getItem('facescore-theme')
    if (saved) return saved
  } catch { /* storage can be blocked */ }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function warnings({ quality, smiling }: FrontResult) {
  const score = (id: string) => quality.checks.find((check) => check.id === id)!
  return [
    score('head').score < 75 && 'The head is turned or tilted, which changes the widths. Look straight at the camera.',
    smiling && 'You are smiling, which widens the mouth and nose. Use a relaxed face.',
    score('light').score < 40 && 'The light is uneven, so points and skin may be less exact.',
  ].filter((text): text is string => Boolean(text))
}

function PhotoPicker({ label, primary, onFile }: { label: string; primary?: boolean; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={input} type="file" accept="image/*" hidden onChange={(event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) onFile(file)
      }} />
      <button type="button" className={primary ? 'primary' : 'secondary'} onClick={() => input.current?.click()}>{label}</button>
    </>
  )
}

function StepLayout({ title, picture, placing, children }: { title: string; picture: ReactNode; placing?: boolean; children: ReactNode }) {
  return <div className={placing ? 'step placing-step' : 'step'}><div>{picture}</div><div><h2>{title}</h2>{children}</div></div>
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
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [activePoint, setActivePoint] = useState<string | null>(null)
  const [current, setCurrent] = useState(0)
  const panel = useRef<HTMLDivElement>(null)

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
    window.requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'start' }))
  }

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true)
    setNotice('')
    // Let the busy text show before the model takes over the page.
    await new Promise((resolve) => window.setTimeout(resolve, 30))
    try { await work() } catch (error) { setNotice(error instanceof Error ? error.message : 'Something went wrong. Try another photo.') }
    setBusy(false)
  }

  const chooseFront = (file: File) => attempt(async () => {
    const url = URL.createObjectURL(file)
    const result = await analyzeFront(url)
    if (front?.file) URL.revokeObjectURL(front.url)
    setFront({ url, file, result, points: frontPoints(result.landmarks, result.width, result.height) })
  })

  const chooseSide = (file: File) => attempt(async () => {
    const url = URL.createObjectURL(file)
    const { naturalWidth: width, naturalHeight: height } = await openImage(url)
    if (side && !sample) URL.revokeObjectURL(side.url)
    setSide({ url, width, height, points: {} })
    setCurrent(0)
  })

  const showSample = () => attempt(async () => {
    const [result, points, { naturalWidth: width, naturalHeight: height }] = await Promise.all([
      analyzeFront(SAMPLE.front, () => readJson<Detection>(SAMPLE.frontPoints)),
      readJson<Points>(SAMPLE.sidePoints),
      openImage(SAMPLE.side),
    ])
    setFront({ url: SAMPLE.front, result, points: frontPoints(result.landmarks, result.width, result.height) })
    setSide({ url: SAMPLE.side, width, height, points })
    setHair(0)
    setSample(true)
    go('result')
  })

  const restart = () => {
    if (front?.file) URL.revokeObjectURL(front.url)
    if (side && !sample) URL.revokeObjectURL(side.url)
    setFront(null)
    setSide(null)
    setHair(null)
    setSample(false)
    go('start')
  }

  const placing = side && current < SIDE_POINTS.length ? SIDE_POINTS[current] : undefined
  const infoOf = (id: string | null) => [...FRONT_POINTS, ...SIDE_POINTS].find((item) => item.id === id)
  const notes = front ? warnings(front.result) : []
  const steps: [Step, string][] = [['front', 'Front photo'], ['side', 'Side photo'], ...(reference === 'male' ? [['hair', 'Hair'] as [Step, string]] : []), ['result', 'Result']]

  let measured = null
  let rating = null
  if (step === 'result' && front && side) {
    measured = [...measure('front', front.points, reference), ...measure('side', side.points, reference)]
    const { blemishes } = front.result
    rating = rate(measured, blemishes === undefined ? undefined : skinScore(blemishes), reference === 'male' && hair !== null ? NORWOOD[hair].score : undefined)
  }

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
        {step === 'start' && (
          <section className="intro">
            <h1>Measure a face from the front and the side</h1>
            <div>
              <p>FaceScore takes 22 measurements, such as facial thirds, eye spacing, nose angles and jaw angle. It compares them with published averages and gives a harmony score and an overall score.</p>
              <p className="promise">{WrittenReport ? 'Your photos stay on your device unless you ask for written feedback.' : 'Your photos stay on your device. Nothing is uploaded.'}</p>
            </div>
          </section>
        )}

        <div ref={panel} className="work">
          {step !== 'start' && !sample && (
            <ol className="steps">{steps.map(([id, label]) => <li key={id} aria-current={id === step ? 'step' : undefined}>{label}</li>)}</ol>
          )}

          {step === 'start' && (
            <StepLayout title="Two photos, about two minutes" picture={<div className="pair"><img src={SAMPLE.front} alt="Drawn face from the front" /><img src={SAMPLE.side} alt="Drawn face from the side" /></div>}>
              <p>Ask someone to take them from about 2 meters away and zoom in. A close selfie makes the nose look wider and the face narrower.</p>
              <fieldset className="choice">
                <legend>Compare with averages for</legend>
                <label><input type="radio" name="reference" checked={reference === 'male'} onChange={() => setReference('male')} />Men</label>
                <label><input type="radio" name="reference" checked={reference === 'female'} onChange={() => setReference('female')} />Women</label>
              </fieldset>
              <label className="consent"><input type="checkbox" checked={adult} onChange={(event) => setAdult(event.target.checked)} />The person in the photos is 18 or older and agrees to this.</label>
              <div className="actions">
                <button type="button" className="primary" disabled={!adult} onClick={() => go('front')}>Start</button>
                <button type="button" className="secondary" disabled={busy} onClick={showSample}>{busy ? 'Measuring the sample' : 'See a sample result'}</button>
              </div>
            </StepLayout>
          )}

          {step === 'front' && (
            <StepLayout
              title={front ? 'Check the points' : 'Add the front photo'}
              picture={front
                ? <PointEditor url={front.url} alt="Your front photo" width={front.result.width} height={front.result.height} points={front.points} info={FRONT_POINTS} onActive={setActivePoint}
                    onChange={(id, point) => setFront((value) => value && { ...value, points: { ...value.points, [id]: point } })} />
                : <img className="example" src={SAMPLE.front} alt="Example: face straight to the camera" />}
            >
              {front ? (
                <>
                  <p>Drag any point that is off. The hairline and the neck are only a first guess, so check those four areas first: hairline, chin, and both sides of the neck.</p>
                  <p className="hint" aria-live="polite">{activePoint ? <><b>{infoOf(activePoint)?.label}</b> {infoOf(activePoint)?.help}</> : 'Touch a point to see its name.'}</p>
                  {notes.length > 0 && <ul className="notes">{notes.map((note) => <li key={note}>{note}</li>)}</ul>}
                  <div className="actions">
                    <button type="button" className="primary" onClick={() => go('side')}>Points are right</button>
                    <PhotoPicker label="Use another photo" onFile={chooseFront} />
                  </div>
                </>
              ) : (
                <>
                  <p>Look straight at the camera with a relaxed face, mouth closed. Keep hair off the forehead and show the neck.</p>
                  <div className="actions">{busy ? <p className="hint">Finding the points. The first photo takes a little longer.</p> : <PhotoPicker primary label="Choose front photo" onFile={chooseFront} />}</div>
                </>
              )}
              {notice && <p className="notice" role="status">{notice}</p>}
            </StepLayout>
          )}

          {step === 'side' && (
            <StepLayout
              placing={Boolean(side && placing)}
              title={!side ? 'Add the side photo' : placing ? placing.label : 'Check the points'}
              picture={side
                ? <PointEditor url={side.url} alt="Your side photo" width={side.width} height={side.height} points={side.points} info={SIDE_POINTS} placing={placing} onActive={setActivePoint}
                    onChange={(id, point) => setSide((value) => value && { ...value, points: { ...value.points, [id]: point } })} />
                : <img className="example" src={SAMPLE.side} alt="Example: face exactly from the side" />}
            >
              {!side && (
                <>
                  <p>Turn exactly sideways and look straight ahead. Keep the ear and the jaw visible. Either side works.</p>
                  <div className="actions"><PhotoPicker primary label="Choose side photo" onFile={chooseSide} /><button type="button" className="secondary" onClick={() => go('front')}>Back</button></div>
                </>
              )}
              {side && placing && (
                <>
                  <p>{placing.help}. Tap the photo, or hold and drag.</p>
                  <Guide id={placing.id} />
                  <p className="hint">Point {current + 1} of {SIDE_POINTS.length}</p>
                  <div className="actions">
                    <button type="button" className="primary" disabled={!side.points[placing.id]} onClick={() => setCurrent(current + 1)}>Next point</button>
                    <button type="button" className="secondary" onClick={() => (current ? setCurrent(current - 1) : setSide(null))}>Back</button>
                  </div>
                </>
              )}
              {side && !placing && (
                <>
                  <p>All {SIDE_POINTS.length} points are placed. Drag any point that is off.</p>
                  <p className="hint" aria-live="polite">{activePoint ? <><b>{infoOf(activePoint)?.label}</b> {infoOf(activePoint)?.help}</> : 'Touch a point to see its name.'}</p>
                  <div className="actions">
                    <button type="button" className="primary" onClick={() => go(reference === 'male' ? 'hair' : 'result')}>Points are right</button>
                    <PhotoPicker label="Use another photo" onFile={chooseSide} />
                  </div>
                </>
              )}
              {notice && <p className="notice" role="status">{notice}</p>}
            </StepLayout>
          )}

          {step === 'hair' && (
            <div className="hair-step">
              <h2>Pick your hair stage</h2>
              <p>This is the Norwood scale for male hair loss, seen from above. A photo from the front can't show it reliably, so you choose it.</p>
              <HairPicker value={hair} onChange={setHair} />
              <div className="actions"><button type="button" className="primary" onClick={() => go('result')}>Show result</button><button type="button" className="secondary" onClick={() => go('side')}>Back</button></div>
            </div>
          )}

          {step === 'result' && front && side && measured && rating && (
            <>
              <Result
                rating={rating}
                measured={measured}
                photos={{ front: { url: front.url, width: front.result.width, height: front.result.height, points: front.points }, side }}
                asymmetry={front.result.asymmetry}
                blemishes={front.result.blemishes}
                reference={reference === 'male' ? 'men' : 'women'}
                sample={sample}
              />
              {WrittenReport && front.file && <Suspense fallback={null}><WrittenReport file={front.file} /></Suspense>}
              <div className="actions">
                {!sample && <button type="button" className="secondary" onClick={() => go('front')}>Adjust the points</button>}
                <button type="button" className={sample ? 'primary' : 'secondary'} onClick={restart}>{sample ? 'Measure your own photos' : 'Start over'}</button>
              </div>
            </>
          )}
        </div>

        <section className="method" id="method">
          <h2>How it scores</h2>
          <p>Each measurement is compared with the average of a published study, counted in standard deviations. A value at the average gets 100, one deviation away gets 78, two get 37 and three get 11. Every measurement counts the same, and most people would get a harmony of 74 to 89.</p>
          <table>
            <thead><tr><th scope="col">Part</th><th scope="col">What goes in</th><th scope="col">Weight</th></tr></thead>
            <tbody>
              <tr><th scope="row">Harmony</th><td>Half front (thirds, eyes, nose, mouth, jaw), half side (nose, lip, chin, jaw and neck angles)</td><td>70%</td></tr>
              <tr><th scope="row">Skin</th><td>Marks on the forehead and cheeks, compared with the person's own skin around them</td><td>20%</td></tr>
              <tr><th scope="row">Hair</th><td>The Norwood stage you pick</td><td>10%</td></tr>
            </tbody>
          </table>
          <p>If skin or hair can't be scored, its share goes to the rest.</p>
          <h3>What the score can't tell you</h3>
          <p>Studies do find that faces closer to the average <a href="https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11828934/">tend to be rated as more attractive</a>. But no formula predicts how attractive one person is, and many attractive faces are far from average. The weights for harmony, skin and hair, and the skin and hair scales, were chosen for this app and don't come from a study.</p>
          <p>The averages come from small groups of young people in Iran, Spain, India and Nepal. Normal proportions differ between populations, so a lower score can simply mean a different background.</p>
        </section>

        <section className="method" id="privacy">
          <h2>What happens to your photos</h2>
          <p>{WrittenReport ? 'The photos are measured inside this page. The front photo is only uploaded if you ask for written feedback, which is sent to OpenAI after you agree.' : 'The photos are measured inside this page, by your own phone or computer. They are not uploaded or saved, and closing the page clears them. The page is also blocked from contacting any other website.'}</p>
        </section>
      </main>

      <footer>Built by <a href="https://shkrelinuri.github.io/portfolio/">Nuri Shkreli</a>. The front points come from MediaPipe Face Landmarker by Google.</footer>
    </>
  )
}

const GUIDE = window.matchMedia('(max-width: 760px)').matches ? 96 : 170

/** A close-up of the sample with the wanted point marked. */
function Guide({ id }: { id: string }) {
  const [points, setPoints] = useState<Points | null>(null)
  useEffect(() => { void readJson<Points>(SAMPLE.sidePoints).then(setPoints) }, [])
  if (!points) return <div className="guide" />
  const { x, y } = points[id]
  const zoom = 0.62
  return (
    <div className="guide" role="img" aria-label="Example of where the point goes" style={{ backgroundImage: `url("${SAMPLE.side}")`, backgroundSize: `${900 * zoom}px auto`, backgroundPosition: `${GUIDE / 2 - x * zoom}px ${GUIDE / 2 - y * zoom}px` }} />
  )
}
