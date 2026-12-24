// 软陶小课桌：「弹橡皮」和「课桌乱斗」共用的材质和文具模型。
// 全部用代码捏出来，不用任何图片或模型文件。

import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const COLORS = {
  red: '#ff7455',
  blue: '#45a3e6',
  cream: '#fff3e2',
  wood: '#d9995c',
  mint: '#8ccabd',
  mintDark: '#7bbcae',
  ruler: '#8fdcb8',
  yellow: '#ffc94d',
  green: '#62bd82',
  purple: '#a184db',
  ink: '#4a332b',
  pink: '#ff9fb3',
}
export const SIDE = [COLORS.red, COLORS.blue]

function noise(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void): HTMLCanvasElement {
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  draw(cv.getContext('2d')!, size)
  return cv
}

let bump: T.CanvasTexture | null = null
// 手指按过的坑坑洼洼，还有一点指纹
function dents(): T.CanvasTexture {
  if (bump) return bump
  const cv = noise(256, (c, s) => {
    c.fillStyle = '#808080'
    c.fillRect(0, 0, s, s)
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * s
      const y = Math.random() * s
      const r = 14 + Math.random() * 34
      const up = Math.random() < 0.5
      for (const dx of [-s, 0, s])
        for (const dy of [-s, 0, s]) {
          const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r)
          g.addColorStop(0, up ? 'rgba(255,255,255,.13)' : 'rgba(0,0,0,.13)')
          g.addColorStop(1, 'rgba(128,128,128,0)')
          c.fillStyle = g
          c.fillRect(x + dx - r, y + dy - r, r * 2, r * 2)
        }
    }
    c.lineWidth = 1.1
    for (let i = 0; i < 5; i++) {
      const x = 40 + Math.random() * (s - 80)
      const y = 40 + Math.random() * (s - 80)
      c.strokeStyle = 'rgba(0,0,0,.13)'
      for (let r = 3; r < 26; r += 3.4) {
        c.beginPath()
        c.ellipse(x, y, r, r * 1.35, 0.5, 0.3, 5.4)
        c.stroke()
      }
    }
  })
  bump = new T.CanvasTexture(cv)
  bump.wrapS = bump.wrapT = T.RepeatWrapping
  return bump
}

const mats = new Map<string, T.MeshStandardMaterial>()
export function clay(color: string, o: { rough?: number; dent?: number } = {}): T.MeshStandardMaterial {
  const key = `${color}|${o.rough ?? ''}|${o.dent ?? ''}`
  let m = mats.get(key)
  if (!m) {
    m = new T.MeshStandardMaterial({ color, roughness: o.rough ?? 0.58, metalness: 0, bumpMap: dents(), bumpScale: o.dent ?? 1.6 })
    mats.set(key, m)
  }
  return m
}

export function box(w: number, h: number, d: number, r: number, color: string | T.Material): T.Mesh {
  const m = new T.Mesh(new RoundedBoxGeometry(w, h, d, 5, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), typeof color === 'string' ? clay(color) : color)
  m.castShadow = m.receiveShadow = true
  return m
}

export function ball(r: number, color: string): T.Mesh {
  const m = new T.Mesh(new T.SphereGeometry(r, 28, 20), clay(color))
  m.castShadow = m.receiveShadow = true
  return m
}

export type Mood = 'calm' | 'keen' | 'ouch' | 'worry' | 'happy' | 'blink'
const faces = new Map<string, T.CanvasTexture>()
// 脸：画在透明的小图上，贴到橡皮上面
export function faceTexture(mood: Mood): T.CanvasTexture {
  const old = faces.get(mood)
  if (old) return old
  const S = 256
  const cv = noise(S, (c) => {
    c.strokeStyle = c.fillStyle = COLORS.ink
    c.lineCap = 'round'
    c.lineWidth = 15
    for (const s of [-1, 1]) {
      const x = S / 2 + s * 58
      const y = 108
      if (mood === 'ouch') {
        for (const q of [-1, 1]) {
          c.beginPath()
          c.moveTo(x - 24, y - 24 * q)
          c.lineTo(x + 24, y + 24 * q)
          c.stroke()
        }
        continue
      }
      if (mood === 'blink' || mood === 'happy') {
        c.beginPath()
        if (mood === 'happy') c.arc(x, y + 14, 25, Math.PI * 1.12, Math.PI * 1.88)
        else {
          c.moveTo(x - 24, y + 4)
          c.lineTo(x + 24, y + 4)
        }
        c.stroke()
        continue
      }
      c.beginPath()
      c.ellipse(x, y, 25, 34, 0, 0, 7)
      c.fill()
      c.fillStyle = '#fff'
      c.beginPath()
      c.arc(x - 7, y - 13, 9, 0, 7)
      c.fill()
      c.fillStyle = COLORS.ink
      if (mood === 'keen' || mood === 'worry') {
        const k = mood === 'keen' ? 1 : -1
        c.beginPath()
        c.moveTo(x - s * 32, y - 50 + k * 10)
        c.lineTo(x + s * 32, y - 50 - k * 14)
        c.stroke()
      }
    }
    c.beginPath()
    if (mood === 'ouch') c.ellipse(S / 2, 196, 17, 23, 0, 0, 7)
    else if (mood === 'worry') c.arc(S / 2, 214, 26, Math.PI * 1.15, Math.PI * 1.85)
    else c.arc(S / 2, 158, 30, 0.25, Math.PI - 0.25)
    c.stroke()
  })
  const t = new T.CanvasTexture(cv)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  faces.set(mood, t)
  return t
}

