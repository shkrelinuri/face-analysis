import { useState } from 'react'
import { combined, rateBody, shared, type Body } from '../face/body'
import { DEFINITIONS, GROUPS, normFor, type Reference } from '../face/measure'
import { PILLARS, type Rating } from '../face/pillars'
import type { Celebrity, Scan } from './account'
import { amount, nameOf, signed } from './words'

export type Comparable = { id: string; name: string; kind: 'report' | 'celeb'; reference: Reference; rating: Rating; readings: Record<string, number>; body: Body }
export const ofScan = (scan: Scan): Comparable => ({ ...scan, name: nameOf(scan), kind: 'report' })
export const ofStar = (star: Celebrity): Comparable => ({ ...star, kind: 'celeb' })

type Row = [label: string, from: number | undefined, to: number | undefined, unit: '' | '%']

/** Two reports or celebrities next to each other. `fixed` keeps the first one, for the report on the page. */
export function Compare({ items, fixed, title }: { items: Comparable[]; fixed?: Comparable; title: string }) {
  const reports = items.filter(({ kind }) => kind === 'report')
  const [from, setFrom] = useState(fixed?.id ?? reports[reports.length - 1]?.id ?? items[0]?.id)
  const [to, setTo] = useState((fixed ? items[0] : reports.length > 1 ? reports[0] : items.find(({ kind }) => kind === 'celeb') ?? items[0])?.id)
  const [withBody, setWithBody] = useState(true)
  const a = fixed ?? items.find(({ id }) => id === from) ?? items[0]
  const b = items.find(({ id }) => id === to) ?? items[0]
  if (!a || !b) return null

  // Height and build count for both people or for nobody.
  const [bodyA, bodyB] = shared(a.body, b.body)
  const possible = bodyA.height !== undefined
  const on = possible && withBody
  const total = (person: Comparable, body: Body) => combined(person.rating.overall, rateBody(body, person.reference), person.reference)
  const list = (value: string, label: string, change: (id: string) => void) => (
    <label className="pick">{label} <select value={value} onChange={(event) => change(event.target.value)}>
      {([['Reports', reports], ['Celebs', items.filter(({ kind }) => kind === 'celeb')]] as const).map(([name, group]) => group.length > 0 && <optgroup key={name} label={name}>{group.map((item) => <option key={item.id} value={item.id}>{item.name}, {item.rating.overall.toFixed(1)}</option>)}</optgroup>)}
    </select></label>
  )
  const rows: Row[] = [
    ...(on ? [['Combined, with height and build', total(a, bodyA), total(b, bodyB), ''] as Row] : []),
    ['Face', a.rating.overall, b.rating.overall, ''],
    ...PILLARS.map(({ id, label }): Row => [label, a.rating.pillars[id], b.rating.pillars[id], '']),
    ['Front harmony', a.rating.views.front, b.rating.views.front, ''], ['Side harmony', a.rating.views.side, b.rating.views.side, ''],
    ...GROUPS.map(({ id, label }): Row => [label, a.rating.groups[id], b.rating.groups[id], '%']),
  ]
  const show = (value: number | undefined, unit: Row[3]) => (value === undefined ? 'none' : unit ? `${value}%` : value.toFixed(1))
  const furthest = DEFINITIONS.flatMap((item) => {
    const own = normFor(item, a.reference)
    const [x, y] = [a.readings[item.id], b.readings[item.id]]
    return own && x !== undefined && y !== undefined ? [{ item, x, y, apart: Math.abs(x - y) / own.sd }] : []
  }).sort((one, two) => two.apart - one.apart).slice(0, 6)
  const without = [a, b].filter(({ body }) => body.height === undefined).map(({ name }) => name)

  return (
    <div className="card compare">
      <div className="head-row"><h2>{title}</h2><div className="row">{!fixed && list(a.id, 'From', setFrom)}{list(b.id, fixed ? 'With' : 'to', setTo)}</div></div>
      <div className="both-or-none">
        {possible
          ? <label className="tick-row"><input type="checkbox" checked={withBody} onChange={(event) => setWithBody(event.target.checked)} />Count height and build, for both</label>
          : <p>Face only. {without.length === 2 ? 'Neither has a height' : `${without[0]} has no height`}, and height counts for both or for neither.</p>}
        {on && <p className="small">{a.name}: {bodyA.height} cm{bodyA.weight ? `, ${bodyA.weight} kg` : ''}{bodyA.fat ? `, ${bodyA.fat}% fat` : ''}. {b.name}: {bodyB.height} cm{bodyB.weight ? `, ${bodyB.weight} kg` : ''}{bodyB.fat ? `, ${bodyB.fat}% fat` : ''}. Only what both have is used.</p>}
      </div>
      {a.reference !== b.reference && <p className="small">One was compared with men and the other with women, so the scores don't match up well.</p>}
      <table>
        <thead><tr><th scope="col">Category</th><th scope="col">{a.name}</th><th scope="col">{b.name}</th><th scope="col">Gap</th></tr></thead>
        <tbody>{rows.map(([label, x, y, unit]) => <tr key={label}><th scope="row">{label}</th><td>{show(x, unit)}</td><td>{show(y, unit)}</td><td>{x === undefined || y === undefined ? '' : x === y ? '0' : <b className={y > x ? 'up' : 'down'}>{signed(y - x, unit)}</b>}</td></tr>)}</tbody>
      </table>
      {furthest.length > 0 && <>
        <h3>Where the faces differ most</h3>
        <table>
          <thead><tr><th scope="col">Measurement</th><th scope="col">{a.name}</th><th scope="col">{b.name}</th></tr></thead>
          <tbody>{furthest.map(({ item, x, y }) => <tr key={item.id}><th scope="row">{item.label}</th><td>{amount(x, item.unit)}</td><td>{amount(y, item.unit)}</td></tr>)}</tbody>
        </table>
      </>}
    </div>
  )
}
