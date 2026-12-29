import { useState } from 'react'
import { BODY_LIMITS, BODY_SHARE, combined, rateBody, type Body } from '../face/body'
import type { Reference } from '../face/measure'

const FIELDS = [['height', 'Height', 'cm', '180'], ['weight', 'Weight', 'kg', '78'], ['fat', 'Body fat', '%', '15']] as const

/** Optional. One score from the face, the height and the build. */
export function BodyBox({ face, body, reference, onChange }: { face: number; body: Body; reference: Reference; onChange: (body: Body) => void }) {
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map(([id]) => [id, body[id] === undefined ? '' : String(body[id])])))
  const rating = rateBody(body, reference)
  const total = combined(face, rating, reference)
  const share = BODY_SHARE[reference]
  const change = (id: (typeof FIELDS)[number][0], text: string) => {
    setTyped({ ...typed, [id]: text })
    const value = Number(text.replace(',', '.'))
    const [low, high] = BODY_LIMITS[id]
    const next = text.trim() && value >= low && value <= high ? value : undefined
    if (next !== body[id]) onChange({ ...body, [id]: next })
  }
  const wrong = FIELDS.find(([id]) => typed[id].trim() && body[id] === undefined)
  return (
    <section className="card body-box">
      <div>
        <h2>Add height and build</h2>
        <p>Optional, for a combined score (SMV). Fill in what you know. The face score above stays the same.</p>
        <div className="row body-fields">
          {FIELDS.map(([id, label, unit, example]) => <label key={id}>{label}<span><input type="text" inputMode="decimal" value={typed[id]} placeholder={example} onChange={(event) => change(id, event.target.value)} />{unit}</span></label>)}
        </div>
        {wrong && <p className="small" role="status">{wrong[1]} should be between {BODY_LIMITS[wrong[0]].join(' and ')} {wrong[2]}.</p>}
        {rating.note && <p className="small" role="status">{rating.note}</p>}
      </div>
      {total === undefined ? <p className="small">The face counts {share.face}%, height {share.height}% and build {share.build}%.{body.weight && !body.height ? ' Add the height too, so the weight can be judged.' : ''}</p> : (
        <div className="body-score">
          <p><span>Combined score</span><strong>{total.toFixed(1)}</strong></p>
          <dl>
            <div><dt>Face</dt><dd>{face.toFixed(1)}</dd></div>
            {rating.height !== undefined && <div><dt>Height</dt><dd>{rating.height.toFixed(1)}</dd></div>}
            {rating.build !== undefined && <div><dt>Build</dt><dd>{rating.build.toFixed(1)}</dd></div>}
          </dl>
          <p className="small">Face counts {share.face}%, height {share.height}%, build {share.build}%. An estimate from studies of what people prefer on average, not what one person is worth.</p>
        </div>
      )}
    </section>
  )
}
