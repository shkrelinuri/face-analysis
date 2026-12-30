// The averages every face is compared with, and how far ordinary people are from them: [average, spread].
// All of them were read by FaceScore itself, with the same points and the same corrections as your photos, so a
// habit of the point finder is in the average too and cancels out.
// Front: 121 men and 116 women from three photo sets. Every background counts the same, although most of these
// people are European. The averages of the smaller groups are pulled a little toward the rest, because a few people
// move an average easily. Where backgrounds or photo sets differ, the spread is wider.
// Side: 300 heads from a 3D model built on face scans, checked with 14 side photos of real people. The difference
// between men and women comes from the profile studies listed in SOURCES.
import type { Norm, Reference } from './measure.ts'

type Pair = [average: number, spread: number]
type Average = { male: Pair; female: Pair; source: 'faces' | 'heads' }
const norm = ([mean, sd]: Pair): Norm => ({ mean, sd })

const READ: Record<string, Average> = {
  upperThird: { male: [28.94, 2.878], female: [30.14, 2.878], source: 'faces' },
  middleThird: { male: [34.85, 1.969], female: [35.84, 1.969], source: 'faces' },
  lowerThird: { male: [36.14, 1.909], female: [33.94, 1.909], source: 'faces' },
  faceRatio: { male: [0.852, 0.0456], female: [0.8396, 0.0456], source: 'faces' },
  lowerShare: { male: [58.26, 1.764], female: [56.22, 1.764], source: 'faces' },
  middleToLower: { male: [0.9607, 0.06881], female: [1.056, 0.06881], source: 'faces' },
  templeWidth: { male: [90.64, 2.745], female: [92.14, 2.745], source: 'faces' },
  eyesInFace: { male: [64.19, 3.656], female: [65.86, 3.656], source: 'faces' },
  fwhr: { male: [1.719, 0.1192], female: [1.692, 0.1192], source: 'faces' },
  faceHeight: { male: [1.379, 0.1007], female: [1.397, 0.1007], source: 'faces' },
  cheekWidth: { male: [1.3, 0.04885], female: [1.348, 0.04885], source: 'faces' },
  earOut: { male: [11.15, 2.586], female: [8.938, 2.586], source: 'faces' },
  eyeSpacing: { male: [38.76, 2.006], female: [38.8, 2.006], source: 'faces' },
  eyeToGap: { male: [0.7955, 0.06894], female: [0.7955, 0.06894], source: 'faces' },
  eyeOpening: { male: [33.56, 3.499], female: [35.16, 3.499], source: 'faces' },
  eyeTilt: { male: [4.929, 1.931], female: [5.974, 1.931], source: 'faces' },
  pupils: { male: [46.33, 2.799], female: [47.06, 2.799], source: 'faces' },
  browHeight: { male: [64.63, 9.667], female: [72.1, 9.667], source: 'faces' },
  browTilt: { male: [5.39, 2.168], female: [7.227, 2.168], source: 'faces' },
  browToFace: { male: [62.62, 1.589], female: [63.26, 1.589], source: 'faces' },
  browLength: { male: [1.601, 0.07448], female: [1.569, 0.07448], source: 'faces' },
  browEnd: { male: [52.13, 6.338], female: [58.74, 6.338], source: 'faces' },
  noseWidth: { male: [27.95, 2.64], female: [27.32, 2.64], source: 'faces' },
  noseLength: { male: [41.74, 1.764], female: [43.78, 1.764], source: 'faces' },
  noseShape: { male: [78.51, 6.732], female: [74.39, 6.732], source: 'faces' },
  eyesToNose: { male: [0.8969, 0.06765], female: [0.9406, 0.06765], source: 'faces' },
  bridgeWidth: { male: [38.1, 2.763], female: [41.68, 2.763], source: 'faces' },
  mouthWidth: { male: [37.88, 3.367], female: [37.71, 3.367], source: 'faces' },
  mouthToNose: { male: [1.354, 0.08092], female: [1.387, 0.08092], source: 'faces' },
  mouthToPupils: { male: [81.43, 5.628], female: [80.24, 5.628], source: 'faces' },
  lips: { male: [0.3683, 0.08114], female: [0.3954, 0.08114], source: 'faces' },
  lipBalance: { male: [1.46, 0.1409], female: [1.497, 0.1409], source: 'faces' },
  mouthPlace: { male: [66.25, 2.788], female: [65.6, 2.788], source: 'faces' },
  philtrumLength: { male: [22.66, 2.87], female: [22.25, 2.87], source: 'faces' },
  mouthTilt: { male: [-0.1147, 2.338], female: [0.8107, 2.338], source: 'faces' },
  jawWidth: { male: [88.86, 2.001], female: [87.25, 2.001], source: 'faces' },
  jawToEyes: { male: [1.39, 0.08848], female: [1.329, 0.08848], source: 'faces' },
  jawToTemples: { male: [0.9855, 0.04468], female: [0.95, 0.04468], source: 'faces' },
  faceToJaw: { male: [0.9568, 0.0594], female: [0.9598, 0.0594], source: 'faces' },
  lowerToJaw: { male: [0.5571, 0.03777], female: [0.542, 0.03777], source: 'faces' },
  jawCorner: { male: [136.8, 3.289], female: [137.9, 3.289], source: 'faces' },
  jawSlope: { male: [103.8, 4.852], female: [104.9, 4.852], source: 'faces' },
  neckToJaw: { male: [90.99, 12.37], female: [85.47, 12.37], source: 'faces' },
  neckWidth: { male: [80.67, 10.98], female: [74.57, 10.98], source: 'faces' },
  chinWidth: { male: [88.5, 6.336], female: [85.14, 6.336], source: 'faces' },
  nasofrontal: { male: [141.8, 9.278], female: [145.4, 9.278], source: 'heads' },
  dorsum: { male: [183, 8.087], female: [180, 8.087], source: 'heads' },
  noseAngle: { male: [90.32, 13.42], female: [91.72, 13.42], source: 'heads' },
  nasolabial: { male: [115.2, 13.54], female: [115.6, 13.54], source: 'heads' },
  noseDepth: { male: [37.01, 6.471], female: [37.01, 6.471], source: 'heads' },
  wingDepth: { male: [50.01, 6.356], female: [49.01, 6.356], source: 'heads' },
  nasofacial: { male: [31.69, 4.209], female: [30.19, 4.209], source: 'heads' },
  upperLipAhead: { male: [7.727, 3.972], female: [7.727, 3.972], source: 'heads' },
  lowerLipAhead: { male: [9.287, 4.035], female: [8.287, 4.035], source: 'heads' },
  upperLipLine: { male: [-6.254, 5.65], female: [-5.254, 5.65], source: 'heads' },
  lipLine: { male: [-2.615, 6.215], female: [-1.815, 6.215], source: 'heads' },
  mentolabial: { male: [143.4, 11.81], female: [143.7, 11.81], source: 'heads' },
  chinAhead: { male: [7.24, 5.554], female: [5.74, 5.554], source: 'heads' },
  jawAngle: { male: [130.4, 3.821], female: [134.1, 3.821], source: 'heads' },
  neckAngle: { male: [98.61, 10.73], female: [96.41, 10.73], source: 'heads' },
  chinHeight: { male: [2.026, 0.4193], female: [2.026, 0.4193], source: 'heads' },
  throatLength: { male: [33.89, 4.793], female: [33.89, 4.793], source: 'heads' },
  convexity: { male: [168.7, 6.649], female: [170.2, 6.649], source: 'heads' },
  totalConvexity: { male: [143.3, 6.543], female: [144.6, 6.543], source: 'heads' },
  middleAngle: { male: [27.49, 2.708], female: [28.99, 2.708], source: 'heads' },
  lowerAngle: { male: [33.01, 3.101], female: [31.01, 3.101], source: 'heads' },
  faceDepth: { male: [94.27, 8.854], female: [92.27, 8.854], source: 'heads' },
  faceToHead: { male: [60.17, 3.824], female: [58.27, 3.824], source: 'heads' },
  skullHeight: { male: [69.83, 5.789], female: [70.63, 5.789], source: 'heads' },
  faceToSkull: { male: [85.39, 5.9], female: [81.39, 5.9], source: 'heads' },
  behindEar: { male: [50.09, 3.913], female: [50.09, 3.913], source: 'heads' },
  aboveBrows: { male: [39.45, 2.499], female: [40.45, 2.499], source: 'heads' },
  headShape: { male: [1.15, 0.06789], female: [1.13, 0.06789], source: 'heads' },
  foreheadSlope: { male: [14.92, 8.219], female: [10.92, 8.219], source: 'heads' },
  noseTurn: { male: [32.76, 11.93], female: [34.76, 11.93], source: 'heads' },
  noseOut: { male: [28.42, 5.819], female: [28.42, 5.819], source: 'heads' },
  jawPlane: { male: [19.6, 4.729], female: [21.1, 4.729], source: 'heads' },
  chinBack: { male: [5.195, 4.071], female: [5.195, 4.071], source: 'heads' },
  mouthToJaw: { male: [60.85, 5.451], female: [60.85, 5.451], source: 'heads' },
  eyeDepth: { male: [9.728, 4.019], female: [9.728, 4.019], source: 'heads' },
  browOverEye: { male: [10.12, 3.641], female: [9.319, 3.641], source: 'heads' },
  eyeToEar: { male: [68.63, 6.323], female: [68.63, 6.323], source: 'heads' },
  zAngle: { male: [101.5, 7.362], female: [101.5, 7.362], source: 'heads' },
  earLength: { male: [52.24, 5.518], female: [52.24, 5.518], source: 'heads' },
  earTilt: { male: [15.41, 5.126], female: [15.41, 5.126], source: 'heads' },
}
export const AVERAGES: Record<string, { source: Average['source']; norm: Record<Reference, Norm> }> = Object.fromEntries(Object.entries(READ).map(([id, { male, female, source }]) => [id, { source, norm: { male: norm(male), female: norm(female) } }]))

