import { useState } from 'react'
import { amount } from '../account/words'
import { DEFINITIONS, GROUPS, NORWOOD, normFor, type Group, type Reference, type View } from '../face/measure'
import { AREAS, FEATURE_SHARE, SHARP, VIEW_SHARE, closeness, pull, scale, scoredFrom, type Pillar, type Rating } from '../face/pillars'
import { Range, grade, verdict } from './Explore'
import { level } from './PillarRows'

type Row = { id: string; label: string; value: string; z?: number; mark: string; tone: string; /** For sorting: higher is better. */ good: number; text: string }
type Part = { id: string; title: string; view?: View; mark: string; tone: string; rows: Row[]; note?: string; /** How much it counts next to the others. */ share?: number }
type Props = { pillar: Pillar; rating: Rating; readings: Record<string, number>; reference: Reference; spots: number | null; stage: number | null; asymmetry: number | null }

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const find = (id: string) => DEFINITIONS.find((item) => item.id === id)!
const EDGES = [['jaw', 'Jaw corner', ['jawAngle']], ['chin', 'Chin', ['chinAhead']], ['under', 'Under the chin', ['neckAngle', 'throatLength']]] as const

function partsOf({ pillar, rating, readings, reference, spots, stage, asymmetry }: Props): Part[] {
  if (pillar === 'features') {
    const { skin, hair, symmetry } = rating.features
    const part = (id: keyof typeof FEATURE_SHARE, title: string, score: number | undefined, label: string, value: string | undefined, text: string): Part => ({
      id, title, mark: score?.toFixed(1) ?? 'n/a', tone: score === undefined ? '' : level(score),
      rows: value === undefined || score === undefined ? [] : [{ id, label, value, mark: score.toFixed(1), tone: level(score), good: score, text }],
      note: value === undefined || score === undefined ? 'Not scored, because the photo did not show it clearly enough.' : undefined,
    })
    return [
      part('skin', 'Skin', skin, 'Skin with spots', spots === null ? undefined : `${(spots * 100).toFixed(2)}%`, `Only small round spots count. Lines, beard hair, light and skin tone do not. Skin counts ${FEATURE_SHARE.skin}% of Features.`),
      ...(reference === 'male' ? [part('hair', 'Hair', hair, 'Hairline', stage === null ? undefined : `Norwood ${NORWOOD[Math.min(stage, NORWOOD.length - 1)].stage}`, `${stage === null ? '' : `${NORWOOD[Math.min(stage, NORWOOD.length - 1)].label}. `}Read from the hairline and the hair on top. Hair counts ${FEATURE_SHARE.hair}% of Features.`)] : []),
      part('symmetry', 'Symmetry', symmetry, 'Left-right difference', asymmetry === null ? undefined : `${asymmetry.toFixed(1)}%`, `The average is about 0.4%. A turned head adds to it, so symmetry counts only ${FEATURE_SHARE.symmetry}% of Features.`),
    ]
  }
  const items = scoredFrom(readings, reference)
  const row = (id: string, mark: string, tone: string, good: number): Row => {
    const { label, explain, unit } = find(id)
    const [own, z] = [normFor(find(id), reference)!, items.find((item) => item.id === id)!.z!]
    return { id, label, value: amount(readings[id], unit), z, mark, tone, good, text: `${explain} ${verdict(z)}. Average ${amount(own.mean, unit)}, and about two thirds of people are between ${amount(own.mean - own.sd, unit)} and ${amount(own.mean + own.sd, unit)}.` }
  }
  if (pillar === 'harmony') return (['front', 'side'] as const).flatMap((view) => GROUPS.flatMap(({ id, label }): Part[] => {
    const value = rating.parts[view][id as Group]
    if (value === undefined) return []
    return [{ id: view + id, title: label, view, mark: `${value}%`, tone: grade(value), rows: items.filter((item) => item.view === view && item.group === id).map((item) => { const match = Math.round(closeness(item, reference)); return row(item.id, `${match}%`, grade(match), match) }) }]
  }))
  const measured = (ids: readonly string[]) => items.filter((item) => ids.includes(item.id) && pull(pillar, item.id, item.z!, reference) !== undefined)
    .map((item) => { const score = scale(pull(pillar, item.id, item.z!, reference)!); return row(item.id, score.toFixed(1), level(score), score) })
  if (pillar === 'dimorphism') return AREAS.flatMap(({ id, label, share, from }): Part[] => {
    const score = rating.areas[id]
    return score === undefined ? [] : [{ id, title: label, share, mark: score.toFixed(1), tone: level(score), rows: measured(from) }]
  })
  return EDGES.flatMap(([id, title, ids]): Part[] => {
    const rows = measured(ids.filter((key) => SHARP[key]))
    const score = rows.length && mean(rows.map(({ good }) => good))
    return rows.length ? [{ id, title, mark: score.toFixed(1), tone: level(score), rows }] : []
  })
}

