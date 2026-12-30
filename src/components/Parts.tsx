import { GROUPS } from '../face/measure'
import { VIEW_SHARE, type Rating } from '../face/pillars'

/** What the harmony of each photo is made of. */
export function Parts({ rating }: { rating: Rating }) {
  return (
    <div className="parts">
      {(['front', 'side'] as const).filter((view) => rating.views[view] !== undefined).map((view) => (
        <section key={view}>
          <h3>{view === 'front' ? 'Front' : 'Side'} harmony <b>{rating.views[view]!.toFixed(1)}</b><small>counts {VIEW_SHARE[view]}%</small></h3>
          <ul className="match">
            {GROUPS.flatMap(({ id, label }) => { const value = rating.parts[view][id]; return value === undefined ? [] : [<li key={id}><span>{label}</span><span className="bar-track"><i style={{ width: `${value}%` }} /></span><b>{value}%</b></li>] })}
          </ul>
        </section>
      ))}
    </div>
  )
}
