import { Quaternion, Vector3 } from 'three'

export type Place = [number, number]
export type EarthData = {
  cities: string[]
  locations: Place[][]
  tracks: { start: number; points: number[]; frames: number[][] }[]
}

export const deg = Math.PI / 180
export const step = 20
export const oldest = 200

export function ageLabel(age: number) {
  if (!age) return '今天'
  if (age >= 100) return (age / 100) + ' 亿年前'
  return age * 100 + ' 万年前'
}

export function cityAt(data: EarthData, city: number, age: number): Place {
  const time = age / step
  const i = Math.floor(time)
  const [x, y] = data.locations[i][city]
  const [a, b] = data.locations[Math.ceil(time)][city]
  const delta = (a - x + 540) % 360 - 180
  return [(x + delta * (time - i) + 540) % 360 - 180, y + (b - y) * (time - i)]
}

// Unwrap each ring before rasterizing. At a pole the two ends are a full
// turn apart, so close the polygon along the polar edge of the map.
export function landMask(data: EarthData, age: number, ctx: CanvasRenderingContext2D) {
  const w = ctx.canvas.width, h = w / 2
  const scale = h / Math.PI
  ctx.clearRect(0, 0, w, h)
  const point = new Vector3(), q = new Quaternion(), next = new Quaternion()
  const time = age / step
  ctx.lineWidth = 1.1
  ctx.lineJoin = 'round'
  for (const { start, frames, points } of data.tracks) {
    const t = time - start
    if (Math.round(t) < 0 || Math.round(t) >= frames.length) continue
    const frame = Math.max(0, Math.min(t, frames.length - 1))
    q.fromArray(frames[Math.floor(frame)]).normalize()
    q.slerp(next.fromArray(frames[Math.ceil(frame)]).normalize(), frame % 1)
    const path = new Path2D()
    let first = 0, prev = 0, min = w, max = 0, sum = 0
    for (let i = 0; i < points.length; i += 3) {
      point.fromArray(points, i).applyQuaternion(q)
      let x = h + scale * Math.atan2(point.x, point.z)
      const y = h / 2 - scale * Math.asin(Math.max(-1, Math.min(1, point.y / 100000)))
      if (i === 0) first = x
      else x += w * Math.round((prev - x) / w)
      path.lineTo(x, y)
      min = Math.min(min, x)
      max = Math.max(max, x)
      prev = x
      sum += point.y
    }
    if (Math.abs(prev - first) > h) {
      path.lineTo(prev, sum > 0 ? 0 : h)
      path.lineTo(first, sum > 0 ? 0 : h)
    }
    path.closePath()
    for (let shift = Math.ceil(-max / w); shift <= Math.floor((w - min) / w); shift++) {
      ctx.setTransform(1, 0, 0, 1, shift * w, 0)
      ctx.fill(path)
      ctx.stroke(path)
    }
  }
  ctx.resetTransform()
  const pixels = ctx.getImageData(0, 0, w, h).data
  const mask = new Uint8Array(w * h)
  for (let i = 0; i < mask.length; i++) mask[i] = pixels[4 * i + 3]
  return mask
}
