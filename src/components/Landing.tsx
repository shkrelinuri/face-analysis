import { useEffect, useState } from 'react'
import { DEFINITIONS, FRONT_SHARE, GROUPS, VIEW_SHARE, SOURCES, type Group, type Measured, type View } from '../face/measure'
import { FREE_GROUPS, PRICE, accountsOn, paymentsOn } from '../account/account'
import { HeroFaces } from './HeroFaces'
import { Viewer, type Shown } from './Viewer'

type Props = { sample: Record<View, Shown> | null; measured: Measured[]; busy: boolean; onStart: () => void; onSample: () => void }

const SCORED = DEFINITIONS.filter((item) => item.norm).length
const TOUR: Record<View, string[]> = { front: ['eyeSpacing', 'jawWidth', 'neckToFace', 'mouthWidth', 'middleThird'], side: ['jawAngle', 'skullHeight', 'nasofrontal', 'behindEar', 'convexity'] }
const COVERS: Record<Group, string> = {
  proportions: 'Facial thirds, height to width, forehead width',
  eyes: 'Spacing, tilt, opening, brow height, pupil distance',
  nose: 'Width, length, projection, bridge line, tip angle',
  mouth: 'Width, fullness, lip balance, projection, E-line',
  jaw: 'Jaw width and angle, chin projection, neck width',
  profile: 'Convexity, face depth, midface and lower face height',
  head: 'Skull height, length and back, compared with the face',
}
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function Landing({ sample, measured, busy, onStart, onSample }: Props) {
  const [step, setStep] = useState(0)
  const [group, setGroup] = useState<Group>('head')
  const [pick, setPick] = useState<string | null>(null)
  useEffect(() => {
    if (still()) return undefined
    const timer = window.setInterval(() => setStep((value) => value + 1), 2800)
    return () => window.clearInterval(timer)
  }, [])
  const find = (id: string) => measured.find((item) => item.id === id)
  const tour = (view: View) => find(TOUR[view][step % TOUR[view].length])
  const inGroup = measured.filter((item) => item.group === group)
  const shown = inGroup.find((item) => item.id === pick) ?? inGroup[0]

  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <h1>Your face and skull, measured</h1>
          <p className="lead">Add a front and a side photo. FaceScore takes {DEFINITIONS.length} measurements, compares {SCORED} of them with published studies, and shows you what lifts your score and what lowers it.</p>
          <div className="row">
            <button type="button" className="primary big" onClick={onStart}>Measure my face</button>
            <button type="button" className="secondary big" disabled={busy} onClick={onSample}>{busy ? 'Opening the sample' : 'See a sample report'}</button>
          </div>
          <p className="promise">Your photos never leave your device.</p>
        </div>
        <div className="hero-faces">
          <div className="hero-notes">{(['front', 'side'] as const).map((view) => { const item = tour(view); return <p key={view}>{item && <><b>{item.label} {item.text}</b><span>average {item.average}</span></>}</p> })}</div>
          {sample && <HeroFaces sample={sample} active={{ front: tour('front'), side: tour('side') }} />}
        </div>
      </section>

      <section className="page how">
        <h2>How it works</h2>
        <ol>
          <li><h3>Add both photos</h3><p>One from the front, one exactly from the side. Upload them, paste them or use the camera.</p></li>
          <li><h3>Check the points</h3><p>The points are placed for you. Drag any that are off, and confirm the few that are hard to see.</p></li>
          <li><h3>Read your report</h3><p>Seven categories, every value with its average and its study, sorted by what matters most to your score.</p></li>
        </ol>
      </section>

      <section className="page covers" aria-labelledby="covers">
        <div>
          <h2 id="covers">What it measures</h2>
          <ul>
            {GROUPS.map(({ id, label }) => (
              <li key={id}>
                <button type="button" aria-pressed={id === group} onClick={() => { setGroup(id); setPick(null) }}><b>{label}</b><span>{COVERS[id]}</span><i>{DEFINITIONS.filter((item) => item.group === id).length}</i></button>
                {id === group && <div className="chips">{inGroup.map((item) => <button key={item.id} type="button" aria-pressed={item.id === shown?.id} onClick={() => setPick(item.id)}>{item.label}</button>)}</div>}
              </li>
            ))}
          </ul>
        </div>
        <figure>
          {sample && shown ? <Viewer photo={sample[shown.view]} view={shown.view} active={shown} group={inGroup.filter((item) => item.view === shown.view)} layers={new Set(['photo', 'lines'])} /> : <div className="viewer" />}
          <figcaption><b>{shown?.label}</b><span>{shown?.explain}</span></figcaption>
        </figure>
      </section>

      <section className="page price" id="price">
        <h2>{paymentsOn ? `Free to try, ${PRICE} for everything` : 'Everything is free right now'}</h2>
        {paymentsOn ? (
          <div className="plans">
            <div><h3>Free</h3><p>No account needed.</p><ul className="ticks"><li>Overall score and all seven category scores</li><li>{DEFINITIONS.filter((item) => FREE_GROUPS.includes(item.group)).length} measurements of proportions, eyes and brows</li><li>Three things that lift your score and three that lower it</li></ul><button type="button" className="secondary" onClick={onStart}>Measure my face</button></div>
            <div className="best"><h3>Full report, {PRICE} once</h3><p>One payment, no subscription.</p><ul className="ticks"><li>All {DEFINITIONS.length} measurements</li><li>Everything that lifts and lowers your score</li><li>Saved results to compare over time</li></ul><button type="button" className="primary" onClick={onStart}>Start with your photos</button></div>
          </div>
        ) : (
          <>
            <p className="lead">All {DEFINITIONS.length} measurements, with no account and no card.{accountsOn && ' Sign in with Google only if you want to save your results and follow your progress.'}</p>
            <div className="row"><button type="button" className="primary big" onClick={onStart}>Measure my face</button></div>
          </>
        )}
      </section>

      <section className="page method" id="method">
        <h2>How it scores</h2>
        <div className="columns">
          <div>
            <p>Each measurement is compared with the average of a published study, counted in standard deviations. A value at the average gets 100, one deviation away gets 78, two get 37 and three get 11.</p>
            <p>Each photo gets its own score. Categories count the same inside a photo, however many measurements they have. The front score is {FRONT_SHARE.shape}% face shape, {FRONT_SHARE.skin}% skin and {FRONT_SHARE.hair}% hair. The side score is shape only. The overall score is {VIEW_SHARE.front}% front and {VIEW_SHARE.side}% side, because people mostly see a face from the front. Hair is read from both photos on the Norwood scale. If skin or hair can't be read, its share goes to the rest.</p>
            <h3>What the score can't tell you</h3>
            <p>Studies do find that faces closer to the average <a href="https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11828934/">tend to be rated as more attractive</a>. But no formula predicts how attractive one person is, and many attractive faces are far from average. The weights, and the skin and hair scales, were chosen for this app and don't come from a study.</p>
            <p>The studies used tools, 3D cameras, photos or X-rays, and some groups were small. Normal proportions also differ between populations, so a lower score can simply mean a different background, or a different camera. No background gets extra points or loses any.</p>
          </div>
          <div>
            <h3>Where the averages come from</h3>
            <ul className="sources">{Object.entries(SOURCES).map(([id, source]) => <li key={id}><a href={source.url}>{source.label}</a><span>used for {DEFINITIONS.filter((item) => item.source === id).length}</span></li>)}</ul>
            <h3 id="privacy">What happens to your photos</h3>
            <p>They are measured inside this page, by your own phone or computer. They are not uploaded, and closing the page clears them.{accountsOn && ' If you save a result to your account, only the numbers are stored.'}</p>
          </div>
        </div>
      </section>
    </>
  )
}
