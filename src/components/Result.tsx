import { useState } from 'react'
import { GROUPS, NORWOOD, SOURCES, type Group, type Measured, type Reference, type View } from '../face/measure'
import { APART, PILLARS, impacts, pull, type Extras, type Pillar, type Rating } from '../face/pillars'
import { FREE_GROUPS, PRICE, addCelebrity, paymentsOn, saveScan, type Account, type CelebrityText, type Report } from '../account/account'
import type { HairReading } from '../face/hair'
import type { SkinStats } from '../face/skin'
import { drawCard } from '../photo/card'
import { saveFile } from '../photo/photo'
import type { Credit } from './Commons'
import { Explore, grade, nameOf } from './Explore'
import { Halves } from './Halves'
import { HairPicker } from './HairPicker'
import { PillarRows, level } from './PillarRows'
import { Radar } from './Radar'
import { Viewer, type Shown } from './Viewer'

type Props = {
  rating: Rating
  measured: Measured[]
  extras: Extras
  report: Report
  photos: Record<View, Shown>
  asymmetry: number
  skin?: SkinStats
  hair: { seen: HairReading; stage: number | null; corrected: boolean }
  /** Undefined goes back to what the photos show. */
  onHair: (stage: number | null | undefined) => void
  reference: Reference
  onReference: (reference: Reference) => void
  onFix: (view: View, point: string) => void
  /** The name of a saved report that was opened again. */
  opened?: string
  /** Saved in the account already, also from before a refresh. */
  stored: boolean
  onStored: () => void
  /** Who took the photos, when they came from Wikimedia Commons. */
  credits: Partial<Record<View, Credit>>
  account: Account
  onPass: () => void
  onResults: () => void
  onCelebrities: () => void
}

const signed = (points: number) => `${points > 0 ? '+' : '\u2212'}${Math.abs(points).toFixed(2)}`
const percent = (value: number) => `${(value * 100).toFixed(1)}%`

/** Safe, ordinary things only. Bone does not change, and the report says so. */
const CHANGE: Record<Pillar, string> = {
  harmony: 'Harmony is mostly bone, so it does not really change. First make sure the photos are fair: 2 meters away, camera at eye level, head level. Then check the points of the values furthest from average.',
  features: 'This is the pillar you can change most. Gentle washing, sunscreen every day, and a doctor for acne that stays. A cut that suits your hairline helps, and hair loss is easiest to slow down early, so ask a doctor about it.',
  angularity: 'Jaw bone stays the same, but a stronger neck and good posture make the jaw look clearer. In the side photo, keep the chin level. A lowered chin hides the jaw line.',
  dimorphism: 'Brows, hair and a beard change how masculine or feminine a face reads, and so does a stronger neck. The bone under them stays the same.',
}

