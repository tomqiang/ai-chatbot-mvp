import * as THREE from 'three'
import { lightAt, type Ambient, type Kit, type Lamp } from './kit'

// 招牌、灯笼、门帘、菜单条的字都画在一张大图上，整条街只多一次绘制。
// 字体都是 SIL OFL 许可，只留街上用得到的字（scripts/night-street-font.py）。
export const FONT = { fat: 'ns-fat', brush: 'ns-brush', hand: 'ns-hand', round: 'ns-round', serif: 'ns-serif', dot: 'ns-dot' } as const
export type FontId = keyof typeof FONT

// 字体没下载到也照样开门，用设备自带的日文字体画
export async function loadFonts() {
  await Promise.all(
    Object.entries(FONT).map(async ([id, family]) => {
      if (Array.from(document.fonts).some((f) => f.family === family)) return
      try {
        document.fonts.add(await new FontFace(family, `url(/fonts/night-street/${id}.woff2)`).load())
      } catch {}
    }),
  )
}
const BACKUP = ', "Hiragino Sans", "Noto Sans CJK JP", "Yu Gothic", sans-serif'

export interface Face {
  text?: string
  sub?: string
  font?: FontId
  ink?: string
  bg?: string
  edge?: string // 边框
  vertical?: boolean
  size?: number // 字占多大，0 到 1
  light?: boolean // 里面有灯：中间亮、四边暗
  neon?: string // 霓虹灯管的颜色
  around?: boolean // 灯笼：绕一圈写三遍，从哪边走过来都看得到
  draw?: (g: CanvasRenderingContext2D, w: number, h: number) => void
  clear?: boolean // 透明底
}

interface Entry {
  face: Face
  wpx: number
  hpx: number
  geo: THREE.BufferGeometry
  glow: number
  sway: number
  zone: number
  x: number
  y: number
}

const ROTATE = new Set(['ー', '〜', '（', '）', '…'])
const SMALL = new Set('ゃゅょっャュョッァィゥェォぁぃぅぇぉ'.split(''))

export function paintText(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, font: FontId, vertical: boolean, fill: number) {
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const set = (px: number) => {
    g.font = `${px}px ${FONT[font]}${BACKUP}`
  }
  if (!vertical) {
    let px = h * fill
    set(px)
    const long = g.measureText(text).width
    if (long > w * 0.92) {
      px *= (w * 0.92) / long
      set(px)
    }
    g.fillText(text, x + w / 2, y + h / 2 + px * 0.04)
    if (g.lineWidth > 0.5) g.strokeText(text, x + w / 2, y + h / 2 + px * 0.04)
    return
  }
  const chars = Array.from(text)
  const px = Math.min(w * fill, (h * 0.94) / chars.length)
  set(px)
  const step = Math.min(px * 1.12, (h * 0.96) / chars.length)
  const top = y + h / 2 - (step * (chars.length - 1)) / 2
  chars.forEach((c, i) => {
    g.save()
    g.translate(x + w / 2, top + step * i)
    if (ROTATE.has(c)) {
      g.rotate(Math.PI / 2)
      g.scale(1, -1)
    } else if (SMALL.has(c)) g.translate(px * 0.1, -px * 0.1)
    g.fillText(c, 0, 0)
    if (g.lineWidth > 0.5) g.strokeText(c, 0, 0)
    g.restore()
  })
}

