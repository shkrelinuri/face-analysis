import { useState } from 'react'
import { CROATIA, GROUPS, NORWOOD, SOURCES, VIEW_SHARE, impacts, type Group, type Measured, type Rating, type Reference, type View } from '../face/measure'
import { FREE_GROUPS, PRICE, paymentsOn, saveScan, type Account } from '../account/account'
import { FRONT_POINTS, SIDE_POINTS } from '../face/points'
import type { HairReading } from '../face/hair'
import type { SkinStats } from '../face/skin'
import { drawCard } from '../photo/card'
import { saveFile } from '../photo/photo'
import { Halves } from './Halves'
import { HairPicker } from './HairPicker'
import { Radar } from './Radar'
import { Viewer, type Shown } from './Viewer'

type Props = {
  rating: Rating
  measured: Measured[]
  photos: Record<View, Shown>
  asymmetry: number
  skin?: SkinStats
  hair: { seen: HairReading; stage: number | null; corrected: boolean }
  /** Undefined goes back to what the photos show. */
  onHair: (stage: number | null | undefined) => void
  reference: Reference
  onReference: (reference: Reference) => void
  onFix: (view: View, point: string) => void
  sample: boolean
  account: Account
  onPass: () => void
  onResults: () => void
}
type Tab = Group | 'all' | 'skin'
type Order = 'body' | 'far' | 'near'

export const grade = (score: number) => (score >= 75 ? 'good' : score >= 40 ? 'fair' : 'poor')
const signed = (points: number) => `${points > 0 ? '+' : '\u2212'}${Math.abs(points).toFixed(1)}`
const percent = (value: number) => `${(value * 100).toFixed(1)}%`
const nameOf = (id: string) => [...FRONT_POINTS, ...SIDE_POINTS].find((item) => item.id === id)!.label.toLowerCase()

function verdict(z: number) {
  const size = Math.abs(z)
  return size < 0.5 ? 'About average' : `${size < 1 ? 'A little' : size < 2 ? 'Clearly' : 'Far'} ${z > 0 ? 'above' : 'below'} average`
}

/** Bell-shaped range with the person's value marked. The filled part holds about two thirds of people. */
function Range({ z }: { z: number }) {
  const at = 60 + Math.max(-3, Math.min(3, z)) * 19
  return (
    <svg className="range" viewBox="0 0 120 26" aria-hidden="true">
      <path className="tails" d="M2 23C24 23 34 20 41 13C48 5 54 3 60 3S72 5 79 13C86 20 96 23 118 23Z" />
      <path className="middle" d="M41 13C48 5 54 3 60 3S72 5 79 13V23H41Z" />
      <line x1={at} x2={at} y1="0" y2="26" />
    </svg>
  )
}

