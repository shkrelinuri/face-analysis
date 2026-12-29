import { useEffect, useState } from 'react'
import { DEFINITIONS, GROUPS, type Group, type Measured, type Reference, type View } from '../face/measure'
import { PILLARS, SHARES, together, type Pillar } from '../face/pillars'
import { FREE_GROUPS, PRICE, accountsOn, paymentsOn, type Celebrity } from '../account/account'
import { HeroFaces } from './HeroFaces'
import { Viewer, type Shown } from './Viewer'

type Props = { samples: Record<Reference, Record<View, Shown> & { measured: Measured[] }> | null; stars: Celebrity[]; onStart: () => void; onMethod: () => void; onStars: (id?: string) => void }

const SCORED = DEFINITIONS.filter((item) => item.norm).length
const TOUR: Record<View, string[]> = { front: ['eyeSpacing', 'jawWidth', 'neckWidth', 'mouthWidth', 'middleThird'], side: ['jawAngle', 'skullHeight', 'nasofrontal', 'behindEar', 'convexity'] }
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

export function Landing({ samples, stars, onStart, onMethod, onStars }: Props) {
  const [who, setWho] = useState<Reference>('male')
  const [step, setStep] = useState(0)
  const [group, setGroup] = useState<Group>('head')
  const [pick, setPick] = useState<string | null>(null)
  useEffect(() => {
    if (still()) return undefined
    const timer = window.setInterval(() => setStep((value) => value + 1), 2800)
    return () => window.clearInterval(timer)
  }, [])
  const sample = samples?.[who]
  const measured = sample?.measured ?? []
  const tour = (view: View) => {
    // Some skull values have no average for women.
    const stops = TOUR[view].flatMap((id) => measured.find((item) => item.id === id && item.average) ?? [])
    return stops[step % stops.length]
  }
  const inGroup = measured.filter((item) => item.group === group)
  const shown = inGroup.find((item) => item.id === pick) ?? inGroup[0]
  const best = [...stars].sort((a, b) => b.rating.overall - a.rating.overall).slice(0, 4)

  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <h1>Your face and skull, measured</h1>
          <p className="lead">Add a front and a side photo. You get one score out of 10, four pillars behind it, and {DEFINITIONS.length} measurements that show exactly why.</p>
          <div className="row">
            <button type="button" className="primary big" onClick={onStart}>Measure my face</button>
            <button type="button" className="secondary big" onClick={() => document.getElementById('pillars')?.scrollIntoView()}>See the four pillars</button>
          </div>
          <p className="promise">No account needed. Without one, your photos never leave your device.</p>
        </div>
        <div className="hero-faces">
          <div className="segment who" role="group" aria-label="Example face">{([['male', 'Man'], ['female', 'Woman']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={who === value} onClick={() => setWho(value)}>{label}</button>)}</div>
          <div className="hero-notes">{(['front', 'side'] as const).map((view) => { const item = tour(view); return <p key={view}>{item && <><b>{item.label} {item.text}</b><span>average {item.average}</span></>}</p> })}</div>
          {samples && <HeroFaces faces={samples} who={who} active={{ front: tour('front'), side: tour('side') }} />}
        </div>
      </section>

      <Pillars reference={who} onMethod={onMethod} />

      {best.length > 0 && (
        <section className="page">
          <div className="head-row"><h2>Celebs, measured</h2><button type="button" className="secondary" onClick={() => onStars()}>See all {stars.length}</button></div>
          <ul className="star-grid">{best.map((star) => <li key={star.id}><button type="button" onClick={() => onStars(star.id)}><img src={star.photo.cover} alt="" loading="lazy" /><span><b>{star.name}</b><small>{star.known_for}</small></span><strong>{star.rating.overall.toFixed(1)}</strong></button></li>)}</ul>
        </section>
      )}

      <section className="page covers" aria-labelledby="covers">
        <div>
          <h2 id="covers">{DEFINITIONS.length} measurements, {SCORED} compared with real faces</h2>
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

      <section className="page how">
        <h2>How it works</h2>
        <ol>
          <li><h3>Add both photos</h3><p>One from the front, one exactly from the side. Upload them, paste them or use the camera.</p></li>
          <li><h3>Check the points</h3><p>The points are placed for you. Drag any that are off, and confirm the few that are hard to see.</p></li>
          <li><h3>Read and keep your report</h3><p>See what lifts and lowers your score. {accountsOn ? 'Sign in and every report is saved to your profile, so you can open it again and follow your progress.' : 'Save it as a picture or a PDF.'}</p></li>
        </ol>
      </section>

      <section className="page price" id="price">
        <h2>{paymentsOn ? `Free to try, ${PRICE} for everything` : 'Everything is free right now'}</h2>
        {paymentsOn ? (
          <div className="plans">
            <div><h3>Free</h3><p>No account needed.</p><ul className="ticks"><li>Overall score and all four pillar scores</li><li>{DEFINITIONS.filter((item) => FREE_GROUPS.includes(item.group)).length} measurements of proportions, eyes and brows</li><li>Three things that lift your score and three that lower it</li></ul><button type="button" className="secondary" onClick={onStart}>Measure my face</button></div>
            <div className="best"><h3>Full report, {PRICE} once</h3><p>One payment, no subscription.</p><ul className="ticks"><li>All {DEFINITIONS.length} measurements</li><li>Everything that lifts and lowers your score</li><li>Saved reports with photos, to compare over time</li></ul><button type="button" className="primary" onClick={onStart}>Start with your photos</button></div>
          </div>
        ) : (
          <>
            <p className="lead">All {DEFINITIONS.length} measurements, with no card.{accountsOn && ' You only need an account to save reports.'}</p>
            <div className="row"><button type="button" className="primary big" onClick={onStart}>Measure my face</button><button type="button" className="secondary big" onClick={onMethod}>Read how it scores</button></div>
          </>
        )}
      </section>
    </>
  )
}

