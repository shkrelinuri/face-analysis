// Turns face landmarks and pixels into photo checks. No DOM here, so it can be tested in Node.

/** `z` is the depth in the same unit as `x`, smaller when closer to the camera. */
export type Point = { x: number; y: number; z?: number }
export type CheckId = 'light' | 'sharpness' | 'framing' | 'head' | 'eyes' | 'detail'
export type Check = { id: CheckId; label: string; score: number; measured: string; tip: string }
export type Measurement = { label: string; value: string }
export type Analysis = { score: number; verdict: string; checks: Check[]; fixFirst: Check | null; measurements: Measurement[] }

export type FaceInput = {
  /** 478 landmarks, 0 to 1 across the photo. */
  landmarks: Point[]
  /** MediaPipe blendshape scores by name. */
  blendshapes: Record<string, number>
  /** Column-major 4x4 head pose. */
  matrix: ArrayLike<number>
  photoWidth: number
  photoHeight: number
  /** Brightness (0 to 255) of the face crop, and which pixels are inside the face outline. */
  crop: { luma: Uint8ClampedArray | number[]; mask: Uint8Array | number[]; width: number; height: number }
}

export const FACE_OUTLINE = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
export const EYES = [[33, 160, 158, 133, 153, 144], [362, 385, 387, 263, 373, 380]]
export const MOUTH = [61, 40, 37, 0, 267, 270, 291, 321, 314, 17, 84, 91]

const WEIGHTS: Record<CheckId, number> = { light: 25, sharpness: 25, framing: 15, head: 15, eyes: 15, detail: 5 }

const clamp = (value: number, low = 0, high = 100) => Math.max(low, Math.min(high, value))
const degrees = (radians: number) => (radians * 180) / Math.PI
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** 100 up to `good`, then falls in a straight line to 0 at `bad`. Works in both directions. */
export function ramp(value: number, good: number, bad: number) {
  return clamp(((value - bad) / (good - bad)) * 100)
}

export function headPose(landmarks: Point[], matrix: ArrayLike<number>, aspect: number) {
  const [left, right] = [landmarks[33], landmarks[263]]
  return {
    roll: degrees(Math.atan2(right.y - left.y, (right.x - left.x) * aspect)),
    yaw: degrees(Math.atan2(matrix[8], matrix[10])),
    // A straight-on face reads about 6 degrees in this model, so that counts as level.
    pitch: degrees(Math.atan2(matrix[6], matrix[5])) - 6,
  }
}

/** Compares the two halves of the face and looks for lost detail. Skin tone does not change the score. */
export function measureLight({ luma, mask, width, height }: FaceInput['crop']) {
  const half = [0, 0]
  const counts = [0, 0]
  let black = 0
  let white = 0
  const histogram = new Array(256).fill(0)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      if (!mask[index]) continue
      const value = Math.round(luma[index])
      const side = x < width / 2 ? 0 : 1
      half[side] += (value / 255) ** 2.2
      counts[side] += 1
      histogram[value] += 1
      if (value <= 10) black += 1
      if (value >= 250) white += 1
    }
  }
  const total = counts[0] + counts[1]
  let seen = 0
  let brightest = 255
  while (brightest > 0 && seen + histogram[brightest] < total * 0.05) {
    seen += histogram[brightest]
    brightest -= 1
  }
  const stops = Math.log2((half[0] / counts[0] + 1e-4) / (half[1] / counts[1] + 1e-4))
  return { stops, black: black / total, white: white / total, brightest }
}

/**
 * Blur the crop again and see how much its edges change (after Crete et al., 2007).
 * A sharp photo changes a lot, a blurry one barely. 0 is sharp, 1 is fully blurred.
 */
export function measureBlur({ luma, width, height }: FaceInput['crop']) {
  const directional = (step: number) => {
    let before = 0
    let lost = 0
    for (let y = 5; y < height - 5; y += 1) {
      for (let x = 5; x < width - 5; x += 1) {
        const index = y * width + x
        const difference = Math.abs(luma[index] - luma[index - step])
        // Moving a 9-pixel average by one pixel only swaps its two end pixels.
        const smoothed = Math.abs(luma[index + 4 * step] - luma[index - 5 * step]) / 9
        before += difference
        lost += Math.max(0, difference - smoothed)
      }
    }
    return before ? (before - lost) / before : 1
  }
  return Math.max(directional(1), directional(width))
}

function lightCheck(input: FaceInput): Check {
  const { stops, black, white, brightest } = measureLight(input.crop)
  const uneven = Math.abs(stops)
  const parts = [ramp(uneven, 0.7, 3), ramp(white, 0.02, 0.2), ramp(black, 0.05, 0.4), ramp(brightest, 95, 25)]
  const worst = parts.indexOf(Math.min(...parts))
  const side = stops > 0 ? 'right' : 'left'
  const sides = uneven < 0.35 ? 'Both sides of the face are evenly lit' : `The face is ${(2 ** uneven).toFixed(1)}× darker on the ${side} side of the photo`
  const facts = [sides, `${Math.round(white * 100)}% of the face is pure white`, `${Math.round(black * 100)}% of the face is pure black`, 'The whole face is dark']
  const measured = parts[worst] < 80 ? facts[worst] : sides
  const tips = [
    `Turn the ${side} side toward the light, or face a window.`,
    'Part of the face is pure white. Move out of direct sun or lower the exposure.',
    'The shadows have lost their detail. Add light from the front.',
    'The face is too dark. Face a window or a lamp.',
  ]
  return { id: 'light', label: 'Light', score: Math.min(...parts), measured, tip: tips[worst] }
}