/** Only used when someone picks one. Without it, everyone is compared with the same general averages. */
export const BACKGROUNDS = [
  { id: 'african', label: 'African' },
  { id: 'eastAsian', label: 'East Asian' },
  { id: 'european', label: 'European' },
  { id: 'westAsian', label: 'Middle Eastern or South Asian' },
] as const
export type Background = (typeof BACKGROUNDS)[number]['id']
export const isBackground = (value: unknown): value is Background => BACKGROUNDS.some(({ id }) => id === value)

/** The average moves only this far toward the chosen background, so the scale stays one scale for everyone. */
export const MOVE = 0.5
/** The few measurements that really differ, and how far a background is from the general average, in spreads. */
export const DIFFERENT: Record<string, Partial<Record<Background, number>>> = {
  eyeSpacing: { european: -0.67, eastAsian: 0.77 },
  eyeToGap: { european: 0.66, eastAsian: -0.73 },
  eyeOpening: { european: 0.39, eastAsian: 0.43, westAsian: -0.62 },
  eyeTilt: { european: -0.43, eastAsian: 0.6, westAsian: -0.44 },
  noseWidth: { european: -0.55, african: 0.84, eastAsian: -0.54, westAsian: -0.31 },
  noseShape: { european: -0.63, african: 0.79, eastAsian: -0.46 },
  eyesToNose: { african: -0.72, eastAsian: 0.76 },
  mouthWidth: { european: -0.53, african: 0.81, eastAsian: -0.55 },
  lips: { european: -0.71, african: 0.91, westAsian: -0.5 },
  philtrumLength: { european: 0.65, african: -0.62 },
  nasofrontal: { european: 0.29, african: -0.59, westAsian: 0.29 },
  nasolabial: { european: 0.41, african: -0.69, westAsian: 0.41 },
  nasofacial: { african: 0.64, eastAsian: -0.86 },
  upperLipAhead: { european: -0.38, african: 0.63, westAsian: -0.38 },
  lowerLipAhead: { european: -0.37, african: 0.62, westAsian: -0.37 },
  upperLipLine: { european: -0.89, african: 0.89, eastAsian: 0.89, westAsian: -0.89 },
  lipLine: { european: -0.8, african: 0.8, eastAsian: 0.8, westAsian: -0.8 },
  zAngle: { european: 0.41, african: -0.68, eastAsian: -0.41, westAsian: 0.41 },
}
