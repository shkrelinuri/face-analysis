import type { Reference } from '../face/measure'
import { PILLARS, SHARES, standing, type Pillar, type Rating } from '../face/pillars'

export const level = (score: number) => (score >= 6 ? 'good' : score >= 4 ? 'fair' : 'poor')

/** The four pillars with their weight and score. The mark on each bar is the average person. */
export function PillarRows({ pillars, ahead, reference, chosen, onChoose }: { pillars: Rating['pillars']; ahead: Rating['ahead']; reference: Reference; chosen?: Pillar; onChoose?: (pillar: Pillar) => void }) {
  return (
    <ul className="pillar-rows">
      {PILLARS.map(({ id, label }) => {
        const score = pillars[id]
        const inside = (
          <>
            <span className="pillar-name"><b>{label}</b><small>counts {SHARES[reference][id]}%</small>{(ahead[id] ?? 0) >= 50 && <small>{standing({ above: ahead[id]! })}</small>}</span>
            <span className="meter" aria-hidden="true">{score !== undefined && <i className={level(score)} style={{ width: `${score * 10}%` }} />}</span>
            <strong>{score === undefined ? 'n/a' : score.toFixed(1)}</strong>
          </>
        )
        return <li key={id}>{onChoose ? <button type="button" aria-pressed={chosen === id} onClick={() => onChoose(id)}>{inside}<svg className="go" viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" /></svg></button> : <div>{inside}</div>}</li>
      })}
    </ul>
  )
}
