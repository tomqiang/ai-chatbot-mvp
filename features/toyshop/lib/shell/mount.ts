// 把游戏接到真正的网页上：画布大小、每一帧、手指和鼠标、图片、手机整屏。

import { ART, type Pic } from './art'
import { ToyshopApp, type Saved } from './app'
import type { Bitmap, Pics } from './pics'
import { makeSounds } from './sounds'
import { NIGHT, noInput, type Input } from './ui'

export interface Store {
  load(): Saved | null
  save(d: Saved | null): void
  sound(): boolean
  setSound(on: boolean): void
}
export interface Mounted {
  app: ToyshopApp
  covered: () => boolean // 上面盖着进房界面时，点按不给游戏
  dispose(): void
}

function loader(): Pics & { start(): void } {
  const got = new Map<Pic, HTMLImageElement>()
  const asked = new Map<Pic, number>()
  const ask = (name: Pic) => {
    const n = asked.get(name) ?? 0
    asked.set(name, n + 1)
    const im = new Image()
    im.decoding = 'async'
    im.onload = () => got.set(name, im)
    // 网断了一下：过一会儿再取，最多五次
    im.onerror = () => {
      if (n < 4) setTimeout(() => ask(name), 800 * (n + 1))
    }
    im.src = `/toyshop/${name}.webp`
  }
  return {
    get(name) {
      if (!asked.has(name)) ask(name)
      return (got.get(name) as Bitmap | undefined) ?? null
    },
    // 标题先出来，别的跟着取，走近看的时候就不用等
    start() {
      for (const name of ['title', 'shop', 'work', ...Object.keys(ART)] as Pic[]) if (!asked.has(name)) ask(name)
    },
  }
}

export function mountToyshop(host: HTMLElement, store: Store): Mounted {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('role', 'application')
  canvas.setAttribute('aria-label', '打烊以后，双人密室逃脱')
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none'
  host.appendChild(canvas)
  const pics = loader()
  const sounds = makeSounds()
  sounds.on = store.sound()
  const app = new ToyshopApp({ pics, sounds, load: store.load, save: store.save, soundOn: store.setSound })
  const out: Mounted = { app, covered: () => false, dispose: () => canvas.remove() }
  const c = canvas.getContext('2d', { alpha: false })
  if (!c) return out
  pics.start()

  let input: Input = noInput()
  let finger = -1
  const at = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const down = (e: PointerEvent) => {
    sounds.unlock()
    if (finger >= 0 || (e.pointerType === 'mouse' && e.button !== 0)) return
    finger = e.pointerId
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      // 有的浏览器不让抓，不影响点按
    }
    input.events.push({ t: 'down', ...at(e) })
  }
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') input.hover = at(e)
    if (e.pointerId === finger) input.events.push({ t: 'move', ...at(e) })
  }
  const up = (e: PointerEvent) => {
    if (e.pointerId !== finger) return
    finger = -1
    input.events.push({ t: e.type === 'pointerup' ? 'up' : 'cancel', ...at(e) })
  }
  const leave = () => (input.hover = null)
  const key = (e: KeyboardEvent) => {
    if (out.covered() || e.metaKey || e.ctrlKey || e.altKey) return
    if (/^\d$/.test(e.key) || e.key === 'Enter' || e.key === 'Escape' || e.key === 'Backspace') input.keys.push(e.key)
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('pointerleave', leave)
  window.addEventListener('keydown', key)

  // 电脑上切走窗口时松开手，免得门一直「按着」。
  const drop = () => {
    if (finger < 0) return
    finger = -1
    input.events.push({ t: 'cancel', x: 0, y: 0 })
  }
  window.addEventListener('blur', drop)

  let sharp = 2
  let slow = 0
  let last = 0
  let raf = 0
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (w < 50 || h < 50) return
    const gone = last ? now - last : 16
    last = now
    const scale = Math.min(window.devicePixelRatio || 1, sharp)
    const W = Math.round(w * scale)
    const H = Math.round(h * scale)
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W
      canvas.height = H
    }
    // 连着一秒多不到 40 帧，就画得粗一点，先保证跟手
    slow = gone > 25 && gone < 200 ? slow + 1 : Math.max(0, slow - 2)
    if (slow > 50 && scale > 1) {
      sharp = Math.max(1, scale - 0.5)
      slow = 0
    }
    // 手机上玩的时候盖住网站顶栏，整块屏幕都给游戏
    const full = app.screen !== 'title' && Math.min(window.innerWidth, window.innerHeight) < 560
    if (full !== host.hasAttribute('data-full')) host.toggleAttribute('data-full', full)
    host.style.background = full ? NIGHT : ''
    c.setTransform(scale, 0, 0, scale, 0, 0)
    const covered = out.covered()
    // hover 会被界面用掉，给它一份自己的
    app.frame(c, w, h, Math.min(gone / 1000, 0.05), covered ? noInput() : { events: input.events, keys: input.keys, hover: input.hover && { ...input.hover } })
    canvas.style.cursor = app.ui.hot ? 'pointer' : 'default'
    input = { events: [], keys: [], hover: input.hover }
  }
  raf = requestAnimationFrame(frame)

  out.dispose = () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('keydown', key)
    window.removeEventListener('blur', drop)
    host.removeAttribute('data-full')
    canvas.remove()
  }
  return out
}
