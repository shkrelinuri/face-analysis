import { useState } from 'react'
import type { Celebrity, CelebrityText } from '../account/account'
import type { View } from '../face/measure'
import type { Credit } from './Commons'
import { Cover } from './Cover'

type Names = Pick<CelebrityText, 'name' | 'known_for'>
type Fields = { text: CelebrityText; set: (text: CelebrityText) => void }

function Field({ id, label, example, longest, need = true, text, set }: Fields & { id: keyof CelebrityText; label: string; example: string; longest: number; need?: boolean }) {
  return <label>{label}<input type="text" required={need} maxLength={longest} placeholder={example} value={text[id]} onChange={(event) => set({ ...text, [id]: event.target.value })} /></label>
}
const Who = (props: Fields) => <div className="fields"><Field {...props} id="name" label="Name" example="Full name" longest={80} /><Field {...props} id="known_for" label="Known for" example="Actor, singer, athlete" longest={160} need={false} /></div>
const Tick = ({ on, change, children }: { on: boolean; change: (on: boolean) => void; children: string }) => <label className="tick-row"><input type="checkbox" checked={on} onChange={(event) => change(event.target.checked)} />{children}</label>

type AddProps = {
  credits: Partial<Record<View, Credit>>
  stars: Celebrity[]
  /** What a visitor filled in, when the owner checks their report. */
  sent?: Names
  onAdd: (text: CelebrityText) => Promise<void>
  onAddWithCover: (text: CelebrityText, picture: Blob, credit: Credit) => Promise<void>
  onUpdate: (id: string) => Promise<void>
}