export function Result({ rating, measured, photos, asymmetry, skin, hair, onHair, reference, onReference, onFix, sample, account, onPass, onResults }: Props) {
  const [tab, setTab] = useState<Tab>('all')
  const [order, setOrder] = useState<Order>('body')
  const [chosen, setChosen] = useState('eyeSpacing')
  const [open, setOpen] = useState<string | null>(null)
  const [label, setLabel] = useState('')
  const [saved, setSaved] = useState<'no' | 'busy' | 'yes'>('no')
  const [look, setLook] = useState<View>('front')
  const [layers, setLayers] = useState(() => new Set(['photo', 'points']))
  const [face, setFace] = useState<'photo' | 'eyes' | 'none'>('photo')
  const [saving, setSaving] = useState('')

  // The sample shows the full report, so people see what they would get.
  const unlocked = account.open || sample
  const isLocked = (item: Measured) => !unlocked && !FREE_GROUPS.includes(item.group)
  const effects = impacts(measured, rating.skin, rating.hair)
  const [lifts, lowers] = [effects.filter(({ points }) => points >= 0.05), effects.filter(({ points }) => points <= -0.05).reverse()]
  const effectOf = (item: Measured) => effects.find((effect) => effect.item.id === item.id)?.points
  const most = Math.max(...effects.map(({ points }) => Math.abs(points)), 0.1)
  const amount = unlocked ? 6 : 3
  const inTab = tab === 'all' ? measured : measured.filter((item) => item.group === tab)
  const shown = order === 'body' ? inTab : [...inTab].sort((a, b) => {
    const [x, y] = [a, b].map((item) => (item.z === undefined ? (order === 'far' ? -1 : 99) : Math.abs(item.z)))
    return order === 'far' ? y - x : x - y
  })
  const active = inTab.find((item) => item.id === chosen && item.view === look && !isLocked(item))
  const waiting = measured.filter((item) => item.unsure)

  const choose = (item: Measured) => {
    if (isLocked(item)) { onPass(); return }
    setChosen(item.id)
    setOpen(open === item.id ? null : item.id)
    setLook(item.view)
  }
  const goTo = (next: Tab) => {
    setTab(next)
    const first = measured.find((item) => item.group === next)
    if (first) { setChosen(first.id); setOpen(null); setLook(first.view) }
  }
  const show = (item: Measured) => {
    if (isLocked(item)) { onPass(); return }
    setTab(item.group)
    setChosen(item.id)
    setOpen(item.id)
    setLook(item.view)
    window.requestAnimationFrame(() => document.getElementById('explore')?.scrollIntoView({ block: 'start' }))
  }
  const save = () => attempt(async () => {
    setSaved('busy')
    try { await saveScan(rating, measured, reference, label); setSaved('yes') } catch (error) { setSaved('no'); throw error }
  })
  const toggle = (layer: string) => setLayers((value) => { const next = new Set(value); if (!next.delete(layer)) next.add(layer); return next })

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
  const attempt = async (work: () => Promise<void>) => {
    setSaving('')
    try { await work() } catch (error) { if ((error as Error).name !== 'AbortError') setSaving((error as Error).message || 'That did not work. Try again.') }
  }
  const savePicture = () => attempt(async () => saveFile(await makeCard(), 'facescore.png'))
  const share = () => attempt(async () => navigator.share({ files: [new File([await makeCard()], 'facescore.png', { type: 'image/png' })] }))
  const saveTable = () => {
    const open = measured.filter((item) => !isLocked(item))
    const rows = [['Measurement', 'View', 'Category', 'Value', 'Average', 'Score', 'Source'], ...open.map((item) => [item.label, item.view, GROUPS.find(({ id }) => id === item.group)!.label, item.text, item.average ?? '', item.score ?? '', item.source ? SOURCES[item.source].label : ''])]
    saveFile(new Blob(['\ufeff', rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }), 'facescore.csv')
  }
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([], 'a.png', { type: 'image/png' })] })

  const parts: [string, number | undefined][] = [['Face shape', rating.shape.front], ['Skin clearness', rating.skin], ['Hair', rating.hair]]

  return (
    <div className="result">
      <section className="summary">
        <div className="pair">
          {(['front', 'side'] as const).map((view) => <Viewer key={view} photo={photos[view]} view={view} group={measured.filter((item) => item.view === view && item.score !== undefined && !isLocked(item))} layers={new Set(['photo', 'lines'])} />)}
        </div>
        <div className="total">
          <h2>{sample ? 'Overall score of the sample' : 'Your overall score'}</h2>
          <p className="score"><strong>{rating.overall}</strong><span>out of 100</span></p>
          {sample && <p className="made">This man is computer-generated. The app read his two pictures the same way it reads yours.</p>}
          <div className="views">
            {(['front', 'side'] as const).map((view) => <p key={view}><b>{rating[view] ?? 'n/a'}</b><span>{view === 'front' ? 'Front' : 'Side'}<small>{VIEW_SHARE[view]}% of the overall</small></span></p>)}
          </div>
          <h3>Inside the front score</h3>
          <dl>
            {parts.map(([label, score]) => (
              <div key={label}><dt>{label}</dt><dd>{score === undefined ? <em>Not scored</em> : <><span className="bar-track"><i className={grade(score)} style={{ width: `${score}%` }} /></span><b>{score}</b></>}</dd></div>
            ))}
          </dl>
        </div>
        <div className="shape-side">
          <Radar groups={rating.groups} chosen={tab === 'all' || tab === 'skin' ? undefined : tab} onChoose={goTo} />
          <p className="key">The dashed line is a typical face. Tap a category to see what is in it.</p>
        </div>
      </section>

      <section className="effects">
        {([['What lifts your score', lifts], ['What lowers your score', lowers]] as const).map(([title, items]) => (
          <div key={title}>
            <h2>{title}</h2>
            <ul>
              {items.slice(0, amount).map(({ item, points }) => (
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
        <p className="small">Points of the overall score, next to a measurement that scores a typical 82. By our estimate, 8 in 10 people get between 76 and 87 overall, because most faces are close to average in most ways. So a few points are a real difference. Far from average is not the same as unattractive.</p>
      </section>

      {!unlocked && (
        <section className="offer">
          <div><h2>See all {measured.length} measurements</h2><p>Nose, mouth, jaw, profile and skull, plus saved results. {PRICE} once, no subscription.</p></div>
          <button type="button" className="primary big" onClick={onPass}>Open the full report</button>
        </section>
      )}

      {waiting.length > 0 && (
        <div className="waiting">
          <p>{waiting.length} {waiting.length === 1 ? 'measurement is' : 'measurements are'} not scored, because a point is hidden, not checked yet or looks misplaced.</p>
          {[...new Set(waiting.map((item) => item.unsure!))].map((id) => <button key={id} type="button" className="secondary" onClick={() => onFix(waiting.find((item) => item.unsure === id)!.view, id)}>Check the {nameOf(id)}</button>)}
        </div>
      )}

      <section className="explore" id="explore" aria-label="All measurements">
        <div className="tabs" role="group" aria-label="Category">
          {([['all', 'All'], ...GROUPS.map(({ id, label }) => [id, label]), ['skin', 'Skin, hair']] as [Tab, string][]).map(([id, label]) => {
            const score = id === 'all' ? undefined : id === 'skin' ? rating.skin : rating.groups[id]
            return <button key={id} type="button" aria-pressed={tab === id} onClick={() => goTo(id)}>{label}{score !== undefined && <b className={grade(score)}>{score}</b>}</button>
          })}
        </div>

        <div className="details">
          <figure>
            <Viewer photo={photos[look]} view={look} active={active} group={inTab.filter((item) => item.view === look && !isLocked(item))} layers={layers} />
            <div className="layers">
              <div className="segment" role="group" aria-label="Photo">
                {(['front', 'side'] as const).map((view) => <button key={view} type="button" aria-pressed={look === view} onClick={() => setLook(view)}>{view === 'front' ? 'Front' : 'Side'}</button>)}
              </div>
              {([['photo', 'Photo'], ['points', 'Points'], ['lines', 'All lines'], ...(look === 'front' ? [['mesh', 'Face mesh']] : [])] as [string, string][]).map(([id, label]) => (
                <label key={id}><input type="checkbox" checked={layers.has(id)} onChange={() => toggle(id)} />{label}</label>
              ))}
            </div>
          </figure>

          <div>
            {tab !== 'skin' && (
              <div className="controls">
                <label className="pick">Sort <select value={order} onChange={(event) => setOrder(event.target.value as Order)}><option value="body">by face part</option><option value="far">furthest from average</option><option value="near">closest to average</option></select></label>
                <label className="pick">Compare with <select value={reference} onChange={(event) => onReference(event.target.value as Reference)}><option value="male">men</option><option value="female">women</option></select></label>
              </div>
            )}
            {tab !== 'skin' && (
              <ul className="measures">
                {shown.map((item) => (
                  <li key={item.id} className={isLocked(item) ? 'locked' : item.id === chosen ? 'chosen' : undefined}>
                    <button type="button" aria-expanded={open === item.id} onClick={() => choose(item)}>
                      <span className="name">{item.label}</span>
                      <span className="value">{isLocked(item) ? '' : item.text}</span>
                      {isLocked(item) ? <span className="unscored">Full report</span> : item.z === undefined ? <span className="unscored">{item.unsure ? 'Check the point' : item.menOnly ? 'Men only' : 'Not scored'}</span> : <><Range z={item.z} /><span className={`mark ${grade(item.score!)}`}>{item.score}</span></>}
                    </button>
                    {open === item.id && (
                      <div className="more">
                        <p>{item.explain}</p>
                        {effectOf(item) !== undefined && <p>It {effectOf(item)! >= 0 ? 'adds' : 'costs'} {Math.abs(effectOf(item)!).toFixed(1)} points next to a typical measurement.</p>}
                        {item.z !== undefined && <p><b>{verdict(item.z)}.</b> Average {item.average}, and about two thirds of people are between {item.range}.{item.croatia && <> The average in <a href={CROATIA.url}>{CROATIA.label}</a> is {item.croatia}.</>}</p>}
                        {item.unsure && <p>Check the {nameOf(item.unsure)} to get a score. <button type="button" className="text" onClick={() => onFix(item.view, item.unsure!)}>Check it now</button></p>}
                        {item.menOnly && <p>The study behind this only measured men, so it is not scored for women.</p>}
                        {!item.source && <p>No study average fits how this is measured from a photo, so it is only shown.</p>}
                        {item.source && <p>Source: <a href={SOURCES[item.source].url}>{SOURCES[item.source].label}</a>{item.derived ? '. The ratio and its spread are worked out from the lengths in the study.' : '.'}</p>}
                        {item.wobble && <p>Repeated readings of this photo differ by about {item.wobble}.</p>}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {(tab === 'all' || tab === 'skin') && (
              <div className="skin">
                {reference === 'male' && (
                  <section className="hair-read">
                    <h3>Hair: {hair.stage === null ? 'not scored' : `Norwood ${NORWOOD[hair.stage].stage}, ${NORWOOD[hair.stage].label.toLowerCase()}`}</h3>
                    <p>{hair.corrected ? 'You chose this stage.' : `Read from your photos. ${hair.seen.note}`}</p>
                    <dl>
                        {hair.seen.recession !== undefined && <div><dt>Temples compared with the middle</dt><dd>{Math.abs(hair.seen.recession) < 0.015 ? 'Same height' : `${Math.round(Math.abs(hair.seen.recession) * 100)}% ${hair.seen.recession > 0 ? 'further back' : 'lower'}`}</dd></div>}
                        {hair.seen.top !== undefined && <div><dt>Hair on the top</dt><dd>{Math.round(hair.seen.top * 100)}%</dd></div>}
                        {hair.seen.back !== undefined && <div><dt>Hair from crown to back</dt><dd>{Math.round(hair.seen.back * 100)}%</dd></div>}
                    </dl>
                    {!sample && <details><summary>Not right? Correct it</summary><HairPicker value={hair.stage} onChange={onHair} />{hair.corrected && <button type="button" className="text" onClick={() => onHair(undefined)}>Use what the photos show</button>}</details>}
                    <p className="small">This is an estimate from two photos, not a diagnosis. The top of the head is only seen from the side.</p>
                  </section>
                )}
                <h3>Skin and symmetry</h3>
                {skin ? (
                  <dl>
                    <div><dt>Skin with marks</dt><dd>{percent(skin.marks)}</dd></div>
                    <div><dt>Dark spots</dt><dd>{percent(skin.dark)}</dd></div>
                    <div><dt>Red spots</dt><dd>{percent(skin.red)}</dd></div>
                    <div><dt>Marks on the forehead</dt><dd>{percent(skin.forehead)}</dd></div>
                    <div><dt>Marks on the cheeks</dt><dd>{percent(skin.cheeks)}</dd></div>
                    <div><dt>Under the eyes</dt><dd>{Math.abs(skin.underEyes) < 0.03 ? 'Same as the cheeks' : `${Math.round(Math.abs(skin.underEyes) * 100)}% ${skin.underEyes > 0 ? 'darker' : 'lighter'} than the cheeks`}</dd></div>
                    <div><dt>Left-right difference</dt><dd>{asymmetry.toFixed(1)}%</dd></div>
                  </dl>
                ) : <p>Skin is not scored, because the face in the front photo is too small or too blurry. The left-right difference is {asymmetry.toFixed(1)}%.</p>}
                <p className="small">Only Skin with marks is scored. It compares each spot with the skin right around it, so skin tone does not matter, but light, makeup and camera filters do. A turned head adds to the left-right difference. This is not a medical check.</p>
              </div>
            )}
          </div>
        </div>
      </section>

      <Halves photo={photos.front} asymmetry={asymmetry} />

      <section className="save">
        <h2>Save or share</h2>
        {(account.ready || account.user) && !sample && (account.canSave
          ? (
            <div className="row keep">
              <label className="pick">Name <input type="text" maxLength={60} value={label} placeholder="Before haircut" onChange={(event) => setLabel(event.target.value)} /></label>
              <button type="button" className="primary" disabled={saved !== 'no'} onClick={save}>{saved === 'yes' ? 'Saved to my results' : saved === 'busy' ? 'Saving' : 'Save to my results'}</button>
              {saved === 'yes' ? <button type="button" className="secondary" onClick={onResults}>See my results</button> : <p className="small">Saves the numbers, not the photos.</p>}
            </div>
          )
          : paymentsOn
            ? <p className="small">With the full report you can also save results and compare them over time.</p>
            : (
              <div className="row keep">
                <button type="button" className="primary" onClick={() => attempt(account.signIn)}>Sign in with Google to save</button>
                <p className="small">Free. It saves the numbers, not the photos, so you can compare over time.</p>
              </div>
            ))}
        <fieldset className="segment">
          <legend>On the picture, show</legend>
          {([['photo', 'the photo'], ['eyes', 'the photo with eyes covered'], ['none', 'no photo']] as const).map(([id, label]) => <label key={id}><input type="radio" name="face" checked={face === id} onChange={() => setFace(id)} />{label}</label>)}
        </fieldset>
        <div className="row">
          <button type="button" className="secondary" onClick={savePicture}>Save picture</button>
          {canShare && <button type="button" className="secondary" onClick={share}>Share picture</button>}
          <button type="button" className="secondary" onClick={() => window.print()}>Print or save as PDF</button>
          <button type="button" className="secondary" onClick={saveTable}>Save numbers for Excel</button>
        </div>
        {saving && <p className="notice" role="status">{saving}</p>}
      </section>
    </div>
  )
}
