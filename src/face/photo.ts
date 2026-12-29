// The studies measured with calipers, 3D cameras or X-rays. A point on a photo is not quite the same thing.
// For each measurement: how far ordinary photos sit from the study average, and how much wider they spread,
// both in standard deviations. Set on 22 front photos and 3 side photos of real people, and pulled toward
// "no difference" because that is a small group. The side values are the least certain.
export const PHOTO: Record<string, [shift: number, spread: number]> = {
  upperThird: [0.5, 2], middleThird: [-0.1, 1.9], lowerThird: [0.2, 1.8], faceRatio: [-0.2, 1.3],
  lowerShare: [0.5, 1.1], eyesInFace: [-0.7, 1.1], eyeSpacing: [0.5, 1.1], eyeToGap: [-0.8, 1.1],
  eyeOpening: [-0.7, 2], eyeTilt: [-0.3, 1.1], pupils: [-0.2, 1.1], browHeight: [1.2, 1.5], noseWidth: [0.5, 1.1],
  noseLength: [-0.1, 1.1], noseShape: [0.4, 1.1], eyesToNose: [-0.1, 1.1], mouthWidth: [0, 1.6],
  mouthToNose: [-0.2, 1.1], mouthToPupils: [0.2, 1.4], lips: [1.2, 1.8], lipBalance: [0.5, 1.1],
  mouthPlace: [-0.2, 1.8], philtrumLength: [-0.2, 1.1], jawWidth: [0.7, 1.1], jawToEyes: [1.1, 1.1],
  faceToJaw: [-1.3, 1.1], lowerToJaw: [-0.7, 1.1], neckToFace: [0, 1.6], middleToLower: [0.8, 1.6], nasofrontal: [0.1, 1.1],
  dorsum: [-0.4, 1.1], noseAngle: [0.8, 2], nasolabial: [0.5, 1.3], noseDepth: [0.3, 1.1], wingDepth: [0, 1.1],
  upperLipAhead: [-0.2, 1.1], lowerLipAhead: [-1.2, 1.3], mentolabial: [1.3, 2], chinAhead: [-0.5, 1.2],
  jawAngle: [-0.2, 1.1], neckAngle: [1.1, 1.1], chinHeight: [0.4, 1.1], convexity: [1.6, 1.1],
  totalConvexity: [1.4, 1.4], middleAngle: [0.2, 1.1], lowerAngle: [-1.9, 1.1], faceDepth: [-0.1, 1.1],
  faceToHead: [-1.2, 1.2], skullHeight: [-0.4, 1.1], faceToSkull: [-0.7, 1.1], behindEar: [0.8, 1.1],
  aboveBrows: [0.7, 1.1], headShape: [-0.6, 1.5],
}
