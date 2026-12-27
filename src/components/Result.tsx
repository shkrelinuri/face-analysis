import { useState } from 'react'
import { CROATIA, GROUPS, SOURCES, type Group, type Measured, type Point, type Points, type Rating, type Reference, type View } from '../face/measure'
import { FRONT_POINTS, SIDE_POINTS } from '../face/points'
import type { SkinStats } from '../face/skin'
import { drawCard } from '../photo/card'
import { saveFile, type Box, type Photo } from '../photo/photo'
import { Radar } from './Radar'

export type Shown = Photo & { crop: Box; points: Points; mesh?: Point[] }
type Props = {
  rating: Rating
  measured: Measured[]
  photos: Record<View, Shown>
  asymmetry: number
  skin?: SkinStats
  reference: Reference
  onReference: (reference: Reference) => void
  onFix: (view: View, point: string) => void
  sample: boolean
}
type Tab = Group | 'all' | 'skin'
type Order = 'body' | 'far' | 'near'

export const grade = (score: number) => (score >= 75 ? 'good' : score >= 40 ? 'fair' : 'poor')
const list = (items: Measured[]) => items.map((item) => item.label.toLowerCase()).join(', ')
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

function Viewer({ photo, view, active, group, layers }: { photo: Shown; view: View; active?: Measured; group: Measured[]; layers: Set<string> }) {
  const unit = photo.crop[2] / 420
  const draw = (item: Measured, className: string) => item.lines.map(([from, to]) => {
    const [a, b] = [photo.points[from], photo.points[to]]
    return <line key={item.id + from + to} className={className} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={(className === 'faint' ? 1.4 : className === 'under' ? 6 : 3) * unit} />
  })
  return (
    <svg className="viewer" viewBox={photo.crop.join(' ')} role="img" aria-label={`${view === 'front' ? 'Front' : 'Side'} photo with measuring lines`}>
      {layers.has('photo') && <image href={photo.url} width={photo.width} height={photo.height} />}
      {layers.has('mesh') && photo.mesh?.map((point, index) => <circle key={index} className="mesh" cx={point.x} cy={point.y} r={1.1 * unit} />)}
      {layers.has('lines') && group.flatMap((item) => draw(item, 'faint'))}
      {layers.has('points') && Object.entries(photo.points).map(([id, point]) => <circle key={id} className="dot" cx={point.x} cy={point.y} r={2.4 * unit} strokeWidth={unit} />)}
      {active && draw(active, 'under')}
      {active && draw(active, 'bold')}
      {active && [...new Set(active.lines.flat())].map((id) => <circle key={id} className="dot current" cx={photo.points[id].x} cy={photo.points[id].y} r={4 * unit} strokeWidth={1.2 * unit} />)}
    </svg>
  )
}

