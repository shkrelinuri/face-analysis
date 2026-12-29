import { useEffect, useState } from 'react'
import { loadThumbnail } from './account'

/** The front photo of a saved report. Private files need the login, so it is fetched and not linked. */
export function ReportPhoto({ scan, fallback }: { scan?: string | null; fallback: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    setUrl('')
    if (!scan) return undefined
    let gone = false
    let made = ''
    loadThumbnail(scan).then((link) => { made = link; if (gone) URL.revokeObjectURL(link); else setUrl(link) }).catch(() => {})
    return () => { gone = true; if (made) URL.revokeObjectURL(made) }
  }, [scan])
  return url ? <img src={url} alt="" /> : <span className="blank">{fallback}</span>
}