/** The pillars as slabs as wide as their weight, and four sliders to feel how a weak one pulls. */
function Pillars({ reference, onMethod }: { reference: Reference; onMethod: () => void }) {
  const [values, setValues] = useState<Record<Pillar, number>>({ harmony: 6.5, features: 6.5, angularity: 6.5, dimorphism: 6.5 })
  const shares = SHARES[reference]
  const plain = PILLARS.reduce((sum, { id }) => sum + (values[id] * shares[id]) / 100, 0)
  const overall = together(values, reference)
  return (
    <section className="page pillars" id="pillars">
      <h2>Four pillars, one score</h2>
      <p className="lead">Each pillar goes from 0 to 10, and 5 is the average person. 98 of 100 people are between 1.5 and 8.5, and the closer to 10, the rarer. Harmony has the best support in research, so it weighs most. For women typical features count more than for men, because ratings of real faces show that too.</p>
      <ol className="slabs">{PILLARS.map(({ id, label, short }) => <li key={id} style={{ flexGrow: Math.max(shares[id], 14) }}><strong>{shares[id]}%</strong><b>{label}</b><span>{short}</span></li>)}</ol>
      <div className="try">
        <div>
          <h3>Try it: good at everything is rare</h3>
          <p>Many people are above average in one pillar. Few are in all four at once, so the overall score rises above the plain average when they come together.</p>
          <button type="button" className="text" onClick={onMethod}>Read how each pillar is scored</button>
        </div>
        <div className="sliders">{PILLARS.map(({ id, label }) => <label key={id}><span>{label}</span><input type="range" min="1" max="10" step="0.5" value={values[id]} onChange={(event) => setValues({ ...values, [id]: Number(event.target.value) })} /><b>{values[id].toFixed(1)}</b></label>)}</div>
        <p className="try-score"><strong>{overall.toFixed(1)}</strong><span>overall</span><small>A plain average would say {plain.toFixed(1)}</small></p>
      </div>
    </section>
  )
}