export function Result({ rating, measured, photos, asymmetry, skin, reference, onReference, onFix, sample }: Props) {
  const [tab, setTab] = useState<Tab>('all')
  const [order, setOrder] = useState<Order>('body')
  const [chosen, setChosen] = useState('eyeSpacing')
  const [open, setOpen] = useState<string | null>('eyeSpacing')
  const [look, setLook] = useState<View>('front')
  const [layers, setLayers] = useState(() => new Set(['photo', 'points']))
  const [face, setFace] = useState<'photo' | 'eyes' | 'none'>('photo')
  const [saving, setSaving] = useState('')

  const scored = measured.filter((item) => item.score !== undefined)
  const ranked = [...scored].sort((a, b) => Math.abs(a.z!) - Math.abs(b.z!))
  const inTab = tab === 'all' ? measured : measured.filter((item) => item.group === tab)
  const shown = order === 'body' ? inTab : [...inTab].sort((a, b) => {
    const [x, y] = [a, b].map((item) => (item.z === undefined ? (order === 'far' ? -1 : 99) : Math.abs(item.z)))
    return order === 'far' ? y - x : x - y
  })
  const active = inTab.find((item) => item.id === chosen && item.view === look)
  const waiting = measured.filter((item) => item.unsure)

  const choose = (item: Measured) => {
    setChosen(item.id)
    setOpen(open === item.id ? null : item.id)
    setLook(item.view)
  }
  const goTo = (next: Tab) => {
    setTab(next)
    const first = measured.find((item) => item.group === next)
    if (first) { setChosen(first.id); setOpen(null); setLook(first.view) }
  }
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
    try { await work() } catch (error) { if ((error as Error).name !== 'AbortError') setSaving('That did not work. Try saving the picture instead.') }
  }
  const savePicture = () => attempt(async () => saveFile(await makeCard(), 'facescore.png'))
  const share = () => attempt(async () => navigator.share({ files: [new File([await makeCard()], 'facescore.png', { type: 'image/png' })] }))
  const saveTable = () => {
    const rows = [['Measurement', 'View', 'Category', 'Value', 'Average', 'Score', 'Source'], ...measured.map((item) => [item.label, item.view, GROUPS.find(({ id }) => id === item.group)!.label, item.text, item.average ?? '', item.score ?? '', item.source ? SOURCES[item.source].label : ''])]
    saveFile(new Blob(['\ufeff', rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }), 'facescore.csv')
  }
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([], 'a.png', { type: 'image/png' })] })

  const parts: [string, number | undefined][] = [['Facial harmony', rating.harmony], ['Skin clearness', rating.skin], ['Hair', rating.hair]]

  return (
    <div className="result">
      <section className="summary">
        <div className="total">
          <h2>{sample ? 'Score of the sample' : 'Your score'}</h2>
          <p className="score"><strong>{rating.overall}</strong><span>out of 100</span></p>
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

      <section className="takeaways">
        <p><b>Closest to average</b>{list(ranked.slice(0, 4))}</p>
        <p><b>Furthest from average</b>{list(ranked.slice(-4).reverse())}</p>
        <p><b>How to read it</b>Harmony shows how close the proportions are to the average for {reference === 'male' ? 'men' : 'women'} in published studies. A typical face gets about 76 to 87. Far from average is not the same as unattractive.</p>
      </section>

      {waiting.length > 0 && (
        <div className="waiting">
          <p>{waiting.length} measurements are not scored yet, because some points were not checked.</p>
          {[...new Set(waiting.map((item) => item.unsure!))].map((id) => <button key={id} type="button" className="secondary" onClick={() => onFix(waiting.find((item) => item.unsure === id)!.view, id)}>Check the {nameOf(id)}</button>)}
        </div>
      )}

      <section className="explore" aria-label="All measurements">
        <div className="tabs" role="group" aria-label="Category">
          {([['all', 'All'], ...GROUPS.map(({ id, label }) => [id, label]), ['skin', 'Skin']] as [Tab, string][]).map(([id, label]) => {
            const score = id === 'all' ? undefined : id === 'skin' ? rating.skin : rating.groups[id]
            return <button key={id} type="button" aria-pressed={tab === id} onClick={() => goTo(id)}>{label}{score !== undefined && <b className={grade(score)}>{score}</b>}</button>
          })}
        </div>

        <div className="details">
          <figure>
            <Viewer photo={photos[look]} view={look} active={active} group={inTab.filter((item) => item.view === look)} layers={layers} />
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
                  <li key={item.id} className={item.id === chosen ? 'chosen' : undefined}>
                    <button type="button" aria-expanded={open === item.id} onClick={() => choose(item)}>
                      <span className="name">{item.label}</span>
                      <span className="value">{item.text}</span>
                      {item.z === undefined ? <span className="unscored">{item.unsure ? 'Point not checked' : 'Not scored'}</span> : <><Range z={item.z} /><span className={`mark ${grade(item.score!)}`}>{item.score}</span></>}
                    </button>
                    {open === item.id && (
                      <div className="more">
                        <p>{item.explain}</p>
                        {item.z !== undefined && <p><b>{verdict(item.z)}.</b> Average {item.average}, and about two thirds of people are between {item.range}.{item.croatia && <> The average in <a href={CROATIA.url}>{CROATIA.label}</a> is {item.croatia}.</>}</p>}
                        {item.unsure && <p>Check the {nameOf(item.unsure)} to get a score. <button type="button" className="text" onClick={() => onFix(item.view, item.unsure!)}>Check it now</button></p>}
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
                <p className="small">Only the first line is scored. It compares each spot with the skin right around it, so skin tone does not matter, but light, makeup and camera filters do. A turned head adds to the left-right difference. This is not a medical check.</p>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="save">
        <h3>Save or share</h3>
        <fieldset className="segment">
          <legend>On the picture, show</legend>
          {([['photo', 'the photo'], ['eyes', 'the photo with eyes covered'], ['none', 'no photo']] as const).map(([id, label]) => <label key={id}><input type="radio" name="face" checked={face === id} onChange={() => setFace(id)} />{label}</label>)}
        </fieldset>
        <div className="row">
          <button type="button" className="primary" onClick={savePicture}>Save picture</button>
          {canShare && <button type="button" className="secondary" onClick={share}>Share picture</button>}
          <button type="button" className="secondary" onClick={() => window.print()}>Print or save as PDF</button>
          <button type="button" className="secondary" onClick={saveTable}>Save numbers for Excel</button>
        </div>
        {saving && <p className="notice" role="status">{saving}</p>}
      </section>
    </div>
  )
}