function paint(g: CanvasRenderingContext2D, f: Face, w: number, h: number) {
  g.save()
  g.beginPath()
  g.rect(0, 0, w, h)
  g.clip()
  g.lineWidth = 0.01
  if (!f.clear) {
    g.fillStyle = f.bg ?? '#222'
    g.fillRect(0, 0, w, h)
  }
  if (f.light) {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.62)
    r.addColorStop(0, 'rgba(255,255,255,0.28)')
    r.addColorStop(0.6, 'rgba(255,255,255,0.04)')
    r.addColorStop(1, 'rgba(0,0,0,0.32)')
    g.fillStyle = r
    g.fillRect(0, 0, w, h)
  }
  if (f.edge) {
    const t = Math.max(3, Math.min(w, h) * 0.045)
    g.strokeStyle = f.edge
    g.lineWidth = t
    g.strokeRect(t * 1.1, t * 1.1, w - t * 2.2, h - t * 2.2)
    g.lineWidth = 0.01
  }
  f.draw?.(g, w, h)
  if (f.text) {
    const vertical = !!f.vertical
    const font = f.font ?? 'fat'
    const fill = f.size ?? 0.66
    const subH = f.sub && !vertical ? h * 0.24 : 0
    if (f.around) {
      g.fillStyle = f.ink ?? '#fff'
      for (let i = 0; i < 3; i++) paintText(g, f.text, (w / 3) * (i - 0.5), 0, w / 3, h, font, true, fill)
      paintText(g, f.text, (w / 3) * 2.5, 0, w / 3, h, font, true, fill)
    } else if (f.neon) {
      g.lineJoin = 'round'
      for (const [line, blur, style] of [
        [h * 0.05, h * 0.16, f.neon],
        [h * 0.03, h * 0.05, f.neon],
      ] as const) {
        g.shadowColor = style
        g.shadowBlur = blur
        g.strokeStyle = style
        g.fillStyle = 'rgba(0,0,0,0)'
        g.lineWidth = vertical ? line * 0.25 : line
        paintText(g, f.text, 0, 0, w, h - subH, font, vertical, fill)
      }
      g.shadowBlur = 0
      g.strokeStyle = '#fff6ee'
      g.lineWidth = vertical ? h * 0.0045 : h * 0.016
      paintText(g, f.text, 0, 0, w, h - subH, font, vertical, fill)
      g.lineWidth = 0.01
    } else {
      g.fillStyle = f.ink ?? '#fff'
      paintText(g, f.text, 0, 0, w, h - subH, font, vertical, fill)
    }
    if (f.sub && !vertical) {
      g.fillStyle = f.neon ?? f.ink ?? '#fff'
      paintText(g, f.sub, 0, h - subH * 1.35, w, subH, 'round', false, 0.8)
    }
  }
  g.restore()
}

export class Signs {
  private list: Entry[] = []
  constructor(private kit: Kit, private density = 190) {}

