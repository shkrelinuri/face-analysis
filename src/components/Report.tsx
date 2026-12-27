import type { Analysis } from '../analysis/metrics'

const grade = (score: number) => (score >= 80 ? 'good' : score >= 50 ? 'fair' : 'poor')

export function Report({ analysis, name }: { analysis: Analysis; name: string }) {
  const { score, verdict, checks, fixFirst, measurements } = analysis
  return (
    <section className="report" aria-label={`Result for ${name}`}>
      <div className="result">
        <h2>{verdict}</h2>
        <p className="score"><strong>{score}</strong> out of 100</p>
      </div>

      <ul className="chart">
        {checks.map((check) => (
          <li key={check.id} className={grade(check.score)}>
            <span>{check.label}</span>
            <strong>{check.score}</strong>
          </li>
        ))}
      </ul>

      {fixFirst && <p className="fix"><strong>Fix this first.</strong> {fixFirst.tip}</p>}

      <dl className="findings">
        {checks.map((check) => (
          <div key={check.id}>
            <dt>{check.label}</dt>
            <dd>
              {check.measured}
              {check.score < 80 && check !== fixFirst && <span>{check.tip}</span>}
            </dd>
          </div>
        ))}
      </dl>

      <details>
        <summary>Face measurements</summary>
        <p>These are plain measurements. They don't change the score, and there is no right value. They are only accurate when the face looks straight at the camera.</p>
        <dl className="findings">
          {measurements.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
        </dl>
      </details>
    </section>
  )
}
