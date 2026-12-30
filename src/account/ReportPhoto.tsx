import { useEffect, useState } from 'react'
import { loadAvatar, loadThumbnail } from './account'

/** The front photo of a saved report, or `own`, the photo someone added to their profile. Private files need the login, so it is fetched and not linked. */
export function ReportPhoto({ scan, own, fallback }: { scan?: string | null; own?: string | null; fallback: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    setUrl('')
    if (!scan && !own) return undefined
    let gone = false
    let made = ''
    const load = own ? loadAvatar(own) : loadThumbnail(scan!)
    load.then((link) => { made = link; if (gone) URL.revokeObjectURL(link); else setUrl(link) }).catch(() => {})
    return () => { gone = true; if (made) URL.revokeObjectURL(made) }
  }, [scan, own])
  return url ? <img src={url} alt="" /> : <span className="blank">{fallback}</span>
}
