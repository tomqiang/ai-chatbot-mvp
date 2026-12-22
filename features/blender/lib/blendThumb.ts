// A .blend file carries the small picture Blender shows in its file browser, in
// a block called TEST near the start. Reads it without opening the scene.
// Returns null for compressed files and for files saved without a picture.
export interface Thumb {
  width: number
  height: number
  pixels: Uint8ClampedArray<ArrayBuffer> // RGBA, top row first
}

// The picture is one of the first blocks, so the start of the file is enough.
export const BLEND_HEAD_BYTES = 2 * 1024 * 1024

export function readBlendThumb(buffer: ArrayBuffer): Thumb | null {
  const bytes = new Uint8Array(buffer)
  const text = (at: number, length: number) => String.fromCharCode(...Array.from(bytes.subarray(at, at + length)))
  if (bytes.length < 32 || text(0, 7) !== 'BLENDER') return null
  const view = new DataView(buffer)

  // Up to 4.x: "BLENDER-v405", where - is 64-bit and _ is 32-bit, and v is
  // little-endian. From 5.0: "BLENDER17-01v0500", always 64-bit and little-endian.
  const modern = /^\d\d-\d\dv\d{4}$/.test(text(7, 10))
  const wide = modern || text(7, 1) === '-'
  const little = modern || text(8, 1) === 'v'
  let at = modern ? Number(text(7, 2)) : 12
  const headSize = modern ? 32 : wide ? 24 : 20

  for (let i = 0; i < 16 && at + headSize <= bytes.length; i++) {
    const code = text(at, 4)
    const length = modern ? Number(view.getBigInt64(at + 16, true)) : view.getInt32(at + 4, little)
    if (length < 0) return null
    const data = at + headSize
    if (code === 'TEST') {
      if (data + 8 > bytes.length) return null
      const width = view.getInt32(data, little)
      const height = view.getInt32(data + 4, little)
      const size = width * height * 4
      if (width < 1 || height < 1 || width > 1024 || height > 1024 || length < size + 8 || data + 8 + size > bytes.length) return null
      const pixels = new Uint8ClampedArray(size)
      for (let row = 0; row < height; row++) {
        const from = data + 8 + (height - 1 - row) * width * 4
        pixels.set(bytes.subarray(from, from + width * 4), row * width * 4)
      }
      return { width, height, pixels }
    }
    if (code !== 'REND') return null
    at = data + length
  }
  return null
}