  // 把一张字贴到任意形状上；w、h 是米
  put(geo: THREE.BufferGeometry, w: number, h: number, x: number, y: number, z: number, face: Face, o: { glow?: number; sway?: number; rx?: number; ry?: number; rz?: number; px?: number } = {}) {
    const m = new THREE.Matrix4()
      .compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), new THREE.Vector3(1, 1, 1))
      .premultiply(this.kit.m)
    geo.applyMatrix4(m)
    const k = o.px ?? this.density
    this.list.push({
      face,
      wpx: Math.max(24, Math.min(1000, Math.round(w * k))),
      hpx: Math.max(24, Math.min(1000, Math.round(h * k))),
      geo,
      glow: o.glow ?? 0,
      sway: o.sway ?? 0,
      zone: this.kit.zone,
      x: 0,
      y: 0,
    })
  }

  // 平的招牌，x、y 是中心
  flat(x: number, y: number, z: number, w: number, h: number, face: Face, o: { glow?: number; sway?: number; rx?: number; ry?: number; rz?: number; px?: number } = {}) {
    const n = o.sway ? 8 : 2
    this.put(new THREE.PlaneGeometry(w, h, Math.ceil(n * Math.max(1, w / h / 2)), n), w, h, x, y, z, face, o)
  }

  // 门帘：一片一个字，中间留缝
  noren(x: number, y: number, z: number, w: number, h: number, face: Face, o: { glow?: number; sway?: number; px?: number } = {}) {
    const chars = Array.from(face.text ?? '')
    const cell = w / chars.length
    chars.forEach((c, i) => this.flat(x - w / 2 + cell * (i + 0.5), y, z + (i % 2) * 0.012, cell - 0.025, h, { ...face, text: c.trim() || undefined }, o))
    this.kit.tube(x, y + h / 2 + 0.01, z, 0.02, w + 0.1, '#3a281c', { rz: Math.PI / 2, n: 6 })
  }

  // 灯笼：鼓形，字在正面
  lantern(x: number, y: number, z: number, r: number, h: number, face: Face, glow = 2.2, ry = 0) {
    const pts: THREE.Vector2[] = []
    for (let i = 0; i <= 12; i++) {
      const t = i / 12
      const a = (t - 0.5) * Math.PI
      pts.push(new THREE.Vector2(r * (0.55 + 0.45 * Math.cos(a)) * (1 + 0.018 * (i % 2)), (t - 0.5) * h))
    }
    // 接缝朝后，中间朝街
    const geo = new THREE.LatheGeometry(pts, 20, Math.PI, Math.PI * 2)
    this.put(geo, r * 6.28, h, x, y, z, { ...face, around: true }, { glow, ry, sway: 0.25 })
    const k = this.kit
    k.tube(x, y + h / 2 - 0.01, z, r * 0.58, 0.05, '#17120f')
    k.tube(x, y - h / 2 - 0.04, z, r * 0.58, 0.05, '#17120f')
  }

  async build(lamps: Lamp[], ambient: Ambient, max = 2048) {
    await loadFonts()
    // 一样的牌子只画一次
    const unique = new Map<string, Entry>()
    const keyOf = (e: Entry) => JSON.stringify([{ ...e.face, draw: e.face.draw ? e.face.draw.toString() + (e.face.sub ?? '') : 0 }, e.wpx, e.hpx])
    for (const e of this.list) if (!unique.has(keyOf(e))) unique.set(keyOf(e), e)
    const order = Array.from(unique.values()).sort((a, b) => b.hpx - a.hpx)
    const pad = 4
    let x = pad
    let y = pad
    let row = 0
    for (const e of order) {
      if (x + e.wpx + pad > max) {
        x = pad
        y += row + pad * 2
        row = 0
      }
      e.x = x
      e.y = y
      x += e.wpx + pad * 2
      row = Math.max(row, e.hpx)
    }
    const height = Math.min(4096, Math.ceil((y + row + pad) / 64) * 64)
    const canvas = document.createElement('canvas')
    canvas.width = max
    canvas.height = height
    const g = canvas.getContext('2d')!
    for (const e of order) {
      g.save()
      g.translate(e.x, e.y)
      paint(g, e.face, e.wpx, e.hpx)
      g.restore()
    }
    const pos: number[] = []
    const uv: number[] = []
    const col: number[] = []
    const sway: number[] = []
    const idx: number[] = []
    const v = new THREE.Vector3()
    const n = new THREE.Vector3()
    const c = new THREE.Color()
    for (const e of this.list) {
      const spot = unique.get(keyOf(e))!
      const o = pos.length / 3
      const p = e.geo.attributes.position
      const t = e.geo.attributes.uv
      const nn = e.geo.attributes.normal
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i)
        n.fromBufferAttribute(nn, i)
        pos.push(v.x, v.y, v.z)
        uv.push((spot.x + 1 + t.getX(i) * (spot.wpx - 2)) / max, 1 - (spot.y + 1 + (1 - t.getY(i)) * (spot.hpx - 2)) / height)
        if (e.glow) c.setScalar(e.glow)
        else lightAt(v, n, e.zone, lamps, ambient, c)
        col.push(c.r, c.g, c.b)
        sway.push(e.sway * (1 - t.getY(i)))
      }
      const index = e.geo.index!
      for (let i = 0; i < index.count; i++) idx.push(index.getX(i) + o)
      e.geo.dispose()
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    geo.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1))
    geo.setIndex(idx)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    map.generateMipmaps = true
    map.minFilter = THREE.LinearMipmapLinearFilter
    return { geo, map, used: [max, height] }
  }
}
