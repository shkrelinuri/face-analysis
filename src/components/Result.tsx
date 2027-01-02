import { useState } from 'react'
import { GROUPS, NORWOOD, SOURCES, type Group, type Measured, type Point, type Reference, type View } from '../face/measure'
import { AREAS, EDGES, PILLARS, VIEW_SHARE, impacts, pull, rateSaved, standing, type Doubt, type Extras, type Pillar, type Rating } from '../face/pillars'
import { wholePoint } from '../face/points'
import { FREE_GROUPS, PRICE, accountsOn, addCelebrity, addWithCover, updateCelebrity, sendCelebrity, type Account, type Celebrity, type CelebrityText, type Report } from '../account/account'
import { Compare, ofStar } from '../account/Compare'
import { BACKGROUNDS, type Background } from '../face/averages'
import type { Body } from '../face/body'
import type { HairReading } from '../face/hair'
import type { SkinStats } from '../face/skin'
import { drawCard } from '../photo/card'
import { saveFile } from '../photo/photo'
import type { Credit } from './Commons'
import { Explore, grade, nameOf } from './Explore'
import { BodyBox } from './BodyBox'
import { Halves } from './Halves'
import { HairPicker } from './HairPicker'
import { KeepBar, type Keep } from './KeepBar'
import { PillarRows, level } from './PillarRows'
import { Radar } from './Radar'
import { AddCelebrity, SuggestCelebrity } from './StarForms'
import { Viewer, type Shown } from './Viewer'

type Props = {
  rating: Rating
  measured: Measured[]
  extras: Extras
  photos: Record<View, Shown>
  asymmetry: number
  skin?: SkinStats
  hair: { seen: HairReading; stage: number | null; corrected: boolean }
  /** Undefined goes back to what the photos show. */
  onHair: (stage: number | null | undefined) => void
  reference: Reference
  onReference: (reference: Reference) => void
  background?: Background
  onBackground: (background: Background | undefined) => void
  doubts: Doubt[]
  onFix: (view: View, point: string) => void
  /** Moves a point without leaving the report. */
  onMove: (view: View, id: string, point: Point) => void
  onReset: (view: View) => void
  /** The name of a saved report that was opened again. */
  opened?: string
  keep: Keep
  report: Report
  body: Body
  onBody: (body: Body) => void
  stars: Celebrity[]
  /** What a visitor filled in, when the owner checks their report. */
  sent?: Pick<CelebrityText, 'name' | 'known_for'>
  /** Who took the photos, when they came from Wikimedia Commons. */
  credits: Partial<Record<View, Credit>>
  account: Account
  onPass: () => void
  onProfile: (tab?: string) => void
  onCelebrities: (id?: string) => void
}

/** The order of the parts in dimorphism and angularity. */
const areaOf = (id: string) => AREAS.findIndex(({ from }) => from.includes(id))
const edgeOf = (id: string) => EDGES.findIndex(({ from }) => from[id])
const signed = (points: number) => `${points > 0 ? '+' : '\u2212'}${Math.abs(points).toFixed(2)}`
const percent = (value: number) => `${(value * 100).toFixed(1)}%`

/** Safe, ordinary things only. Bone does not change, and the report says so. */
const CHANGE: Record<Pillar, string> = {
  harmony: 'Harmony is mostly bone, so it does not really change. First make sure the photos are fair: 2 meters away, camera at eye level, head level. Then check the points of the values furthest from average.',
  features: 'This is the pillar you can change most. Gentle washing, sunscreen every day, and a doctor for acne that stays. A cut that suits your hairline helps, and hair loss is easiest to slow down early, so ask a doctor about it.',
  angularity: 'Jaw bone stays the same, but a stronger neck and good posture make the jaw look clearer. In the side photo, keep the chin level. A lowered chin hides the jaw line.',
  dimorphism: 'Brows, hair and a beard change how masculine or feminine a face reads, and so does a stronger neck. The bone under them stays the same.',
}