export function face(size: number, mood: Mood = 'calm'): T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial> {
  const m = new T.Mesh(
    new T.PlaneGeometry(size, size),
    new T.MeshStandardMaterial({ map: faceTexture(mood), transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 })
  )
  m.receiveShadow = true
  return m
}

// 木纹
export function woodTexture(w = 1024, h = 512): T.CanvasTexture {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const c = cv.getContext('2d')!
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, w, h)
  for (let i = 0; i < 46; i++) {
    const y = (h * (i + Math.random() * 0.8)) / 46
    c.strokeStyle = `rgba(120,62,24,${0.06 + Math.random() * 0.13})`
    c.lineWidth = 1 + Math.random() * 4
    c.beginPath()
    for (let x = 0; x <= w; x += 32) c.lineTo(x, y + Math.sin(x / 130 + i * 0.7) * 5)
    c.stroke()
  }
  for (const [kx, ky] of [
    [0.17, 0.74],
    [0.84, 0.22],
  ])
    for (let r = 5; r < 32; r += 7) {
      c.strokeStyle = 'rgba(120,62,24,.2)'
      c.lineWidth = 2.5
      c.beginPath()
      c.ellipse(w * kx, h * ky, r * 1.9, r, 0, 0, 7)
      c.stroke()
    }
  const t = new T.CanvasTexture(cv)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  return t
}

