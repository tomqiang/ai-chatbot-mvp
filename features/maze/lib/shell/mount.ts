// 把双人迷宫接到真正的网页上：画布大小、每一帧、切到后台、手机旋转。

import { MazeApp } from './app'
import { emptyFrame, Input } from './input'
import { Progress, type Store } from './progress'
import { sounds } from './sounds'

function today(): string {
  const d = new Date()
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

export interface Mounted {
  app: MazeApp
  progress: Progress
  covered: () => boolean // 上面盖着别的界面（进房）时，按键不给游戏
  dispose: () => void
}

export function mountMaze(host: HTMLElement, store: Store): Mounted {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('role', 'application')
  canvas.setAttribute('aria-label', '双人迷宫。方向键选，回车确定。')
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none'
  host.appendChild(canvas)
  const c = canvas.getContext('2d', { alpha: false })
  const progress = new Progress(store)
  const app = new MazeApp({ progress, sounds, today })
  const out: Mounted = { app, progress, covered: () => false, dispose: () => canvas.remove() }
  if (!c) return out
  const input = new Input(canvas)
  input.overButton = (x, y) => app.ui.overButton(x, y)
  const unlock = () => sounds.unlock()
  canvas.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)

  let sharp = 2 // 最高清晰度；画得慢的设备会自动降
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
    // 连着一秒多都不到 40 帧，就画得粗一点，先保证跟手。
    slow = gone > 25 && gone < 200 ? slow + 1 : Math.max(0, slow - 2)
    if (slow > 50 && scale > 1) {
      sharp = Math.max(1, scale - 0.5)
      slow = 0
    }
    input.playing = app.playing
    input.swipe = !!app.current?.swipe
    // 手机上玩的时候把网站顶栏也盖住，整块屏幕都给迷宫
    const full = app.screen === 'play' && Math.min(window.innerWidth, window.innerHeight) < 560
    if (full !== host.hasAttribute('data-full')) host.toggleAttribute('data-full', full)
    host.style.background = full ? app.current!.back : ''
    input.swapPads = progress.settings.swapPads
    c.setTransform(scale, 0, 0, scale, 0, 0)
    const keys = input.frame(now, navigator.getGamepads ? [...navigator.getGamepads()] : [])
    app.frame(c, w, h, scale, Math.min(gone / 1000, 0.05), out.covered() ? emptyFrame() : keys)
  }
  raf = requestAnimationFrame(frame)
  const hide = () => {
    input.clear()
    last = 0
  }
  document.addEventListener('visibilitychange', hide)

  out.dispose = () => {
    cancelAnimationFrame(raf)
    document.removeEventListener('visibilitychange', hide)
    window.removeEventListener('keydown', unlock)
    input.dispose()
    host.removeAttribute('data-full')
    canvas.remove()
  }
  return out
}
