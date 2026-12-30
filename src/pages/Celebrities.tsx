import { useState } from 'react'
import { accountsOn, changeCover, deleteCelebrity, type Celebrity, type Submission } from '../account/account'
import { combined, rateBody } from '../face/body'
import { Cover } from '../components/Cover'
import { Breakdown } from '../components/Breakdown'
import { PillarRows, level } from '../components/PillarRows'
import { type Reference } from '../face/measure'
import { PILLARS, standing, type Pillar } from '../face/pillars'
import { Waiting } from './Waiting'

type Props = { list: Celebrity[]; state: 'loading' | 'here' | 'missing'; id?: string; owner: boolean; onOpen: (id?: string) => void; onStart: () => void; onChanged: () => void; onCheck: (sent: Submission) => void }
type Order = 'overall' | Pillar | 'name'

const scoreOf = (star: Celebrity, order: Order) => (order === 'overall' || order === 'name' ? star.rating.overall : star.rating.pillars[order] ?? 0)

export function Celebrities({ list, state, id, owner, onOpen, onStart, onChanged, onCheck }: Props) {
  const [text, setText] = useState('')
  const [who, setWho] = useState<Reference | 'all'>('all')
  const [order, setOrder] = useState<Order>('overall')
  const [person, part] = (id ?? '').split('/')
  const star = list.find((item) => item.id === person)
  const pillar = PILLARS.find((item) => item.id === part)?.id
  if (star && pillar) return <StarPillar star={star} pillar={pillar} onOpen={onOpen} onStart={onStart} />
  if (star) return <Star star={star} onPillar={(next) => onOpen(`${star.id}/${next}`)} owner={owner} onBack={() => onOpen()} onStart={onStart} onChanged={onChanged} />

  const shown = list
    .filter((item) => (who === 'all' || item.reference === who) && item.name.toLowerCase().includes(text.trim().toLowerCase()))
    .sort((a, b) => (order === 'name' ? a.name.localeCompare(b.name) : scoreOf(b, order) - scoreOf(a, order)))
  return (
    <section className="page stars">
      <h1>Celebs</h1>
      <p className="lead">Well-known faces, measured from one front and one side photo with the same method as yours.</p>
      {owner && <Waiting onCheck={onCheck} onChanged={onChanged} />}
      {!owner && accountsOn && (
        <div className="owner-note">
          <h2>Someone missing?</h2>
          <p>Measure them with a front and a side photo. At the end of the report, press <b>Suggest a celeb</b>. No account needed. It shows up here once it is checked.</p>
          <button type="button" className="secondary" onClick={onStart}>Measure a celebrity</button>
        </div>
      )}
      {owner && (
        <div className="owner-note">
          <h2>Add someone</h2>
          <p>On the photo step you can search Wikimedia Commons and pick a front and a side photo. Then measure the person like any other face. At the end of the report you will find <b>Add this face to Celebs</b>. Only you see it.</p>
          <button type="button" className="primary" onClick={onStart}>Measure a celebrity</button>
        </div>
      )}
      {list.length > 0 && (
        <div className="star-tools">
          <input type="search" aria-label="Search by name" placeholder="Search by name" value={text} onChange={(event) => setText(event.target.value)} />
          <div className="segment" role="group" aria-label="Show">{([['all', 'All'], ['male', 'Men'], ['female', 'Women']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={who === value} onClick={() => setWho(value)}>{label}</button>)}</div>
          <label className="pick">Sort by <select value={order} onChange={(event) => setOrder(event.target.value as Order)}><option value="overall">overall score</option>{PILLARS.map((pillar) => <option key={pillar.id} value={pillar.id}>{pillar.label.toLowerCase()}</option>)}<option value="name">name</option></select></label>
        </div>
      )}
      {list.length > 0 && !shown.length && <p className="empty">Nobody by that name yet.</p>}
      {!list.length && state !== 'here' && <p className="empty" role="status">{state === 'loading' ? 'Loading the faces…' : 'The faces could not be loaded. Refresh the page to try again.'}</p>}
      {!list.length && state === 'here' && !owner && <p className="empty">The first faces are being measured. Come back soon.</p>}
      <ul className="star-grid">
        {shown.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => onOpen(item.id)}>
              <img src={item.photo.cover} alt="" loading="lazy" />
              <span><b>{item.name}</b><small>{item.known_for}</small></span>
              <strong>{scoreOf(item, order).toFixed(1)}</strong>
            </button>
          </li>
        ))}
      </ul>
      {list.length > 0 && <p className="small">Scores depend on the photo: a lens, a pose or makeup changes them. They are estimates of proportions, not opinions about anyone, and nobody shown here has endorsed this site.</p>}
    </section>
  )
}

/** Puts a free photo on a celebrity's page. The measurements and the scores stay the same. */
function ChangeCover({ star, onDone, onCancel }: { star: Celebrity; onDone: () => void; onCancel: () => void }) {
  const free = Boolean(star.photo.front) && [star.front_credit, star.side_credit].every((credit) => credit.includes('Wikimedia Commons'))
  const [remove, setRemove] = useState(!free)
  return (
    <Cover
      name={star.name} title={`New cover for ${star.name}`} action="Save the cover" onCancel={onCancel}
      onSave={async (picture, credit) => { await changeCover(star.id, picture, credit, Boolean(star.photo.front) && !remove); onDone() }}
      extra={star.photo.front && <label className="keep"><input type="checkbox" checked={remove} onChange={(event) => setRemove(event.target.checked)} /><span>Also delete the front and side photos I measured from the site. Do this when they are not free to publish. The scores stay, but the photos can&apos;t be brought back.</span></label>}
    >
      <h2>Change the cover photo</h2>
      <p>Only you see this. It searches Wikimedia Commons for photos you may publish, and fills in the credit. The report and the scores stay the same.</p>
    </Cover>
  )
}

