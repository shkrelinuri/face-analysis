import type { Check, PhotoKind } from '../types'

export type FaceFacts = {
  faces: number
  turn: number
  tilt: number
  /** Face width as a share of photo width */
  size: number
  /** 0 (black) to 255 (white), measured on the face */
  brightness: number
  /** Brightness difference between the two halves of the face */
  sideLight: number
  sharpness: number
  /** Smaller side of the photo in pixels */
  resolution: number
}

/** Turns what was measured in a photo into short, practical feedback. */
export function checkPhoto(kind: PhotoKind, facts: FaceFacts): Check[] {
  if (facts.faces === 0) {
    return kind === 'front'
      ? [{ level: 'bad', text: 'No face found. Use a clear photo that shows your whole face.' }]
      : [{ level: 'warn', text: "We couldn't check this one automatically, which is common for full profiles. Make sure your whole face is visible." }]
  }

  const checks: Check[] = []
  const add = (ok: boolean, good: string, warn: string) => checks.push(ok ? { level: 'good', text: good } : { level: 'warn', text: warn })
  const turn = Math.abs(facts.turn)

  if (facts.faces > 1) checks.push({ level: 'bad', text: 'More than one face found. Use a photo with only you in it.' })
  if (kind === 'front') add(turn <= 12, 'Facing the camera', 'Your head is turned. Look straight at the camera.')
  else add(turn >= 28, 'Turned to the side', 'This looks like a front photo. Turn your head to the side.')
  if (kind === 'front' && Math.abs(facts.tilt) > 8) checks.push({ level: 'warn', text: 'Your head is tilted. Keep it level.' })
  if (facts.size < 0.18) checks.push({ level: 'warn', text: 'Your face is small in the photo. Move closer.' })

  if (facts.brightness < 70) checks.push({ level: 'warn', text: 'The photo is dark. Face a window or step outside.' })
  else if (facts.brightness > 215) checks.push({ level: 'warn', text: 'The photo is too bright. Avoid direct light on your face.' })
  else if (kind === 'front' && facts.sideLight > 45) checks.push({ level: 'warn', text: 'One side of your face is much darker. Turn towards the light.' })
  else checks.push({ level: 'good', text: 'Good light' })

  add(facts.sharpness >= 12 && facts.resolution >= 400, 'Sharp enough', 'The photo is blurry or small. Hold the phone still and wipe the lens.')
  return checks
}
