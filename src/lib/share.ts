import type { SavedReport } from '../types'

const NOTE = 'AI-generated opinion, not an objective measure of attractiveness or personal worth.'

export function reportText({ date, report }: SavedReport) {
  return [
    `FaceScore report, ${new Date(date).toLocaleDateString()}`,
    `Overall impression: ${report.overallScore.toFixed(1)} / 10`,
    report.summary,
    '',
    ...report.sections.map((s) => `${s.title}: ${s.score.toFixed(1)}. ${s.note}`),
    '',
    'Tips for your next photo:',
    ...report.tips.map((t) => `- ${t.title}: ${t.detail}`),
    '',
    NOTE,
  ].join('\n')
}

/** Draws the report as a picture, without the photos. */
export async function reportImage({ date, report }: SavedReport): Promise<Blob> {
  await document.fonts.ready
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1920
  const context = canvas.getContext('2d')!
  const margin = 80, width = canvas.width - margin * 2
  let y = 130

  context.fillStyle = '#111d1b'
  context.fillRect(0, 0, canvas.width, canvas.height)
  const write = (text: string, size: number, color: string, weight = 400, gap = 1.4) => {
    context.font = `${weight} ${size}px "Space Grotesk", sans-serif`
    context.fillStyle = color
    let line = ''
    for (const word of text.split(/\s+/)) {
      if (line && context.measureText(`${line} ${word}`).width > width) {
        context.fillText(line, margin, y)
        y += size * gap
        line = word
      } else line = line ? `${line} ${word}` : word
    }
    context.fillText(line, margin, y)
    y += size * gap
  }

  write('FaceScore', 48, '#c8f276', 600)
  write(new Date(date).toLocaleDateString(), 28, '#a4bcb0')
  y += 110
  write(`${report.overallScore.toFixed(1)} / 10`, 150, '#ffffff', 600, 0.75)
  write(report.summary, 32, '#dfe8e2')
  y += 36
  for (const section of report.sections) {
    write(`${section.title}  ${section.score.toFixed(1)}`, 38, '#f18b6c', 600)
    write(section.note, 29, '#c8d8d0')
    y += 24
  }
  y += 16
  write(NOTE, 24, '#8fa79b')

  // Trim the empty space below the text
  const output = document.createElement('canvas')
  output.width = canvas.width
  output.height = Math.min(canvas.height, Math.round(y + 50))
  output.getContext('2d')!.drawImage(canvas, 0, 0)
  return new Promise((resolve, reject) => output.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not create the image')), 'image/png'))
}

/** Opens the phone's share sheet when there is one, otherwise downloads the picture. */
export async function shareReport(saved: SavedReport) {
  const file = new File([await reportImage(saved)], 'facescore-report.png', { type: 'image/png' })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