export function Result({ rating, measured, extras, photos, asymmetry, skin, hair, onHair, reference, onReference, background, onBackground, doubts, onFix, onMove, onReset, opened, keep, report, body, onBody, stars, sent, credits, account, onPass, onProfile, onCelebrities }: Props) {
  const [pillar, setPillar] = useState<Pillar>('harmony')
  const [group, setGroup] = useState<Group | 'all'>('all')
  const [start, setStart] = useState<string | undefined>()
  const [look, setLook] = useState<View>('front')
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
  const inPillar = pillar === 'harmony' ? measured
    : pillar === 'features' ? [] : measured.filter((item) => pull(pillar, item.id, item.z ?? 0, reference) !== undefined).sort((a, b) => (pillar === 'dimorphism' ? areaOf(a.id) - areaOf(b.id) : edgeOf(a.id) - edgeOf(b.id)))

  // Front and side are looked at one at a time, each with its own photo, numbers and lines.
  const views = (['front', 'side'] as const).filter((id) => inPillar.some((item) => item.view === id))
  const view = views.includes(look) ? look : views[0] ?? 'front'
  const inView = inPillar.filter((item) => item.view === view)
  const items = inView.filter((item) => pillar !== 'harmony' || group === 'all' || item.group === group)
  const chooseView = (next: View) => { setLook(next); setStart(undefined); if (!measured.some((item) => item.view === next && item.group === group)) setGroup('all') }
  const openView = (next: View) => { chooseView(next); goTo('harmony', 'all', undefined, 'views') }

  const goTo = (next: Pillar, category: Group | 'all' = 'all', item?: string, place = 'pillar') => {
    const from = measured.find(({ id }) => id === item)?.view
    if (from) setLook(from)
    setPillar(next)
    setGroup(category)
    setStart(item)
    window.requestAnimationFrame(() => document.getElementById(place)?.scrollIntoView({ block: 'start' }))
  }
  const plain = Object.fromEntries(measured.filter((item) => !item.unsure).map((item) => [item.id, item.value]))
  // What someone can do something about comes before what they can't.
  const improve = (
    <section className="improve">
      <h2>What you can improve first</h2>
      <ul>
        {(rating.features.skin ?? 9) < 6.5 && <li><b>Skin, {rating.features.skin!.toFixed(1)}</b>Gentle washing and sunscreen every day. For acne that stays, a doctor helps more than any cream from the shop.</li>}
        {(rating.features.hair ?? 9) < 5 && <li><b>Hair, {rating.features.hair!.toFixed(1)}</b>A shorter cut makes a thin hairline stand out less. Hair loss is easiest to slow down early, so ask a doctor about it.</li>}
        <li><b>The photos</b>2 meters away, camera at eye level, chin level, light from a window. This alone can move a score by half a point or more.</li>
        <li><b>Neck and posture</b>A stronger neck and a straight back make the jaw look clearer. Bone stays as it is.</li>
      </ul>
    </section>
  )
  const show = (item: Measured) => { if (isLocked(item)) onPass(); else goTo('harmony', item.group, item.id) }
  const attempt = async (work: () => Promise<void>) => {
    setMessage('')
    try { await work() } catch (error) { if ((error as Error).name !== 'AbortError') setMessage((error as Error).message || 'That did not work. Try again.') }
  }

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
  const origin = <label className="pick">Background <select value={background ?? ''} onChange={(event) => onBackground((event.target.value || undefined) as Background | undefined)}><option value="">not set, the same for everyone</option>{BACKGROUNDS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</select></label>

  return (
    <div className="result">
      <section className="summary">
        <div className="pair">
          {(['front', 'side'] as const).map((id) => <button key={id} type="button" aria-label={`Open the ${id} measurements`} onClick={() => openView(id)}><Viewer photo={photos[id]} view={id} group={measured.filter((item) => item.view === id && item.score !== undefined && !isLocked(item))} layers={new Set(['photo', 'lines'])} /></button>)}
        </div>
        <div className="total">
          <h1>{opened ?? 'Your overall score'}</h1>
          <p className="score"><strong>{rating.overall.toFixed(1)}</strong><span>out of 10</span></p>
          <p className="above">{standing(rating)}</p>
          <p className="made">5 is the average person, and every point further away from it is rarer. This is an estimate from the proportions of real faces, not a vote on your looks.</p>
          <div className="views">
            {(['front', 'side'] as const).map((id) => <button key={id} type="button" onClick={() => openView(id)}><b>{rating.views[id]?.toFixed(1) ?? 'n/a'}</b><span>{id === 'front' ? 'Front' : 'Side'}<small>harmony</small></span></button>)}
          </div>
          <p className="small">Tap a photo or a number to see that side with its lines, or to move its points.</p>
        </div>
        <div className="four">
          <h2>The four pillars</h2>
          <PillarRows pillars={rating.pillars} ahead={rating.ahead} reference={reference} chosen={pillar} onChoose={(id) => goTo(id)} />
          <p className="key">The line on each bar is the average. The overall score is the average of the four, by how much each one counts.</p>
        </div>
      </section>

      <KeepBar keep={keep} account={account} onProfile={onProfile} />

      {doubts.map((item) => ('turned' in item
        ? <div key="turned" className="waiting"><p><b>The side photo may be turned a little.</b> The nose looks unusually short, which happens when the head is not fully sideways. The side counts less in this score. A photo at exactly 90 degrees works best.</p></div>
        : <div key={item.view} className="waiting"><p><b>One point changes several values.</b> If the {wholePoint(item.point, item.view).name} is in the wrong place, moving it will change your score. The score already counts it only once.</p><button type="button" className="secondary" onClick={() => onFix(item.view, wholePoint(item.point, item.view).id)}>Check the {wholePoint(item.point, item.view).name}</button></div>))}
      {rating.overall < 5 && improve}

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
        {weakest && rating.overall >= 5 && <div className="weakest"><h2>Start with {weakest.label.toLowerCase()}, {rating.pillars[weakest.id]!.toFixed(1)}</h2><p>It is your lowest pillar. {CHANGE[weakest.id]}</p></div>}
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
          {pillar === 'harmony' && <Radar groups={rating.groups} chosen={group === 'all' ? undefined : group} onChoose={(id) => { setGroup(id); setStart(undefined); if (!measured.some((item) => item.view === view && item.group === id)) setLook(view === 'front' ? 'side' : 'front') }} />}
        </div>

        {pillar === 'harmony' && (
          <div id="views" className="view-tabs" role="group" aria-label="Photo">
            {(['front', 'side'] as const).map((id) => <button key={id} type="button" aria-pressed={view === id} onClick={() => chooseView(id)}><b>{rating.views[id]?.toFixed(1) ?? 'n/a'}</b><span>{id === 'front' ? 'Front' : 'Side'}<small>counts {VIEW_SHARE[id]}%</small></span></button>)}
          </div>
        )}
        {pillar === 'harmony' && (
          <div className="tabs" role="group" aria-label="Category">
            {([['all', 'All'], ...GROUPS.filter(({ id }) => inView.some((item) => item.group === id)).map(({ id, label: name }) => [id, name])] as [Group | 'all', string][]).map(([id, name]) => {
              const score = id === 'all' ? undefined : rating.parts[view][id]
              return <button key={id} type="button" aria-pressed={group === id} onClick={() => { setGroup(id); setStart(undefined) }}>{name}{score !== undefined && <b className={grade(score)}>{score}%</b>}</button>
            })}
          </div>
        )}
        {(pillar === 'dimorphism' || pillar === 'angularity') && <ul className="areas">{(pillar === 'dimorphism' ? AREAS.map((area) => ({ ...area, score: rating.areas[area.id] })) : EDGES.map((edge) => ({ ...edge, score: rating.edges[edge.id] }))).flatMap(({ id, label: name, share, score }) => (score === undefined ? [] : [<li key={id}><span>{name}<small>counts {share}</small></span><b className={`mark ${level(score)}`}>{score.toFixed(1)}</b></li>]))}</ul>}
        {pillar !== 'features' && <Explore key={pillar + start} pillar={pillar} items={items} view={view} views={views} onView={chooseView} onMove={onMove} onReset={onReset}
          scores={[['Overall', rating.overall], pillar === 'harmony' ? [`${view === 'front' ? 'Front' : 'Side'} harmony`, rating.views[view]] : [about.label, rating.pillars[pillar]]]} photos={photos} reference={reference} start={start} locked={isLocked} effect={effectOf} onPass={onPass} onFix={onFix}>{compare}{origin}</Explore>}

        {pillar === 'features' && (
          <>
            <div className="features">
              <section>
                <h3>Skin <b>{rating.features.skin?.toFixed(1) ?? 'n/a'}</b></h3>
                {skin ? (
                  <dl>
                    <div><dt>Skin with spots</dt><dd>{percent(skin.marks)}</dd></div>
                    <div><dt>Dark spots</dt><dd>{percent(skin.dark)}</dd></div>
                    <div><dt>Red spots</dt><dd>{percent(skin.red)}</dd></div>
                    <div><dt>Spots on the forehead</dt><dd>{percent(skin.forehead)}</dd></div>
                    <div><dt>Spots on the cheeks</dt><dd>{percent(skin.cheeks)}</dd></div>
                    <div><dt>Under the eyes, not scored</dt><dd>{Math.abs(skin.underEyes) < 0.03 ? 'Same as the cheeks' : `${Math.round(Math.abs(skin.underEyes) * 100)}% ${skin.underEyes > 0 ? 'darker' : 'lighter'}`}</dd></div>
                  </dl>
                ) : <p>Not scored, because the face in the front photo is too small or too blurry.</p>}
                <p className="small">The score is how even the skin is, compared with the shading of the same face, so the quality of the photo changes it only a little. The spots above are only shown, because light and sharpness change how many are seen. Makeup and camera filters still make a difference. Many phones smooth the skin by themselves. This is not a medical check.</p>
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

      <BodyBox key={opened ?? ''} face={rating.overall} body={body} reference={reference} onChange={onBody} />
      {stars.length > 0 && <Compare title="Compare with a celeb" fixed={{ id: 'this', name: sent?.name ?? (keep.label || 'This report'), kind: 'report', reference, rating: rateSaved(plain, reference, extras), readings: plain, body }} items={stars.map(ofStar)} />}

      <section className="save">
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

      {account.owner
        ? <AddCelebrity
            credits={credits}
            stars={stars}
            sent={sent}
            onAdd={async (text) => { await addCelebrity(text, measured, extras, body, reference, { front: photos.front, side: photos.side }); onCelebrities() }}
            onAddWithCover={async (text, blob, credit) => { await addWithCover(text, measured, extras, body, reference, { blob, credit }); onCelebrities() }}
            onUpdate={async (id) => { await updateCelebrity(id, measured, extras, body, reference); onCelebrities(id) }}
          />
        : accountsOn && account.open && <SuggestCelebrity onSend={(text, cover, trap) => sendCelebrity(text, measured, extras, body, report, cover, trap)} />}
    </div>
  )
}
