import { useState } from 'react'
import { SOURCES, type Measured, type Points, type Rating, type View } from '../face/measure'

export type Photo = { url: string; width: number; height: number; points: Points }
type Props = { rating: Rating; measured: Measured[]; photos: Record<View, Photo>; asymmetry: number; blemishes?: number; reference: string; sample: boolean }

export const grade = (score: number) => (score >= 75 ? 'good' : score >= 40 ? 'fair' : 'poor')
const list = (items: Measured[]) => items.map((item) => item.label.toLowerCase()).join(', ')

function Gauge({ z }: { z: number }) {
  const position = 50 + Math.max(-3, Math.min(3, z)) * (50 / 3)
  return <span className="gauge" aria-hidden="true"><i style={{ left: `${position}%` }} /></span>
}

export function Result({ rating, measured, photos, asymmetry, blemishes, reference, sample }: Props) {
  const [chosen, setChosen] = useState(measured.find((item) => item.id === 'eyeSpacing')!.id)
  const active = measured.find((item) => item.id === chosen)!
  const photo = photos[active.view]
  const unit = photo.width / 420
  const ranked = measured.filter((item) => item.score !== undefined).sort((a, b) => Math.abs(a.z!) - Math.abs(b.z!))
  const parts: [string, number | undefined][] = [['Front harmony', rating.front], ['Side harmony', rating.side], ['Skin clearness', rating.skin], ['Hair', rating.hair]]

  return (
    <div className="result">
      <section className="summary">
        <div>
          <h2>{sample ? 'Overall score of the sample' : 'Your overall score'}</h2>
          <p className="score"><strong>{rating.overall}</strong> out of 100</p>
        </div>
        <ul className="chart">
          {parts.map(([label, score]) => (
            <li key={label} className={score === undefined ? 'none' : grade(score)}>
              <span>{label}</span>
              {score === undefined ? <em>Not scored</em> : <strong>{score}</strong>}
            </li>
          ))}
        </ul>
        <div className="reading">
          <p><strong>Facial harmony is {rating.harmony}.</strong> It shows how close the proportions are to the average for {reference} in published studies. Most people would get 74 to 89.</p>
          <p>Closest to average: {list(ranked.slice(0, 3))}. Furthest: {list(ranked.slice(-3).reverse())}.</p>
        </div>
      </section>

      <div className="details">
        <figure>
          <div className="stage" style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
            <img src={photo.url} alt={active.view === 'front' ? 'Front photo' : 'Side photo'} />
            <svg viewBox={`0 0 ${photo.width} ${photo.height}`} aria-hidden="true">
              {Object.entries(photo.points).map(([id, point]) => <circle key={id} className="dot" cx={point.x} cy={point.y} r={2.5 * unit} strokeWidth={unit} />)}
              {active.lines.map(([from, to]) => {
                const [a, b] = [photo.points[from], photo.points[to]]
                return <g key={from + to}><line className="under" x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={6 * unit} /><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={3 * unit} /></g>
              })}
            </svg>
          </div>
          <figcaption><b>{active.label}: {active.text}.</b> {active.explain}</figcaption>
        </figure>

        <div>
          {(['front', 'side'] as const).map((view) => (
            <section key={view} className="measures">
              <h3>{view === 'front' ? 'From the front' : 'From the side'}</h3>
              <ul>
                {measured.filter((item) => item.view === view).map((item) => (
                  <li key={item.id}>
                    <button type="button" aria-pressed={item.id === chosen} onClick={() => setChosen(item.id)}>
                      <span className="name">{item.label}</span>
                      <span className="value">{item.text}</span>
                      {item.z === undefined
                        ? <span className="unscored">No study average, not scored</span>
                        : <><span className="average">average {item.average}</span><Gauge z={item.z} /><span className={`mark ${grade(item.score!)}`}>{item.score}</span></>}
                    </button>
                  </li>
                ))}
                {view === 'front' && <li className="plain-row"><span className="name">Left-right difference</span><span className="value">{asymmetry.toFixed(1)}%</span><span className="unscored">Not scored, a turned head changes it</span></li>}
              </ul>
            </section>
          ))}
          <p className="small">{blemishes === undefined
            ? 'Skin is not scored, because the front photo is too small or too blurry to see it.'
            : `Skin clearness: ${(blemishes * 100).toFixed(1)}% of the forehead and cheeks is darker or redder than the skin around it. Light, makeup and camera filters change this.`}</p>
          <details>
            <summary>Where the averages come from</summary>
            <ul className="sources">
              {Object.entries(SOURCES).map(([id, source]) => (
                <li key={id}><a href={source.url}>{source.label}</a>: {list(measured.filter((item) => item.source === id))}</li>
              ))}
            </ul>
            <p>Where a study gives lengths but no ratio, the ratio and its spread are estimated from those lengths.</p>
          </details>
        </div>
      </div>
    </div>
  )
}