/** What one pillar is made of: its parts, and the measurements inside each part. */
export function Breakdown(props: Props) {
  const { pillar, rating, reference } = props
  const [view, setView] = useState<View | 'all'>('all')
  const [open, setOpen] = useState<string>()
  const parts = partsOf(props)
  const all = parts.flatMap(({ rows, view: from }) => rows.map((item) => ({ ...item, from }))).sort((a, b) => b.good - a.good)
  const views = (['front', 'side'] as const).filter((from) => parts.some((part) => part.view === from) && (view === 'all' || view === from))
  const list = (own: Part[]) => (
    <div className="groups">
      {own.map((part) => (
        <details key={part.id} open>
          <summary><span>{part.title}{part.share && <small>counts {part.share}</small>}</span><b className={`mark ${part.tone}`}>{part.mark}</b></summary>
          {part.note && <p className="small">{part.note}</p>}
          <ul className="measures">
            {part.rows.map((item) => (
              <li key={item.id}>
                <button type="button" aria-expanded={open === part.id + item.id} onClick={() => setOpen(open === part.id + item.id ? undefined : part.id + item.id)}>
                  <span className="name">{item.label}</span>
                  <span className="value">{item.value}</span>
                  {item.z === undefined ? <span /> : <Range z={item.z} />}
                  <span className={`mark ${item.tone}`}>{item.mark}</span>
                </button>
                {open === part.id + item.id && <div className="more"><p>{item.text}</p></div>}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  )
  return (
    <div className="breakdown">
      <div className="breakdown-top">
        <p className="small">{pillar === 'harmony' ? 'The percentage is how close a value is to the average of real faces. An ordinary value matches about 85%.' : pillar === 'features' ? '5.0 is an ordinary face. Higher is clearer or fuller.' : `5.0 is average. Higher is ${pillar === 'angularity' ? 'sharper' : `more typical of ${reference === 'male' ? 'men' : 'women'}`}.`} Press a measurement to read more.</p>
        {pillar === 'harmony' && <div className="segment" role="group" aria-label="Photo">{([['all', 'All'], ['front', 'Front'], ['side', 'Side']] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}</div>}
      </div>
      {!parts.length && <p className="empty">Nothing here could be measured. This part needs the side photo.</p>}
      {pillar === 'harmony' ? views.map((from) => (
        <section key={from}>
          <h2>{from === 'front' ? 'Front' : 'Side'} <b>{rating.views[from]?.toFixed(1)}</b><small>counts {VIEW_SHARE[from]}%</small></h2>
          {list(parts.filter((part) => part.view === from))}
        </section>
      )) : list(parts)}
      {all.length > 5 && (
        <div className="ends">
          {([['Strongest', all.slice(0, 4)], ['Weakest', all.slice(-4).reverse()]] as const).map(([title, some]) => (
            <section key={title}>
              <h2>{title}</h2>
              <ul>{some.map((item) => <li key={(item.from ?? '') + item.id}><span>{item.label}<small>{item.value}{item.from ? `, ${item.from}` : ''}</small></span><b className={`mark ${item.tone}`}>{item.mark}</b></li>)}</ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
