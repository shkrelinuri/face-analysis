// Works out how far the camera was from what a phone writes into its photos. No DOM here.
import { FACE_WIDTH } from '../face/straight.ts'

/** Focal length as on a 35 mm camera, and the size the photo had when it was taken. */
export type Lens = { focal: number; width?: number; height?: number }

/** Reads the camera data at the start of a JPEG. Undefined when there is none, as in screenshots and photos from chats. */
export function readLens(file: ArrayBuffer): Lens | undefined {
  try {
    const data = new DataView(file)
    if (data.getUint16(0) !== 0xffd8) return undefined
    for (let at = 2; at < data.byteLength - 12;) {
      const [marker, size] = [data.getUint16(at), data.getUint16(at + 2)]
      if (marker === 0xffda || marker < 0xff00) return undefined
      if (marker === 0xffe1 && data.getUint32(at + 4) === 0x45786966) return readTags(data, at + 10)
      at += 2 + size
    }
  } catch { /* a cut-off or unusual file has no usable camera data */ }
  return undefined
}

function readTags(data: DataView, start: number): Lens | undefined {
  const little = data.getUint16(start) === 0x4949
  const short = (at: number) => data.getUint16(at, little)
  const long = (at: number) => data.getUint32(at, little)
  const tags = (at: number) => new Map(Array.from({ length: short(at) }, (_, index) => {
    const entry = at + 2 + index * 12
    return [short(entry), short(entry + 2) === 3 ? short(entry + 8) : long(entry + 8)]
  }))
  const details = tags(start + long(start + 4)).get(0x8769)
  if (!details) return undefined
  const found = tags(start + details)
  const focal = found.get(0xa405)
  return focal ? { focal, width: found.get(0xa002), height: found.get(0xa003) } : undefined
}

/** Distance in centimeters, or undefined when the photo was cropped or the answer makes no sense. */
export function cameraDistance({ focal, width, height }: Lens, photo: { width: number; height: number }, faceWidth: number) {
  const shape = (a: number, b: number) => Math.max(a, b) / Math.min(a, b)
  const now = shape(photo.width, photo.height)
  if (width && height ? Math.abs(shape(width, height) - now) > 0.02 : ![4 / 3, 3 / 2, 16 / 9].some((usual) => Math.abs(usual - now) < 0.02)) return undefined
  // The focal length belongs to a picture with a diagonal of 43.3 mm.
  const distance = (FACE_WIDTH * focal) / ((faceWidth / Math.hypot(photo.width, photo.height)) * 43.3)
  return distance >= 15 && distance <= 1000 ? Math.round(distance) : undefined
}
