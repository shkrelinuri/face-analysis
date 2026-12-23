import { useRef } from 'react'
import { ArrowRight, Plus, X } from 'lucide-react'
import type { Photo } from '../types'

type Props = { title: string; description: string; photo: Photo | null; onFile: (file?: File) => void; onRemove: () => void }

export function PhotoSlot({ title, description, photo, onFile, onRemove }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div className="photo-cell">
      <button className={`photo-slot ${photo ? 'has-photo' : ''}`} onClick={() => inputRef.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); onFile(event.dataTransfer.files[0]) }}>
        {photo
          ? <><img className="photo-preview" src={photo.preview} alt={`${title} photo preview`} /><span className="photo-replace"><Plus size={13} /> Replace</span><span className="photo-meta">{photo.width} × {photo.height}</span></>
          : <><span className="slot-plus"><Plus size={18} /></span><span className="slot-title">{title}</span><span className="slot-description">{description}</span><span className="slot-prompt">ADD A PHOTO <ArrowRight size={12} /></span></>}
      </button>
      {photo && <button className="photo-remove" onClick={onRemove} aria-label={`Remove ${title} photo`}><X size={16} /></button>}
      {/* The value is cleared so the same photo can be chosen again after removing it */}
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={(event) => { onFile(event.target.files?.[0]); event.target.value = '' }} />
    </div>
  )
}