/** Only the owner of the site sees this. A new page, or new scores for a page that is there already. */
export function AddCelebrity({ credits, stars, sent, onAdd, onAddWithCover, onUpdate }: AddProps) {
  const [from, setFrom] = useState<'library' | 'own' | 'update'>(credits.front && credits.side ? 'own' : 'library')
  const [text, setText] = useState<CelebrityText>({ name: sent?.name ?? '', known_for: sent?.known_for ?? '', front_credit: credits.front?.text ?? '', side_credit: credits.side?.text ?? '', source: [...new Set([credits.front?.page, credits.side?.page].filter(Boolean))].join(' ') })
  const [allowed, setAllowed] = useState(false)
  const [star, setStar] = useState(stars[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const fields = { text, set: setText }
  const attempt = async (work: () => Promise<void>) => {
    setBusy(true)
    setProblem('')
    try { await work() } catch (error) { setProblem((error as Error).message) }
    setBusy(false)
  }
  return (
    <section className="add-star">
      <h2>{sent ? `Publish ${sent.name}` : 'Add this face to Celebs'}</h2>
      <p>Only you see this, because you run the site. The name, the scores and the photo you choose here become public.</p>
      <div className="options" role="radiogroup" aria-label="What to do">
        <label><input type="radio" name="star-photo" checked={from === 'library'} onChange={() => setFrom('library')} /><span><b>Pick a photo from the free library</b>The credit is filled in for you. The photos you measured stay private.</span></label>
        <label><input type="radio" name="star-photo" checked={from === 'own'} onChange={() => setFrom('own')} /><span><b>Show the two photos and write the source</b>For photos you took or have a license for.</span></label>
        {stars.length > 0 && <label><input type="radio" name="star-photo" checked={from === 'update'} onChange={() => setFrom('update')} /><span><b>Update someone who is there already</b>Only the scores change. The name and the photo stay.</span></label>}
      </div>
      {from === 'library' && (
        <>
          <Who {...fields} />
          <Cover
            name={text.name} title={text.name.trim() || 'Fill in the name above'} action="Publish" blocked={!allowed || !text.name.trim()}
            extra={<Tick on={allowed} change={setAllowed}>This is a public figure who is 18 or older.</Tick>} onSave={(picture, credit) => onAddWithCover(text, picture, credit)}
          >
            <h3>Find a photo</h3>
            <p>This searches Wikimedia Commons for photos you may publish. Streamers and newer names often have none there. Then use your own photos with their source.</p>
          </Cover>
        </>
      )}
      {from === 'own' && (
        <form onSubmit={(event) => { event.preventDefault(); void attempt(() => onAdd(text)) }}>
          <Who {...fields} />
          <div className="fields">
            <Field {...fields} id="front_credit" label="Front photo by, and its license" example="Jane Doe, CC BY 4.0" longest={200} />
            <Field {...fields} id="side_credit" label="Side photo by, and its license" example="John Roe, CC BY-SA 4.0" longest={200} />
            <Field {...fields} id="source" label="Link to where the photos are from" example="https://" longest={400} need={false} />
          </div>
          <Tick on={allowed} change={setAllowed}>This is a public figure who is 18 or older, and I may publish both photos.</Tick>
          <button type="submit" className="primary" disabled={!allowed || busy}>{busy ? 'Adding' : 'Publish'}</button>
        </form>
      )}
      {from === 'update' && (
        <form className="row" onSubmit={(event) => { event.preventDefault(); void attempt(() => onUpdate(star)) }}>
          <label className="pick">Who is this? <select value={star} onChange={(event) => setStar(event.target.value)}>{stars.map(({ id, name, rating }) => <option key={id} value={id}>{name}, now {rating.overall.toFixed(1)}</option>)}</select></label>
          <button type="submit" className="primary" disabled={busy || !star}>{busy ? 'Updating' : 'Update the scores'}</button>
        </form>
      )}
      {problem && <p className="notice" role="alert">{problem}</p>}
    </section>
  )
}

/** Everyone else can suggest a celebrity. It waits until the owner has checked it. */
export function SuggestCelebrity({ onSend }: { onSend: (text: Names, cover: { blob: Blob; credit: Credit } | undefined, trap: string) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState<CelebrityText>({ name: '', known_for: '', front_credit: '', side_credit: '', source: '' })
  const [allowed, setAllowed] = useState(false)
  const [cover, setCover] = useState<{ blob: Blob; credit: Credit }>()
  const [picking, setPicking] = useState(false)
  const [trap, setTrap] = useState('')
  const [state, setState] = useState<'' | 'busy' | 'sent'>('')
  const [problem, setProblem] = useState('')
  if (state === 'sent') return <section className="add-star" role="status"><h2>Sent, thank you</h2><p>{text.name} is waiting to be checked. When it is approved, it shows up under Celebs.</p></section>
  if (!open) return (
    <section className="add-star closed">
      <div><h2>Is this a celebrity?</h2><p>Suggest this report for the Celebs page. No account needed. It is checked before anyone sees it.</p></div>
      <button type="button" className="secondary" onClick={() => setOpen(true)}>Suggest a celeb</button>
    </section>
  )
  const send = async () => {
    setState('busy')
    setProblem('')
    try { await onSend(text, cover, trap); setState('sent') } catch (error) { setProblem((error as Error).message); setState('') }
  }
  return (
    <section className="add-star">
      <h2>Suggest a celeb</h2>
      <p>The report goes to the owner of this site with both photos, so the points can be checked. The two photos are never shown, and they are deleted after the check.</p>
      <Who text={text} set={setText} />
      <label className="trap" aria-hidden="true">Website<input type="text" tabIndex={-1} autoComplete="off" value={trap} onChange={(event) => setTrap(event.target.value)} /></label>
      {picking ? (
        <Cover name={text.name} title={text.name.trim() || 'Fill in the name above'} action="Use this photo" onCancel={() => setPicking(false)} onSave={async (blob, credit) => { setCover({ blob, credit }); setPicking(false) }}>
          <h3>Find a photo for the page</h3>
          <p>This searches Wikimedia Commons for photos that may be published.</p>
        </Cover>
      ) : <div className="row"><button type="button" className="secondary" onClick={() => setPicking(true)}>{cover ? 'Pick another photo' : 'Pick a photo for the page'}</button><span className="small">{cover ? `Photo: ${cover.credit.text}` : 'Optional. Someone picks one later if you skip this.'}</span></div>}
      <Tick on={allowed} change={setAllowed}>This is a public figure who is 18 or older, not a private person.</Tick>
      <button type="button" className="primary" disabled={!allowed || text.name.trim().length < 2 || state === 'busy' || picking} onClick={send}>{state === 'busy' ? 'Sending' : 'Send for approval'}</button>
      {problem && <p className="notice" role="alert">{problem}</p>}
    </section>
  )
}