export function Result({ rating, measured, extras, report, photos, asymmetry, skin, hair, onHair, reference, onReference, onFix, opened, stored, onStored, credits, account, onPass, onResults, onCelebrities }: Props) {
  const [pillar, setPillar] = useState<Pillar>('harmony')
  const [group, setGroup] = useState<Group | 'all'>('all')
  const [start, setStart] = useState<string | undefined>()
  const [label, setLabel] = useState('')
  const [withPhotos, setWithPhotos] = useState(true)
  const [saving, setSaving] = useState(false)
  const saved = saving ? 'busy' : stored ? 'yes' : 'no'
  const [face, setFace] = useState<'photo' | 'eyes' | 'none'>('photo')
  const [message, setMessage] = useState('')

  const isLocked = (item: Measured) => !account.open && !FREE_GROUPS.includes(item.group)
  const effects = impacts(measured, reference, extras)
  const [lifts, lowers] = [effects.filter(({ points }) => points >= 0.005), effects.filter(({ points }) => points <= -0.005).reverse()]
  const effectOf = (item: Measured) => effects.find((effect) => effect.item.id === item.id)?.points
  const most = Math.max(...effects.map(({ points }) => Math.abs(points)), 0.01)
  const amount = account.open ? 5 : 3
  const waiting = measured.filter((item) => item.unsure)
  const weakest = PILLARS.filter(({ id }) => rating.pillars[id] !== undefined).sort((a, b) => rating.pillars[a.id]! - rating.pillars[b.id]!)[0]
  const about = PILLARS.find(({ id }) => id === pillar)!
  const items = pillar === 'harmony' ? measured.filter((item) => group === 'all' || item.group === group)
    : pillar === 'features' ? [] : measured.filter((item) => pull(pillar, item.id, item.z ?? 0, reference) !== undefined).sort((a, b) => (pillar === 'dimorphism' ? Math.abs(APART[b.id]) - Math.abs(APART[a.id]) : 0))

  const goTo = (next: Pillar, category: Group | 'all' = 'all', item?: string) => {
    setPillar(next)
    setGroup(category)
    setStart(item)
    window.requestAnimationFrame(() => document.getElementById('pillar')?.scrollIntoView({ block: 'start' }))
  }
  const show = (item: Measured) => { if (isLocked(item)) onPass(); else goTo('harmony', item.group, item.id) }
  const attempt = async (work: () => Promise<void>) => {
    setMessage('')
    try { await work() } catch (error) { if ((error as Error).name !== 'AbortError') setMessage((error as Error).message || 'That did not work. Try again.') }
  }
  const save = () => attempt(async () => {
    setSaving(true)
    try { await saveScan(rating, measured, extras, reference, label, withPhotos ? report : undefined); onStored() } finally { setSaving(false) }
  })

  const makeCard = () => {
    const { points, crop, url } = photos.front
    const { eyeOuterL: a, eyeOuterR: b } = points
    const width = Math.hypot(b.x - a.x, b.y - a.y)
    return drawCard({
      rating,
      photo: face === 'none' ? undefined : { url, crop },
      hideEyes: face === 'eyes' ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, width: width * 1.5, height: width * 0.36, angle: Math.atan2(b.y - a.y, b.x - a.x) } : undefined,
    })
  }
  const savePicture = () => attempt(async () => saveFile(await makeCard(), 'facescore.png'))
  const share = () => attempt(async () => navigator.share({ files: [new File([await makeCard()], 'facescore.png', { type: 'image/png' })] }))
  const saveTable = () => {
    const rows = [['Measurement', 'View', 'Category', 'Value', 'Average', 'Match with average, %', 'Source'], ...measured.filter((item) => !isLocked(item)).map((item) => [item.label, item.view, GROUPS.find(({ id }) => id === item.group)!.label, item.text, item.average ?? '', item.score ?? '', item.source ? SOURCES[item.source].label : ''])]
    saveFile(new Blob(['\ufeff', rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }), 'facescore.csv')
  }
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([], 'a.png', { type: 'image/png' })] })
  const compare = <label className="pick">Compare with <select value={reference} onChange={(event) => onReference(event.target.value as Reference)}><option value="male">men</option><option value="female">women</option></select></label>

  return (
    <div className="result">
      <section className="summary">
        <div className="pair">
          {(['front', 'side'] as const).map((view) => <Viewer key={view} photo={photos[view]} view={view} group={measured.filter((item) => item.view === view && item.score !== undefined && !isLocked(item))} layers={new Set(['photo', 'lines'])} />)}
        </div>
        <div className="total">
          <h1>{opened ?? 'Your overall score'}</h1>
          <p className="score"><strong>{rating.overall.toFixed(1)}</strong><span>out of 10</span></p>
          <p className="above">Higher than about {rating.above}% of people</p>
          <p className="made">5 is the average person. This is an estimate from published averages, not a vote on your looks.</p>
          <div className="views">
            {(['front', 'side'] as const).map((view) => <p key={view}><b>{rating.views[view]?.toFixed(1) ?? 'n/a'}</b><span>{view === 'front' ? 'Front' : 'Side'}<small>harmony</small></span></p>)}
          </div>
        </div>
        <div className="four">
          <h2>The four pillars</h2>
          <PillarRows pillars={rating.pillars} chosen={pillar} onChoose={(id) => goTo(id)} />
          <p className="key">The line on each bar is the average. A weak pillar pulls the overall score down more than a strong one lifts it.</p>
        </div>
      </section>

      {waiting.length > 0 && (
        <div className="waiting">
          <p>{waiting.length} {waiting.length === 1 ? 'measurement is' : 'measurements are'} not scored, because a point is hidden, not checked yet or looks misplaced.</p>
          {[...new Set(waiting.map((item) => item.unsure!))].map((id) => <button key={id} type="button" className="secondary" onClick={() => onFix(waiting.find((item) => item.unsure === id)!.view, id)}>Check the {nameOf(id)}</button>)}
        </div>
      )}

      <section className="effects">
        {([['What lifts your score', lifts], ['What lowers your score', lowers]] as const).map(([title, list]) => (
          <div key={title}>
            <h2>{title}</h2>
            <ul>
              {list.slice(0, amount).map(({ item, points }) => (
                <li key={item.id}>
                  <button type="button" onClick={() => show(item)}>
                    <span className="name">{item.label}</span>
                    <span className="weight" aria-hidden="true"><i className={points > 0 ? 'good' : 'poor'} style={{ width: `${(Math.abs(points) / most) * 100}%` }} /></span>
                    <b>{signed(points)}</b>
                    <small>{isLocked(item) ? 'In the full report' : `${item.text}, average ${item.average}`}</small>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {weakest && <div className="weakest"><h2>Start with {weakest.label.toLowerCase()}, {rating.pillars[weakest.id]!.toFixed(1)}</h2><p>It is your lowest pillar, so it holds the overall score back most. {CHANGE[weakest.id]}</p></div>}
      </section>

      {!account.open && (
        <section className="offer">
          <div><h2>See all {measured.length} measurements</h2><p>Nose, mouth, jaw, profile and skull, plus saved reports. {PRICE} once, no subscription.</p></div>
          <button type="button" className="primary big" onClick={onPass}>Open the full report</button>
        </section>
      )}

      <section className="pillar" id="pillar">
        <div className="tabs pillar-tabs" role="group" aria-label="Pillar">
          {PILLARS.map(({ id, label: name }) => <button key={id} type="button" aria-pressed={pillar === id} onClick={() => { setPillar(id); setGroup('all'); setStart(undefined) }}>{name}{rating.pillars[id] !== undefined && <b className={level(rating.pillars[id])}>{rating.pillars[id].toFixed(1)}</b>}</button>)}
        </div>
        <div className="pillar-head">
          <div><h2>{about.label}</h2><p>{about.explain}</p>{pillar !== weakest?.id && <p>{CHANGE[pillar]}</p>}</div>
          {pillar === 'harmony' && <Radar groups={rating.groups} chosen={group === 'all' ? undefined : group} onChoose={(id) => { setGroup(id); setStart(undefined) }} />}
        </div>

        {pillar === 'harmony' && (
          <div className="tabs" role="group" aria-label="Category">
            {([['all', 'All'], ...GROUPS.map(({ id, label: name }) => [id, name])] as [Group | 'all', string][]).map(([id, name]) => {
              const score = id === 'all' ? undefined : rating.groups[id]
              return <button key={id} type="button" aria-pressed={group === id} onClick={() => { setGroup(id); setStart(undefined) }}>{name}{score !== undefined && <b className={grade(score)}>{score}%</b>}</button>
            })}
          </div>
        )}
        {pillar !== 'features' && <Explore key={pillar + group + start} pillar={pillar} items={items} photos={photos} reference={reference} start={start} locked={isLocked} effect={effectOf} onPass={onPass} onFix={onFix}>{compare}</Explore>}

        {pillar === 'features' && (
          <>
            <div className="features">
              <section>
                <h3>Skin <b>{rating.features.skin?.toFixed(1) ?? 'n/a'}</b></h3>
                {skin ? (
                  <dl>
                    <div><dt>Skin with marks</dt><dd>{percent(skin.marks)}</dd></div>
                    <div><dt>Dark spots</dt><dd>{percent(skin.dark)}</dd></div>
                    <div><dt>Red spots</dt><dd>{percent(skin.red)}</dd></div>
                    <div><dt>Marks on the forehead</dt><dd>{percent(skin.forehead)}</dd></div>
                    <div><dt>Marks on the cheeks</dt><dd>{percent(skin.cheeks)}</dd></div>
                    <div><dt>Under the eyes</dt><dd>{Math.abs(skin.underEyes) < 0.03 ? 'Same as the cheeks' : `${Math.round(Math.abs(skin.underEyes) * 100)}% ${skin.underEyes > 0 ? 'darker' : 'lighter'}`}</dd></div>
                  </dl>
                ) : <p>Not scored, because the face in the front photo is too small or too blurry.</p>}
                <p className="small">Only Skin with marks is scored. Skin tone does not matter, but light, makeup and camera filters do. Many phones smooth the skin by themselves. This is not a medical check.</p>
              </section>
              {reference === 'male' && (
                <section>
                  <h3>Hair <b>{rating.features.hair?.toFixed(1) ?? 'n/a'}</b></h3>
                  <p>{hair.stage === null ? 'Not scored.' : `Norwood ${NORWOOD[hair.stage].stage}, ${NORWOOD[hair.stage].label.toLowerCase()}.`} {hair.corrected ? 'You chose this stage.' : hair.seen.note}</p>
                  <dl>
                    {hair.seen.recession !== undefined && <div><dt>Temples compared with the middle</dt><dd>{Math.abs(hair.seen.recession) < 0.015 ? 'Same height' : `${Math.round(Math.abs(hair.seen.recession) * 100)}% ${hair.seen.recession > 0 ? 'further back' : 'lower'}`}</dd></div>}
                    {hair.seen.top !== undefined && <div><dt>Hair on the top</dt><dd>{Math.round(hair.seen.top * 100)}%</dd></div>}
                    {hair.seen.back !== undefined && <div><dt>Hair from crown to back</dt><dd>{Math.round(hair.seen.back * 100)}%</dd></div>}
                  </dl>
                  <details><summary>Not right? Correct it</summary><HairPicker value={hair.stage} onChange={onHair} />{hair.corrected && <button type="button" className="text" onClick={() => onHair(undefined)}>Use what the photos show</button>}</details>
                  <p className="small">An estimate from two photos, not a diagnosis.</p>
                </section>
              )}
              <section>
                <h3>Symmetry <b>{rating.features.symmetry?.toFixed(1) ?? 'n/a'}</b></h3>
                <dl><div><dt>Left-right difference</dt><dd>{asymmetry.toFixed(1)}%</dd></div></dl>
                <p className="small">Everyone has some. A turned head adds to it, so look straight into the camera.</p>
              </section>
            </div>
            <Halves photo={photos.front} asymmetry={asymmetry} />
          </>
        )}
      </section>

      <section className="save">
        {!opened && (account.ready || account.user) && (
          <div className="keep">
            <h2>Save this report</h2>
            {account.canSave ? (
              <>
                <div className="choices" role="radiogroup" aria-label="What to save">
                  <label><input type="radio" name="keep" checked={withPhotos} disabled={saved !== 'no'} onChange={() => setWithPhotos(true)} /><span><b>Full report with both photos</b>Open it again any time. The photos are uploaded to a private place in your account and stay there until you delete them.</span></label>
                  <label><input type="radio" name="keep" checked={!withPhotos} disabled={saved !== 'no'} onChange={() => setWithPhotos(false)} /><span><b>Numbers only</b>For following your progress. No photo leaves your device.</span></label>
                </div>
                <div className="row">
                  <label className="pick">Name <input type="text" maxLength={60} value={label} placeholder="Before haircut" onChange={(event) => setLabel(event.target.value)} /></label>
                  <button type="button" className="primary" disabled={saved !== 'no'} onClick={save}>{saved === 'yes' ? 'Saved to my reports' : saved === 'busy' ? 'Saving' : 'Save to my reports'}</button>
                  {saved === 'yes' && <button type="button" className="secondary" onClick={onResults}>See my reports</button>}
                </div>
              </>
            ) : paymentsOn ? <p>With the full report you can also save it and compare over time.</p> : (
              <div className="row">
                <button type="button" className="primary" onClick={() => attempt(account.signIn)}>Sign in with Google to save</button>
                <p className="small">Free. You choose if the photos are saved too.</p>
              </div>
            )}
          </div>
        )}
        <div>
          <h2>Download or share</h2>
          <fieldset className="segment">
            <legend>On the picture, show</legend>
            {([['photo', 'the photo'], ['eyes', 'the photo with eyes covered'], ['none', 'no photo']] as const).map(([id, name]) => <label key={id}><input type="radio" name="face" checked={face === id} onChange={() => setFace(id)} />{name}</label>)}
          </fieldset>
          <div className="row">
            <button type="button" className="secondary" onClick={savePicture}>Save picture</button>
            {canShare && <button type="button" className="secondary" onClick={share}>Share picture</button>}
            <button type="button" className="secondary" onClick={() => window.print()}>Print or save as PDF</button>
            <button type="button" className="secondary" onClick={saveTable}>Save numbers for Excel</button>
          </div>
        </div>
        {message && <p className="notice" role="alert">{message}</p>}
      </section>

      {account.owner && <AddCelebrity credits={credits} onAdd={async (text) => { await addCelebrity(text, measured, extras, reference, { front: photos.front, side: photos.side }); onCelebrities() }} />}
    </div>
  )
}

/** Only the owner of the site sees this. */
function AddCelebrity({ credits, onAdd }: { credits: Partial<Record<View, Credit>>; onAdd: (text: CelebrityText) => Promise<void> }) {
  const [text, setText] = useState<CelebrityText>({ name: '', known_for: '', front_credit: credits.front?.text ?? '', side_credit: credits.side?.text ?? '', source: [...new Set([credits.front?.page, credits.side?.page].filter(Boolean))].join(' ') })
  const [allowed, setAllowed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const field = (id: keyof CelebrityText, label: string, placeholder: string, max: number, need = true) => (
    <label>{label}<input type="text" required={need} maxLength={max} placeholder={placeholder} value={text[id]} onChange={(event) => setText({ ...text, [id]: event.target.value })} /></label>
  )
  return (
    <form className="add-star" onSubmit={async (event) => {
      event.preventDefault()
      setBusy(true)
      setProblem('')
      try { await onAdd(text) } catch (error) { setProblem((error as Error).message) }
      setBusy(false)
    }}>
      <h2>Add this face to Celebs</h2>
      <p>Only you see this, because you run the site. Both photos and the scores become public.</p>
      <div className="fields">
        {field('name', 'Name', 'Full name', 80)}
        {field('known_for', 'Known for', 'Actor, singer, athlete', 160, false)}
        {field('front_credit', 'Front photo by, and its license', 'Jane Doe, CC BY 4.0', 200)}
        {field('side_credit', 'Side photo by, and its license', 'John Roe, CC BY-SA 4.0', 200)}
        {field('source', 'Link to where the photos are from', 'https://commons.wikimedia.org/...', 400, false)}
      </div>
      <label className="tick-row"><input type="checkbox" checked={allowed} onChange={(event) => setAllowed(event.target.checked)} />This is a public figure who is 18 or older, and the license lets me publish both photos.</label>
      <button type="submit" className="primary" disabled={!allowed || busy}>{busy ? 'Adding' : 'Publish'}</button>
      {problem && <p className="notice" role="alert">{problem}</p>}
    </form>
  )
}
