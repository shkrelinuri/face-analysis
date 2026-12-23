const MAX_SIDE = 1600

/**
 * Shrinks a photo and re-saves it as JPEG. Uploads get smaller and faster,
 * and hidden data such as the GPS location is dropped before anything is sent.
 */
export async function preparePhoto(file: File): Promise<{ file: File; canvas: HTMLCanvasElement }> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale)
    canvas.height = Math.round(image.naturalHeight * scale)
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Could not process the photo')), 'image/jpeg', 0.9)
    })
    return { file: new File([blob], 'photo.jpg', { type: 'image/jpeg' }), canvas }
  } finally {
    URL.revokeObjectURL(url)
  }
}
