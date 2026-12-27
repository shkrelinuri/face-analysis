import { useRef, useState, type DragEvent } from 'react'
import type { Point, View } from '../face/measure'
import type { Box, Photo } from '../photo/photo'

type Props = {
  view: View
  photo?: Photo & { crop: Box; points: Point[] }
  busy: boolean
  /** Another photo is being read, so this canvas waits. */
  locked: boolean
  onFile: (file: File) => void
  onCamera: () => void
  onEdit: () => void
}

const TITLE = { front: 'Front photo', side: 'Side photo' }
const HOW = { front: 'Look straight ahead, mouth closed, neck visible', side: 'Turn exactly sideways, ear and jaw visible' }

/** Construction drawing of a head, shown until there is a photo. */
function Drawing({ view }: { view: View }) {
  return (
    <svg className="drawing" viewBox="0 0 400 500" aria-hidden="true">
      {view === 'front' ? (
        <>
          <path className="head-line" d="M200 78C132 78 104 132 106 206C108 292 148 384 200 384S292 292 294 206C296 132 268 78 200 78Z" />
          <path className="head-line" d="M106 212C90 206 88 226 94 252C98 270 106 276 113 270M294 212C310 206 312 226 306 252C302 270 294 276 287 270M152 358V420C140 440 92 450 60 476M248 358V420C260 440 308 450 340 476" />
          <path className="face-line" d="M130 220C142 208 164 208 176 221C162 231 144 231 130 220ZM224 221C236 208 258 208 270 220C256 231 238 231 224 221ZM126 192C142 180 164 181 180 189M220 189C236 181 258 180 274 192M192 224C190 254 178 274 182 284C190 292 210 292 218 284C222 274 210 254 208 224M168 324C184 316 194 316 200 319C206 316 216 316 232 324C216 340 184 340 168 324ZM168 324H232" />
          <path className="guide-line" d="M200 44V416M70 116H330M70 190H330M70 288H330M70 384H330" />
          {[[200, 116], [200, 190], [200, 288], [200, 384], [130, 220], [176, 221], [224, 221], [270, 220], [106, 230], [294, 230]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" />)}
        </>
      ) : (
        <>
          <path className="head-line" d="M282 164C278 104 226 72 168 78C98 86 62 138 70 204C76 250 100 276 104 316C106 360 96 410 74 470M282 164C284 182 278 190 280 200C290 222 306 242 308 252C308 262 294 264 286 268C284 276 292 284 292 292C290 298 286 298 284 300C290 306 288 316 280 322C276 332 282 342 278 356C272 374 250 378 230 374C216 372 204 380 202 396C202 424 210 446 226 470" />
          <path className="face-line" d="M250 208C258 204 266 206 270 212C264 220 254 219 250 208ZM236 190C250 178 264 180 276 186M284 300C274 300 264 300 256 304M170 222C156 208 142 224 150 248C156 264 162 276 172 270C178 262 170 250 176 240C180 232 176 226 170 222M172 272C174 314 190 346 232 374M284 262C278 256 272 258 270 266" />
          <path className="guide-line" d="M330 292L272 372M308 252L286 268M282 166L286 268L280 356M172 246L176 330L250 376" />
          {[[282, 166], [280, 200], [308, 252], [286, 268], [280, 356], [172, 246], [176, 330], [250, 376]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" />)}
        </>
      )}
    </svg>
  )
}

export function PhotoCanvas({ view, photo, busy, locked, onFile, onCamera, onEdit }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const name = TITLE[view]

  const drop = (event: DragEvent) => {
    event.preventDefault()
    setOver(false)
    const file = event.dataTransfer.files[0]
    if (file && !locked) onFile(file)
  }

  return (
    <div className="slot">
      <div
        className={`canvas${over ? ' over' : ''}${busy ? ' busy' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        {photo ? (
          <svg className="shown" preserveAspectRatio="xMidYMid slice" viewBox={photo.crop.join(' ')} role="img" aria-label={`Your ${name.toLowerCase()} with its points`}>
            <image href={photo.url} width={photo.width} height={photo.height} />
            {!busy && photo.points.map((point, index) => <circle key={index} className="tick" cx={point.x} cy={point.y} r={photo.crop[2] / 130} />)}
          </svg>
        ) : <Drawing view={view} />}

        <input ref={input} type="file" accept="image/*" hidden aria-label={name} onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onFile(file)
        }} />
        {busy ? <p className="reading-now" role="status">Finding the points</p> : (
          <button type="button" className="fill" disabled={locked} onClick={() => (photo ? onEdit() : input.current?.click())} aria-label={photo ? `Check the points on the ${name.toLowerCase()}` : `Add the ${name.toLowerCase()}`}>
            {photo
              ? <span className="fill-label">Check the points</span>
              : <><svg className="plus" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16" /></svg><span className="fill-label"><b>Add {name.toLowerCase()}</b><small>{over ? 'Let go to add it' : HOW[view]}</small></span></>}
          </button>
        )}
      </div>
      <div className="slot-tools">
        {photo && <button type="button" className="text" disabled={locked} onClick={() => input.current?.click()}>Change photo</button>}
        <button type="button" className="text" disabled={locked} onClick={onCamera}>Use camera</button>
      </div>
    </div>
  )
}
