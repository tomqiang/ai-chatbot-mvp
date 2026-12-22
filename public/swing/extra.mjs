// Measures the web version adds to the engine's numbers. No DOM in here.
// All of them are screen heights as % of the torso length at address.
const good = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility ?? 0) >= 0.65
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const whole = (f) => f.poseCount < 2 && [11, 12, 23, 24].every((i) => good(f.p?.[i]))
const torso = (f, aspect) => { const s = mid(f.p[11], f.p[12]), h = mid(f.p[23], f.p[24]); return Math.hypot((s.x - h.x) * aspect, s.y - h.y) }

// The engine takes the last frame with the hands still low, which is a little
// after the club starts back. Walk back from there to where the hands were still.
const STILL = 0.05, STEP = 0.1, FURTHEST = 0.7 // torso lengths, seconds, seconds
export function startOfSwing(frames, address, aspect) {
  const near = frames.filter((f) => f.t <= address + 0.05 && f.t >= address - FURTHEST - 0.3 && whole(f))
  const wrist = near.filter((f) => good(f.p[15])).length >= near.filter((f) => good(f.p[16])).length ? 15 : 16
  const seen = near.filter((f) => good(f.p[wrist]))
  if (seen.length < 6) return address
  const scale = median(seen.map((f) => torso(f, aspect)))
  const place = (t) => { const xs = seen.filter((f) => Math.abs(f.t - t) <= 0.05); return xs.length ? { x: median(xs.map((f) => f.p[wrist].x)), y: median(xs.map((f) => f.p[wrist].y)) } : null }
  let start = address
  for (let i = seen.length - 1; i >= 0; i--) {
    const t = seen[i].t, a = place(t), b = place(t - STEP)
    if (address - t > FURTHEST || !b) return address // never settled: leave the engine's moment alone
    if (Math.hypot((a.x - b.x) * aspect, a.y - b.y) / scale < STILL) { start = t; break }
  }
  return Math.min(address, start)
}

const SPAN = 0.1
// At the top the hands are clearly higher than at the start.
export function handsUp(frames, m, aspect) {
  const hands = (t) => { const fs = frames.filter((f) => Math.abs(f.t - t) <= SPAN && whole(f) && (good(f.p[15]) || good(f.p[16]))); return fs.length ? { y: median(fs.map((f) => Math.min(...[15, 16].filter((i) => good(f.p[i])).map((i) => f.p[i].y)))), scale: median(fs.map((f) => torso(f, aspect))) } : null }
  const a = hands(m.address), b = hands(m.top)
  return !!a && !!b && (a.y - b.y) / a.scale > 0.4
}
export function extras(frames, m, aspect) {
  const none = { hipRiseTop: null, chestRiseTop: null, wobble: null, moved: false, small: false }
  const usable = frames.filter(whole)
  const at = (t) => usable.filter((f) => Math.abs(f.t - t) <= SPAN + 1e-9)
  const a = at(m.address), b = at(m.top)
  if (a.length < 3 || b.length < 3) return none
  const scale = median(a.map((f) => torso(f, aspect)))
  if (!(scale > 0.05)) return none
  const y = (fs, i, j) => median(fs.map((f) => (f.p[i].y + f.p[j].y) / 2))
  const rise = (i, j) => ((y(a, i, j) - y(b, i, j)) / scale) * 100
  // How much the body height wanders while standing still: the size of a change worth believing.
  const still = usable.filter((f) => f.t >= m.address - 0.7 && f.t <= m.address).map((f) => (f.p[11].y + f.p[12].y + f.p[23].y + f.p[24].y) / 4).sort((p, q) => p - q)
  const wobble = still.length >= 8 ? ((still[Math.floor(still.length * 0.9)] - still[Math.floor(still.length * 0.1)]) / 2 / scale) * 100 : null
  // Feet stay planted up to the top. If they shift on screen, the phone did.
  const feet = (fs) => fs.filter((f) => good(f.p[27]) && good(f.p[28])).map((f) => mid(f.p[27], f.p[28]))
  const fa = feet(a), fb = feet(b)
  const moved = fa.length >= 3 && fb.length >= 3 && Math.hypot((median(fa.map((p) => p.x)) - median(fb.map((p) => p.x))) * aspect, median(fa.map((p) => p.y)) - median(fb.map((p) => p.y))) / scale > 0.08
  return { hipRiseTop: rise(23, 24), chestRiseTop: rise(11, 12), wobble, moved, small: scale < 0.13 }
}

// Where the rise at the top comes from. Hips going up is the legs straightening;
// the chest going up more than the hips is the upper body standing up.
export function source(m) {
  const { hipRiseTop: hip, chestRiseTop: chest } = m
  if (![hip, chest].every(Number.isFinite) || Math.max(hip, chest) < 3) return ''
  const upper = chest - hip
  if (hip >= 2 && hip > upper * 1.5) return '主要是腰抬高了，也就是腿伸直了。'
  if (upper >= 2 && upper > hip * 1.5) return '主要是上身立起来了，腰没怎么动。'
  return '腰和上身都抬高了。'
}
