import { PILLARS, type Pillar, type Rating } from '../face/pillars'

export const level = (score: number) => (score >= 6 ? 'good' : score >= 4 ? 'fair' : 'poor')

/** The four pillars with their weight and score. The mark on each bar is the average person. */
export function PillarRows({ pillars, chosen, onChoose }: { pillars: Rating['pillars']; chosen?: Pillar; onChoose?: (pillar: Pillar) => void }) {
  return (
    <ul className="pillar-rows">
      {PILLARS.map(({ id, label, share }) => {
        const score = pillars[id]
        const inside = (
          <>
            <span className="pillar-name"><b>{label}</b><small>counts {share}%</small></span>
            <span className="meter" aria-hidden="true">{score !== undefined && <i className={level(score)} style={{ width: `${score * 10}%` }} />}</span>
            <strong>{score === undefined ? 'n/a' : score.toFixed(1)}</strong>
          </>
        )
        return <li key={id}>{onChoose ? <button type="button" aria-pressed={chosen === id} onClick={() => onChoose(id)}>{inside}</button> : <div>{inside}</div>}</li>
      })}
    </ul>
  )
}