function Star({ star, owner, onPillar, onBack, onStart, onChanged }: { star: Celebrity; owner: boolean; onPillar: (pillar: Pillar) => void; onBack: () => void; onStart: () => void; onChanged: () => void }) {
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState('')
  const [changing, setChanging] = useState(false)
  const { rating, photo, body } = star
  const total = combined(rating.overall, rateBody(body, star.reference), star.reference)
  const links = [...(photo.own && star.cover_source ? [['Cover photo page', star.cover_source]] : []), ...(photo.front ? star.source.split(' ').filter(Boolean).map((link, index, all) => [all.length < 2 ? 'Where the photos are from' : index ? 'Side photo page' : 'Front photo page', link]) : [])]
  return (
    <section className="page star">
      <button type="button" className="text" onClick={onBack}>All celebs</button>
      <div className="star-top">
        <div className="star-photos">
          {photo.own && <figure className="cover"><img src={photo.cover} alt={star.name} /><figcaption>Photo: {star.cover_credit}</figcaption></figure>}
          {photo.front && (['front', 'side'] as const).map((view) => <figure key={view}><img src={photo[view]} alt={`${star.name}, ${view}`} /><figcaption>Photo: {star[`${view}_credit`]}</figcaption></figure>)}
        </div>
        <div className="star-text">
          <h1>{star.name}</h1>
          {star.known_for && <p className="lead">{star.known_for}</p>}
          <p className="score"><strong>{rating.overall.toFixed(1)}</strong><span>out of 10, {standing(rating).replace(/^[AH]/, (first) => first.toLowerCase())}</span></p>
          <PillarRows pillars={rating.pillars} ahead={rating.ahead} reference={star.reference} onChoose={onPillar} />
          <p className="small">Press one to see what it is made of.</p>
          {total !== undefined && <p className="both">With height and build <b>{total.toFixed(1)}</b> {body.height} cm</p>}
        </div>
      </div>
      <div className="row"><button type="button" className="primary big" onClick={onStart}>Measure my face</button>{links.map(([label, link]) => <a key={label} href={link} rel="noopener">{label}</a>)}</div>
      <p className="small">{photo.front ? `Measured from ${photo.own ? 'the front and side photos' : 'these two photos'}.` : 'Measured from a front and a side photo that are not shown here. The picture above is only the cover.'} An estimate of proportions, not an opinion about the person, who has not endorsed this site.</p>
      {owner && (changing
        ? <ChangeCover star={star} onDone={() => { setChanging(false); onChanged() }} onCancel={() => setChanging(false)} />
        : <button type="button" className="secondary" onClick={() => setChanging(true)}>Change the cover photo</button>)}
      {owner && (asking
        ? <div className="ask"><p>Remove {star.name}?</p><button type="button" className="remove" onClick={async () => { try { await deleteCelebrity(star.id); onChanged(); onBack() } catch (error) { setProblem((error as Error).message) } }}>Remove</button><button type="button" className="secondary" onClick={() => setAsking(false)}>Keep</button></div>
        : <button type="button" className="text" onClick={() => setAsking(true)}>Remove from Celebs</button>)}
      {problem && <p className="notice" role="alert">{problem}</p>}
    </section>
  )
}

/** One pillar of a celebrity on its own page. */
function StarPillar({ star, pillar, onOpen, onStart }: { star: Celebrity; pillar: Pillar; onOpen: (id?: string) => void; onStart: () => void }) {
  const { rating, photo } = star
  const about = PILLARS.find((item) => item.id === pillar)!
  const [score, ahead] = [rating.pillars[pillar], rating.ahead[pillar]]
  return (
    <section className="page star">
      <nav className="crumbs" aria-label="Where you are">
        <button type="button" className="text" onClick={() => onOpen()}>Celebs</button><span aria-hidden="true">/</span>
        <button type="button" className="text" onClick={() => onOpen(star.id)}>{star.name}</button><span aria-hidden="true">/</span>
        <span aria-current="page">{about.label}</span>
      </nav>
      <div className="star-top pillar-top">
        <img src={photo.cover} alt={star.name} />
        <div>
          <h1>{about.label}</h1>
          <p className="score"><strong>{score?.toFixed(1) ?? 'n/a'}</strong><span>out of 10{ahead !== undefined && `, ${standing({ above: ahead }).replace(/^H/, 'h')}`}</span></p>
        </div>
        <p className="about">{about.explain}</p>
      </div>
      <div className="tabs pillar-tabs" role="group" aria-label="Pillar">
        {PILLARS.map(({ id, label }) => <button key={id} type="button" aria-pressed={pillar === id} onClick={() => onOpen(`${star.id}/${id}`)}>{label}{rating.pillars[id] !== undefined && <b className={level(rating.pillars[id])}>{rating.pillars[id].toFixed(1)}</b>}</button>)}
      </div>
      <Breakdown key={pillar} pillar={pillar} rating={rating} readings={star.readings} reference={star.reference} spots={star.spots} stage={star.stage} asymmetry={star.asymmetry} />
      <div className="row"><button type="button" className="primary big" onClick={onStart}>Measure my face</button></div>
      <p className="small">An estimate of proportions, not an opinion about the person, who has not endorsed this site.</p>
    </section>
  )
}
