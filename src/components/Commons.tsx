import { useState, type FormEvent, type ReactNode } from 'react'

export type Credit = { text: string; page: string }
type Picture = { id: number; title: string; small: string; /** Tried in this order. */ large: string[]; credit: Credit }
type Info = { thumburl: string; url: string; width: number; mime: string; extmetadata?: Record<string, { value: string }> }

const FREE = /^(cc0|public domain|cc[ -]by([ -]sa)?[ -]\d)/i
const plain = (html = '') => (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim()

/** Photos on Wikimedia Commons that may be published again when the photographer is named. */
async function search(text: string): Promise<Picture[]> {
  const query = new URLSearchParams({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: `${text} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '40',
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '330', iiextmetadatafilter: 'Artist|LicenseShortName',
  })
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${query}`)
  if (!response.ok) throw new Error()
  const answer = await response.json()
  // A busy search still answers with status 200.
  if (answer.error) throw new Error()
  const pages = Object.values((answer.query?.pages ?? {}) as Record<string, { pageid: number; index: number; title: string; imageinfo?: Info[] }>)
  return pages.sort((a, b) => a.index - b.index).flatMap(({ pageid, title, imageinfo }) => {
    const info = imageinfo?.[0]
    const license = plain(info?.extmetadata?.LicenseShortName?.value)
    if (!info || info.mime !== 'image/jpeg' || info.width < 500 || !FREE.test(license)) return []
    return [{
      id: pageid, title: title.replace(/^File:|\.\w+$/g, ''), small: info.thumburl,
      large: [...(info.width > 1280 ? [info.thumburl.replace(/\/330px-/, '/1280px-')] : []), info.url],
      credit: { text: `${(plain(info.extmetadata?.Artist?.value) || 'Unknown photographer').slice(0, 120)}, ${license}, Wikimedia Commons`, page: `https://commons.wikimedia.org/?curid=${pageid}` },
    }]
  })
}

type Use<T extends string> = { id: T; label: string; /** Shown when it worked. */ done: string }
type Props<T extends string> = { busy: boolean; uses: Use<T>[]; start?: string; children: ReactNode; onPick: (use: T, file: File, credit: Credit) => Promise<string> }

/** Lets the owner pick free photos for the celebs page. The credit is filled in from the photo's own page. */
export function Commons<T extends string>({ busy, uses, start = '', children, onPick }: Props<T>) {
  /** Follows `start` until the owner types something else. */
  const [typed, setTyped] = useState<string>()
  const text = typed ?? start
  const [found, setFound] = useState<Picture[]>()
  const [state, setState] = useState('')
  /** What happens with the picture that was picked, shown right under it. */
  const [picked, setPicked] = useState<{ id: number; text: string; failed?: boolean }>()
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setState('Searching')
    setPicked(undefined)
    try { setFound(await search(text)); setState('') } catch { setState('Wikimedia Commons is busy right now. Try again in a minute.') }
  }
  const pick = async (use: Use<T>, picture: Picture) => {
    const tell = (text: string, failed = false) => setPicked({ id: picture.id, text, failed })
    tell('Getting the photo')
    try {
      let response: Response | undefined
      for (const url of picture.large) if (!response?.ok) response = await fetch(url).catch(() => undefined)
      if (!response?.ok) throw new Error()
      const file = new File([await response.blob()], `${use.id}.jpg`, { type: 'image/jpeg' })
      tell('Opening the photo')
      const problem = await onPick(use.id, file, picture.credit)
      tell(problem || use.done, Boolean(problem))
    } catch { tell('This photo could not be fetched. Try another one.', true) }
  }
  return (
    <section className="commons">
      {children}
      <form className="row" onSubmit={submit}>
        <input type="search" required aria-label="Who to look for" placeholder="Name, then portrait or profile" value={text} onChange={(event) => setTyped(event.target.value)} />
        <button type="submit" className="primary">Search</button>
        <span role="status">{state}</span>
      </form>
      {found && !found.length && !state && <p>No free photos found. Try the name alone.</p>}
      <ul>
        {found?.map((picture) => (
          <li key={picture.id}>
            <a href={picture.credit.page} target="_blank" rel="noopener"><img src={picture.small} alt={picture.title} loading="lazy" /></a>
            <small>{picture.credit.text}</small>
            <div>{uses.map((use) => <button key={use.id} type="button" className="text" disabled={busy || state !== ''} onClick={() => pick(use, picture)}>{use.label}</button>)}</div>
            {picked?.id === picture.id && <p className={picked.failed ? 'failed' : undefined} role="status">{picked.text}</p>}
          </li>
        ))}
      </ul>
    </section>
  )
}
