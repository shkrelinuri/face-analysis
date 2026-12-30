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
  nasofrontal: { male: [141.8, 9.83], female: [145.4, 9.83], source: 'heads' },
  dorsum: { male: [183.5, 7.369], female: [180.5, 7.369], source: 'heads' },
  noseAngle: { male: [90.18, 12.71], female: [91.58, 12.71], source: 'heads' },
  nasolabial: { male: [115.7, 14.03], female: [116.1, 14.03], source: 'heads' },
  noseDepth: { male: [37.62, 7.008], female: [37.62, 7.008], source: 'heads' },
  wingDepth: { male: [50.75, 7.03], female: [49.75, 7.03], source: 'heads' },
  nasofacial: { male: [31.6, 4.287], female: [30.1, 4.287], source: 'heads' },
  upperLipAhead: { male: [7.71, 3.725], female: [7.71, 3.725], source: 'heads' },
  lowerLipAhead: { male: [9.315, 4.227], female: [8.315, 4.227], source: 'heads' },
  upperLipLine: { male: [-6.292, 5.759], female: [-5.292, 5.759], source: 'heads' },
  lipLine: { male: [-2.661, 6.126], female: [-1.861, 6.126], source: 'heads' },
  mentolabial: { male: [143.9, 11.65], female: [144.2, 11.65], source: 'heads' },
  chinAhead: { male: [6.843, 5.656], female: [5.343, 5.656], source: 'heads' },
  jawAngle: { male: [129.5, 4.067], female: [133.2, 4.067], source: 'heads' },
  neckAngle: { male: [98.79, 10.4], female: [96.59, 10.4], source: 'heads' },
  chinHeight: { male: [1.949, 0.4211], female: [1.949, 0.4211], source: 'heads' },
  throatLength: { male: [33.6, 4.852], female: [33.6, 4.852], source: 'heads' },
  convexity: { male: [168.5, 7.148], female: [170, 7.148], source: 'heads' },
  totalConvexity: { male: [142.8, 6.05], female: [144.1, 6.05], source: 'heads' },
  middleAngle: { male: [27.42, 2.755], female: [28.92, 2.755], source: 'heads' },
  lowerAngle: { male: [33.11, 3.252], female: [31.11, 3.252], source: 'heads' },
  faceDepth: { male: [94.34, 8.111], female: [92.34, 8.111], source: 'heads' },
  faceToHead: { male: [60.23, 4.018], female: [58.33, 4.018], source: 'heads' },
  skullHeight: { male: [70.03, 5.734], female: [70.83, 5.734], source: 'heads' },
  faceToSkull: { male: [84.72, 5.136], female: [80.72, 5.136], source: 'heads' },
  behindEar: { male: [50.17, 4.072], female: [50.17, 4.072], source: 'heads' },
  aboveBrows: { male: [39.81, 2.591], female: [40.81, 2.591], source: 'heads' },
  headShape: { male: [1.155, 0.07515], female: [1.135, 0.07515], source: 'heads' },
  foreheadSlope: { male: [15.22, 8.292], female: [11.22, 8.292], source: 'heads' },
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
  nasofrontal: { european: 0.27, african: -0.56, westAsian: 0.27 },
  nasolabial: { european: 0.4, african: -0.67, westAsian: 0.4 },
  nasofacial: { african: 0.63, eastAsian: -0.84 },
  upperLipAhead: { european: -0.4, african: 0.67, westAsian: -0.4 },
  lowerLipAhead: { european: -0.35, african: 0.59, westAsian: -0.35 },
  upperLipLine: { european: -0.87, african: 0.87, eastAsian: 0.87, westAsian: -0.87 },
  lipLine: { european: -0.82, african: 0.82, eastAsian: 0.82, westAsian: -0.82 },
}