export function label(text: string, w: number, h: number, size: number, color = COLORS.ink, back = 'rgba(0,0,0,0)'): T.CanvasTexture {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const c = cv.getContext('2d')!
  c.fillStyle = back
  c.fillRect(0, 0, w, h)
  c.fillStyle = color
  c.font = `700 ${size}px DeskKuaile, "PingFang SC", "Microsoft YaHei", sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(text, w / 2, h / 2 + size * 0.04)
  const t = new T.CanvasTexture(cv)
  t.colorSpace = T.SRGBColorSpace
  return t
}

// 平躺的尺子：长边沿 x
export function ruler(len: number, wide: number, thick: number, color = COLORS.ruler): T.Group {
  const g = new T.Group()
  g.add(box(len, thick, wide, 0.06, color))
  const cv = document.createElement('canvas')
  cv.width = 1024
  cv.height = Math.max(32, Math.round((1024 * wide) / len))
  const c = cv.getContext('2d')!
  c.strokeStyle = COLORS.ink
  c.lineWidth = 5
  c.lineCap = 'round'
  const n = Math.round(len / 0.13)
  for (let i = 1; i < n; i++) {
    const x = (1024 * i) / n
    c.beginPath()
    c.moveTo(x, 8)
    c.lineTo(x, 8 + cv.height * (i % 5 ? 0.24 : 0.42))
    c.stroke()
  }
  const t = new T.CanvasTexture(cv)
  t.colorSpace = T.SRGBColorSpace
  const top = new T.Mesh(new T.PlaneGeometry(len * 0.98, wide * 0.96), new T.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6 }))
  top.rotation.x = -Math.PI / 2
  top.position.y = thick / 2 + 0.004
  g.add(top)
  return g
}

// 横放的铅笔：笔尖朝 +x，总长 len
export function pencil(len: number, r: number, color = COLORS.yellow): T.Group {
  const g = new T.Group()
  const add = (geo: T.BufferGeometry, col: string, x: number) => {
    const m = new T.Mesh(geo, clay(col))
    m.rotation.z = -Math.PI / 2
    m.position.x = x
    m.castShadow = m.receiveShadow = true
    g.add(m)
  }
  const tip = r * 2.6
  const end = r * 1.5
  const mid = len - tip - end
  add(new T.CapsuleGeometry(r * 1.02, end * 0.7, 6, 20), COLORS.pink, -len / 2 + end * 0.75)
  add(new T.CylinderGeometry(r, r, mid, 20), color, -len / 2 + end + mid / 2)
  add(new T.CylinderGeometry(r * 0.3, r, tip * 0.75, 20), '#f3cf9f', len / 2 - tip + tip * 0.375)
  add(new T.ConeGeometry(r * 0.32, tip * 0.3, 16), COLORS.ink, len / 2 - tip * 0.12)
  return g
}

export function inkBottle(r: number): T.Group {
  const g = new T.Group()
  const add = (rad: number, h: number, y: number, col: string, top = rad * 0.92) => {
    const pts = [new T.Vector2(0, 0), new T.Vector2(rad * 0.86, 0), new T.Vector2(rad, h * 0.18), new T.Vector2(rad, h * 0.75), new T.Vector2(top * 0.92, h), new T.Vector2(0, h)]
    const m = new T.Mesh(new T.LatheGeometry(new T.SplineCurve(pts).getPoints(26), 40), clay(col, { rough: 0.35 }))
    m.position.y = y
    m.castShadow = m.receiveShadow = true
    g.add(m)
  }
  add(r, 0.55, 0, '#5c4392')
  add(r * 0.62, 0.3, 0.5, COLORS.purple)
  return g
}

// 平放的课本
export function book(w: number, d: number, h: number, color: string, title: string): T.Group {
  const g = new T.Group()
  const page = box(w * 0.96, h * 0.7, d * 0.96, 0.03, COLORS.cream)
  g.add(page)
  for (const y of [-1, 1]) {
    const c = box(w, h * 0.2, d, 0.05, color)
    c.position.y = y * h * 0.4
    g.add(c)
  }
  const spine = box(w * 0.07, h, d, 0.05, color)
  spine.position.x = -w * 0.465
  g.add(spine)
  if (!title) return g
  const t = new T.Mesh(new T.PlaneGeometry(w * 0.7, w * 0.3), new T.MeshStandardMaterial({ map: label(title, 420, 180, 104, COLORS.ink, '#fff6e6'), roughness: 0.7 }))
  t.rotation.x = -Math.PI / 2
  t.position.set(w * 0.04, h / 2 + 0.005, -d * 0.2)
  t.receiveShadow = true
  g.add(t)
  return g
}

export interface Stage {
  scene: T.Scene
  sun: T.DirectionalLight
}

export function stage(background: string): Stage {
  const scene = new T.Scene()
  scene.background = new T.Color(background)
  scene.add(new T.HemisphereLight('#fff6ea', '#c98f7c', 1.55))
  const sun = new T.DirectionalLight('#fff0d8', 2.5)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 6
  sun.shadow.intensity = 0.72
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.02
  scene.add(sun, sun.target)
  return { scene, sun }
}

export function renderer(canvas: HTMLCanvasElement): T.WebGLRenderer {
  const r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  r.shadowMap.enabled = true
  r.shadowMap.type = T.PCFSoftShadowMap
  r.toneMapping = T.NoToneMapping
  return r
}

// 把 keep 里的点都装进 safe 这块屏幕区域：调远近，再平移画面。
export function frame(cam: T.PerspectiveCamera, look: T.Vector3, dir: T.Vector3, up: T.Vector3, keep: T.Vector3[], W: number, H: number, safe: { l: number; r: number; t: number; b: number }) {
  cam.aspect = W / H
  cam.up.copy(up)
  const v = new T.Vector3()
  const sw = Math.max(40, W - safe.l - safe.r)
  const sh = Math.max(40, H - safe.t - safe.b)
  const measure = (d: number) => {
    cam.position.copy(look).addScaledVector(dir, d)
    cam.lookAt(look)
    cam.clearViewOffset()
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    let a = Infinity
    let b = Infinity
    let c = -Infinity
    let e = -Infinity
    for (const p of keep) {
      v.copy(p).project(cam)
      const x = ((v.x + 1) / 2) * W
      const y = ((1 - v.y) / 2) * H
      a = Math.min(a, x)
      b = Math.min(b, y)
      c = Math.max(c, x)
      e = Math.max(e, y)
    }
    return { a, b, c, e }
  }
  let lo = 3
  let hi = 120
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2
    const m = measure(mid)
    if (m.c - m.a > sw || m.e - m.b > sh) lo = mid
    else hi = mid
  }
  const m = measure(hi)
  const ox = (m.a + m.c) / 2 - (safe.l + sw / 2)
  const oy = (m.b + m.e) / 2 - (safe.t + sh / 2)
  cam.setViewOffset(W, H, ox, oy, W, H)
  cam.updateProjectionMatrix()
}

export function dispose(root: T.Object3D) {
  root.traverse((o) => {
    const m = o as T.Mesh
    if (m.isMesh) m.geometry.dispose()
  })
}
