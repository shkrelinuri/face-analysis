// The averages every face is compared with, and how far ordinary people are from them: [average, spread].
// All of them were read by FaceScore itself, with the same points and the same corrections as your photos, so a
// habit of the point finder is in the average too and cancels out.
// Front: 121 men and 116 women from three photo sets. Every background counts the same, although most of these
// people are European. The averages of the smaller groups are pulled a little toward the rest, because a few people
// move an average easily. Where backgrounds or photo sets differ, the spread is wider.
// Side: 102 adults from the London set, photographed exactly from the side. The skull comes from the 42 with short hair,
// because buns and ponytails hide it. Every background counts the same here too. The difference between men and women is halfway between these people and the
// profile studies in STUDIES, for the skull from the studies alone. One studio shows less variety than ordinary photos,
// so the spread lies between theirs and that of 300 drawn heads, which the side was compared with before.
import type { Norm, Reference } from './measure.ts'

type Pair = [average: number, spread: number]
type Average = { male: Pair; female: Pair; source: 'faces' | 'profiles' }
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
  nasofrontal: { male: [138.8, 8.419], female: [141.6, 8.419], source: 'profiles' },
  dorsum: { male: [181.5, 7.319], female: [177.6, 7.319], source: 'profiles' },
  noseAngle: { male: [88.9, 10.78], female: [91.46, 10.78], source: 'profiles' },
  nasolabial: { male: [114.2, 12.29], female: [116.1, 12.29], source: 'profiles' },
  noseDepth: { male: [37.78, 5.401], female: [37.98, 5.401], source: 'profiles' },
  wingDepth: { male: [50.92, 5.398], female: [48.9, 5.398], source: 'profiles' },
  nasofacial: { male: [32.2, 3.766], female: [31.48, 3.766], source: 'profiles' },
  upperLipAhead: { male: [8.895, 3.699], female: [8.444, 3.699], source: 'profiles' },
  lowerLipAhead: { male: [10.51, 3.822], female: [9.786, 3.822], source: 'profiles' },
  upperLipLine: { male: [-5.772, 4.752], female: [-5.204, 4.752], source: 'profiles' },
  lipLine: { male: [-1.794, 5.639], female: [-1.007, 5.639], source: 'profiles' },
  mentolabial: { male: [139.5, 10.99], female: [141, 10.99], source: 'profiles' },
  chinAhead: { male: [7.572, 5.257], female: [5.623, 5.257], source: 'profiles' },
  jawAngle: { male: [128.7, 5.9], female: [129.8, 5.9], source: 'profiles' },
  neckAngle: { male: [100.8, 9.694], female: [98.16, 9.694], source: 'profiles' },
  chinHeight: { male: [2.068, 0.399], female: [2.12, 0.399], source: 'profiles' },
  throatLength: { male: [36.3, 4.816], female: [37.3, 4.816], source: 'profiles' },
  convexity: { male: [167.6, 5.99], female: [167.6, 5.99], source: 'profiles' },
  totalConvexity: { male: [142, 6.028], female: [141.9, 6.028], source: 'profiles' },
  middleAngle: { male: [26.28, 2.499], female: [27.7, 2.499], source: 'profiles' },
  lowerAngle: { male: [32.72, 3.037], female: [31.72, 3.037], source: 'profiles' },
  faceDepth: { male: [95.97, 7.973], female: [95.05, 7.973], source: 'profiles' },
  faceToHead: { male: [56.34, 3.53], female: [54.44, 3.53], source: 'profiles' },
  skullHeight: { male: [66.72, 5.785], female: [67.79, 5.785], source: 'profiles' },
  faceToSkull: { male: [85.4, 8.206], female: [80.95, 8.206], source: 'profiles' },
  behindEar: { male: [51.99, 3.604], female: [51.99, 3.604], source: 'profiles' },
  aboveBrows: { male: [40.87, 3.435], female: [42.02, 3.435], source: 'profiles' },
  headShape: { male: [1.088, 0.05716], female: [1.071, 0.05716], source: 'profiles' },
  foreheadSlope: { male: [17.18, 8.048], female: [13.18, 8.048], source: 'profiles' },
  noseTurn: { male: [34.3, 9.796], female: [36.39, 9.796], source: 'profiles' },
  noseOut: { male: [31.28, 4.935], female: [30.81, 4.935], source: 'profiles' },
  jawPlane: { male: [18.24, 4.348], female: [18.64, 4.348], source: 'profiles' },
  chinBack: { male: [7.775, 3.803], female: [6.418, 3.803], source: 'profiles' },
  mouthToJaw: { male: [63.71, 4.911], female: [63.58, 4.911], source: 'profiles' },
  eyeDepth: { male: [9.873, 3.485], female: [9.378, 3.485], source: 'profiles' },
  browOverEye: { male: [11.02, 3.411], female: [10.04, 3.411], source: 'profiles' },
  eyeToEar: { male: [69.45, 5.482], female: [70.59, 5.482], source: 'profiles' },
  zAngle: { male: [100.1, 6.623], female: [101.3, 6.623], source: 'profiles' },
  earLength: { male: [53.62, 5.26], female: [53.31, 5.26], source: 'profiles' },
  earTilt: { male: [17.7, 4.705], female: [17.95, 4.705], source: 'profiles' },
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
  zAngle: { european: -0.41, african: 0.68, eastAsian: 0.41, westAsian: -0.41 },
}