// Limits come from real portraits: untouched ones measured 0.43 to 0.54, slightly blurred copies 0.56 to 0.59.
function sharpnessCheck(input: FaceInput): Check {
  const blur = measureBlur(input.crop)
  const score = ramp(blur, 0.5, 0.76)
  const measured = score >= 80 ? 'Edges on the face are crisp' : score >= 50 ? 'Edges on the face are a little soft' : 'The face is blurry'
  return { id: 'sharpness', label: 'Sharpness', score, measured, tip: 'Tap the face to focus, hold still, and wipe the lens.' }
}

function framingCheck(input: FaceInput): Check {
  const outline = FACE_OUTLINE.map((index) => input.landmarks[index])
  const top = Math.min(...outline.map((point) => point.y))
  const bottom = Math.max(...outline.map((point) => point.y))
  const left = Math.min(...outline.map((point) => point.x))
  const right = Math.max(...outline.map((point) => point.x))
  const size = bottom - top
  const offset = Math.abs((left + right) / 2 - 0.5)
  const cutOff = top < 0 || left < 0 || right > 1 || bottom > 1
  const parts = [ramp(size, 0.28, 0.08), ramp(size, 0.68, 0.98), ramp(offset, 0.1, 0.36), cutOff ? 20 : ramp(top, 0.08, -0.04)]
  const tips = [
    'Step closer or crop in, so the face fills about half of the height.',
    'Step back a little and leave space around the head.',
    'Crop the photo so the face is closer to the center.',
    'Leave some space above the head.',
  ]
  return { id: 'framing', label: 'Framing', score: Math.min(...parts), measured: `The face fills ${Math.round(clamp(size * 100))}% of the photo height`, tip: tips[parts.indexOf(Math.min(...parts))] }
}

function headCheck(input: FaceInput): Check {
  const { roll, yaw, pitch } = headPose(input.landmarks, input.matrix, input.photoWidth / input.photoHeight)
  const parts = [ramp(Math.abs(roll), 5, 28), ramp(Math.abs(yaw), 14, 48), ramp(Math.abs(pitch), 12, 38)]
  const tips = [
    'Straighten your head or rotate the photo.',
    'Turn your face more toward the camera.',
    pitch > 0 ? 'Lift your chin a little, or lower the camera.' : 'Lower your chin a little, or raise the camera.',
  ]
  const facts = [`Tilted ${Math.round(Math.abs(roll))}°`, `turned ${Math.round(Math.abs(yaw))}°`]
  return { id: 'head', label: 'Head position', score: Math.min(...parts), measured: facts.join(', '), tip: tips[parts.indexOf(Math.min(...parts))] }
}

function eyesCheck({ blendshapes: shape }: FaceInput): Check {
  const closed = Math.max(shape.eyeBlinkLeft ?? 0, shape.eyeBlinkRight ?? 0)
  const away = Math.max(
    ((shape.eyeLookInLeft ?? 0) + (shape.eyeLookOutRight ?? 0)) / 2,
    ((shape.eyeLookOutLeft ?? 0) + (shape.eyeLookInRight ?? 0)) / 2,
    ((shape.eyeLookUpLeft ?? 0) + (shape.eyeLookUpRight ?? 0)) / 2,
    ((shape.eyeLookDownLeft ?? 0) + (shape.eyeLookDownRight ?? 0)) / 2,
  )
  const open = ramp(closed, 0.35, 0.75)
  const direct = Math.max(30, ramp(away, 0.32, 0.8))
  const measured = open < 60 ? 'At least one eye looks closed' : direct < 70 ? 'Eyes open, looking away' : 'Eyes open, looking at the camera'
  return { id: 'eyes', label: 'Eyes', score: Math.min(open, direct), measured, tip: open <= direct ? 'Take a few shots in a row and keep one with both eyes open.' : 'Look into the lens, not at the screen.' }
}

function detailCheck(input: FaceInput): Check {
  const pixels = Math.round(Math.abs(input.landmarks[454].x - input.landmarks[234].x) * input.photoWidth)
  return { id: 'detail', label: 'Detail', score: ramp(pixels, 280, 50), measured: `The face is ${pixels} pixels wide`, tip: 'Use the original photo, not a screenshot or a copy from a chat.' }
}

function measure(input: FaceInput): Measurement[] {
  const aspect = input.photoWidth / input.photoHeight
  const at = (index: number) => ({ x: input.landmarks[index].x * aspect, y: input.landmarks[index].y })
  const width = distance(at(234), at(454))
  return [
    { label: 'Face height to width', value: `${(distance(at(10), at(152)) / width).toFixed(2)} to 1` },
    { label: 'Space between the eyes', value: `${Math.round((distance(at(133), at(362)) / width) * 100)}% of face width` },
    { label: 'Brows to nose, nose to chin', value: `${(distance(at(9), at(2)) / distance(at(2), at(152))).toFixed(2)} to 1` },
  ]
}

export function analyze(input: FaceInput): Analysis {
  const checks = [lightCheck, sharpnessCheck, framingCheck, headCheck, eyesCheck, detailCheck]
    .map((check) => check(input))
    .map((check) => ({ ...check, score: Math.round(check.score) }))
  const average = checks.reduce((sum, check) => sum + check.score * WEIGHTS[check.id], 0) / 100
  const lowest = checks.reduce((low, check) => (check.score < low.score ? check : low))
  // One bad fault, like closed eyes, should not hide behind five good checks.
  const score = Math.round(average * 0.7 + Math.min(average, lowest.score) * 0.3)
  const verdict = score >= 85 ? 'Ready to post' : score >= 65 ? 'Good, but it can be better' : score >= 45 ? 'Worth another try' : 'Take this one again'
  return { score, verdict, checks, fixFirst: lowest.score < 80 ? lowest : null, measurements: measure(input) }
}
