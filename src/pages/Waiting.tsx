import { useEffect, useState } from 'react'
import { approveSubmission, deleteSubmission, loadSubmissions, sentPhoto, type Submission } from '../account/account'
import { day } from '../account/words'

function Photo({ id, file, label }: { id: string; file: 'front' | 'side' | 'cover'; label: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let made = ''
    let gone = false
    sentPhoto(id, file).then((link) => { made = link; if (gone) URL.revokeObjectURL(link); else setUrl(link) }).catch(() => {})
    return () => { gone = true; if (made) URL.revokeObjectURL(made) }
  }, [id, file])
  return <figure>{url ? <img src={url} alt={label} /> : <span className="blank" />}<figcaption>{label}</figcaption></figure>
}

/** What visitors sent in. Only the owner sees this, and nothing is public before "Publish". */
export function Waiting({ onCheck, onChanged }: { onCheck: (sent: Submission) => void; onChanged: () => void }) {
  const [list, setList] = useState<Submission[]>()
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  useEffect(() => { loadSubmissions().then(setList).catch((error: Error) => setProblem(error.message)) }, [])
  const act = async (sent: Submission, work: (sent: Submission) => Promise<void>) => {
    setBusy(sent.id)
    setProblem('')
    try { await work(sent); setList((all) => all?.filter(({ id }) => id !== sent.id)); onChanged() } catch (error) { setProblem((error as Error).message) }
    setBusy('')
  }
  if (!list?.length) return problem ? <p className="notice" role="alert">{problem}</p> : null
  return (
    <section className="waiting-list">
      <h2>Waiting for you, {list.length}</h2>
      <p>Visitors sent these in. Only you can see them. Check that the face, the name and the points are right.</p>
      {problem && <p className="notice" role="alert">{problem}</p>}
      <ul>
        {list.map((sent) => (
          <li key={sent.id} className="card">
            <div className="sent-photos"><Photo id={sent.id} file="front" label="Front" /><Photo id={sent.id} file="side" label="Side" />{sent.has_cover && <Photo id={sent.id} file="cover" label="For the page" />}</div>
            <div>
              <h3>{sent.name}, {sent.rating.overall.toFixed(1)}</h3>
              <p>{sent.known_for && `${sent.known_for}. `}Sent {day(sent.created_at)}, compared with {sent.reference === 'male' ? 'men' : 'women'}.</p>
              {sent.has_cover && <p className="small">Photo: {sent.cover_credit}</p>}
              <div className="row">
                <button type="button" className="primary" disabled={busy !== ''} onClick={() => onCheck(sent)}>Open and check</button>
                {sent.has_cover && <button type="button" className="secondary" disabled={busy !== ''} onClick={() => act(sent, approveSubmission)}>{busy === sent.id ? 'Working' : 'Publish as it is'}</button>}
                <button type="button" className="text" disabled={busy !== ''} onClick={() => act(sent, ({ id }) => deleteSubmission(id))}>Reject and delete</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
