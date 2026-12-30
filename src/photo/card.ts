import { GROUPS } from '../face/measure'
import { PILLARS, standing, type Rating } from '../face/pillars'
import { openImage } from '../analysis/detect'
import { radarPoint } from '../components/Radar'
import type { Box } from './photo'

type Card = { rating: Rating; photo?: { url: string; crop: Box }; hideEyes?: { x: number; y: number; width: number; height: number; angle: number } }

const [INK, DEEP, LINE, SOFT] = ['#ffffff', '#1f38e5', '#ffdc3d', '#d3daff']
const FONT = "'Mona Sans Variable', Arial, sans-serif"

/** Draws the result as a picture for sharing. */
export async function drawCard({ rating, photo, hideEyes }: Card): Promise<Blob> {
  await document.fonts.ready
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const context = canvas.getContext('2d')!
  const text = (value: string, x: number, y: number, size: number, weight = 500, color = INK, align: CanvasTextAlign = 'left') => {
    context.font = `${weight} ${size}px ${FONT}`
    context.fillStyle = color
    context.textAlign = align
    context.fillText(value, x, y)
  }
  context.fillStyle = DEEP
  context.fillRect(0, 0, 1080, 1350)

  if (photo) {
    const image = await openImage(photo.url)
    const [left, top, width, height] = photo.crop
    const size = Math.min(width, height * (460 / 575))
    context.drawImage(image, left + (width - size) / 2, top, size, size * 1.25, 60, 60, 460, 575)
    if (hideEyes) {
      const scale = 460 / size
      context.save()
      context.beginPath()
      context.rect(60, 60, 460, 575)
      context.clip()
      context.translate(60 + (hideEyes.x - left - (width - size) / 2) * scale, 60 + (hideEyes.y - top) * scale)
      context.rotate(hideEyes.angle)
      context.fillStyle = DEEP
      context.fillRect((-hideEyes.width / 2) * scale, (-hideEyes.height / 2) * scale, hideEyes.width * scale, hideEyes.height * scale)
      context.restore()
    }
  }

  const column = photo ? 570 : 60
  text('Overall score', column, 104, 38, 500, SOFT)
  text(rating.overall.toFixed(1), column - 8, 300, 216, 740)
  text(`out of 10, ${standing(rating).replace(/^[AH]/, (first) => first.toLowerCase())}`, column, 352, 28, 500, SOFT)
  PILLARS.forEach(({ id, label }, index) => {
    const y = 444 + index * 62
    const score = rating.pillars[id]
    context.fillStyle = '#6b7df5'
    context.fillRect(column, y - 43, 1020 - column, 2)
    text(label, column, y, 34)
    text(score === undefined ? 'n/a' : score.toFixed(1), 1020, y, 40, 700, INK, 'right')
  })

  context.save()
  context.translate(540, 968)
  const shape = (share: (index: number) => number) => {
    context.beginPath()
    GROUPS.forEach((_, index) => context.lineTo(...radarPoint(index, share(index), 235)))
    context.closePath()
  }
  context.lineWidth = 2
  context.strokeStyle = '#6b7df5'
  for (const share of [0.25, 0.5, 0.75, 1]) { shape(() => share); context.stroke() }
  shape((index) => (rating.groups[GROUPS[index].id] ?? 0) / 100)
  context.fillStyle = 'rgb(255 255 255 / .2)'
  context.fill()
  context.lineWidth = 5
  context.strokeStyle = LINE
  context.stroke()
  GROUPS.forEach(({ id, label }, index) => {
    const [x, y] = radarPoint(index, 1, 235)
    const align = Math.abs(x) < 5 ? 'center' : x > 0 ? 'left' : 'right'
    const [tx, ty] = [x + Math.sign(Math.round(x)) * 18, Math.abs(x) < 5 ? (y < 0 ? y - 54 : y + 40) : y]
    text(label, tx, ty, 30, 500, SOFT, align)
    text(rating.groups[id] === undefined ? 'n/a' : `${rating.groups[id]}%`, tx, ty + 36, 36, 720, INK, align)
  })
  context.restore()
  text('FaceScore', 60, 1312, 34, 720)
  text('shkrelinuri.github.io/facescore', 1020, 1312, 28, 500, SOFT, 'right')
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be made.'))), 'image/png'))
}
