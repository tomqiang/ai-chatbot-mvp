import { deg, landMask, type EarthData, type Place } from './model'

// The texture is illustrative grain and relief, not a reconstruction of climate or elevation.
const width = 2048, height = width / 2
function relief() {
  const field = new Float32Array(width * height)
  let seed = 128
  for (let size = 128; size >= 1; size /= 2) {
    const cols = width / size
    const noise = new Float32Array(cols * (height / size + 1))
    for (let i = 0; i < noise.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      noise[i] = (seed / 4294967296 - 0.5) * Math.pow(size, 0.32)
    }
    for (let y = 0; y < height; y++) {
      const row = Math.floor(y / size) * cols
      const fy = (y % size) / size
      for (let x = 0; x < width; x++) {
        const col = Math.floor(x / size)
        const left = row + col, right = row + (col + 1) % cols
        const f = (x % size) / size
        field[y * width + x] += (noise[left] * (1-f) + noise[right] * f) * (1-fy) +
          (noise[left+cols] * (1-f) + noise[right+cols] * f) * fy
      }
    }
  }
  return field
}

export function makeGlobe(canvas: HTMLCanvasElement, data: EarthData) {
  const ctx = canvas.getContext('2d')!
  const map = document.createElement('canvas')
  map.width = width
  map.height = height
  const flat = map.getContext('2d', {willReadFrequently:true})!
  const terrain = relief()
  const today = landMask(data, 0, flat)
  let mask = today, last = 0

  return function draw(age: number, [lon, lat]: Place, compare: boolean, moving: boolean, future: boolean) {
    if (age !== last) {
      mask = age === 0 ? today : landMask(data, age, flat)
      last = age
    }
    const d = Math.min(moving ? 444 : 1080, Math.round(canvas.clientWidth * Math.max(1.5, devicePixelRatio)))
    if (d < 2) return
    if (canvas.width !== d) canvas.width = canvas.height = d
    const image = ctx.createImageData(d, d)
    const out = image.data
    const c = Math.cos(lat * deg), s = Math.sin(lat * deg)
    const offset = (lon / 360 + 1.5) * width
    const scale = height / Math.PI
    const pixel = 2 / d
    // Inverse orthographic projection. Sample the cached map only on the near hemisphere.
    for (let y = 0; y < d; y++) {
      const v = 1 - (y + 0.5) * pixel
      for (let x = 0; x < d; x++) {
        const u = (x + 0.5) * pixel - 1
        const z2 = 1 - v*v - u*u
        if (z2 <= 0) continue
        const z = Math.sqrt(z2)
        const mx = (offset + Math.atan2(u, z*c - v*s) * scale) % width
        const my = height / 2 - Math.asin(Math.min(1, Math.max(-1, v*c + z*s))) * scale
        const i = (mx | 0) + Math.min(height - 1, my | 0) * width
        const land = mask[i] / 255
        const grain = terrain[i]
        const ridge = grain - (terrain[i-width-1] ?? grain)
        const tint = Math.min(1, Math.max(0, 0.43 + grain * 0.112 + ridge * 0.12))
        const shelf = Math.max(mask[i-5] || 0, mask[i+5] || 0, mask[i-5*width] || 0, mask[i+5*width] || 0) / 255
        const surf = shelf * (1-land)
        const light = Math.max(0, -0.48*u + 0.53*v + 0.72*z)
        const diffuse = 0.25 + 0.81 * Math.sqrt(light)
        const shine = Math.pow(Math.max(0, -0.26*u + 0.27*v + 0.927*z), 23) * 34
        const sea = (grain + ridge) * 2 + shine
        const air = (1-z) ** 3 * (0.3 + light * 0.84)
        const grid = Math.abs(mx / width * 12 - Math.round(mx / width * 12)) < 0.004 ||
          Math.abs(my / height * 6 - Math.round(my / height * 6)) < 0.004
        const edge = compare && age && (Math.abs(today[i-2]-today[i+2]) > 110 ||
          Math.abs(today[i-2*width]-today[i+2*width]) > 110)
        const a = land * diffuse, b = (1-land) * diffuse, line = grid ? 14 : 0
        const j = (y*d+x) * 4
        out[j] = edge ? 255 : a*(49+185*tint) + b*(7+sea) + air*102 + line
        out[j+1] = edge ? 201 : a*(116+98*tint) + b*(62+sea) + air*196 + surf*93*diffuse + line
        out[j+2] = edge ? 95 : a*(96+54*tint) + b*(108+sea) + air*260 + surf*70*diffuse + 13 + line
        out[j+3] = Math.min(1, z2 / (pixel*2)) * 255
        if (future) {
          out[j] *= 0.22
          out[j+1] *= 0.32
          out[j+2] *= 0.62
        }
      }
    }
    ctx.putImageData(image, 0, 0)
    if (future) {
      // Imagined night-time beacons at the same modern city coordinates.
      for (const [x, y] of data.locations[0]) {
        const b = y * deg, a = (x - lon) * deg
        const z = Math.cos(a) * Math.cos(b)
        if (z * c + Math.sin(b) * s <= 0) continue
        const px = d/2 * (1 + Math.sin(a) * Math.cos(b))
        const py = d/2 * (1 - Math.sin(b) * c + z * s)
        const r = d * 0.05
        const glow = ctx.createRadialGradient(px, py, 0, px, py, r)
        glow.addColorStop(0, '#fffde1')
        glow.addColorStop(0.16, '#ffcb60')
        glow.addColorStop(1, '#ff850000')
        ctx.fillStyle = glow
        ctx.fillRect(px-r, py-r, 2*r, 2*r)
      }
    }
  }
}
