import * as T from 'three'
import { toys } from './toys'
import { friend } from './friends'
import { models } from './models'
import { furnishScene } from './room'
import type { Layout } from './model'
import type { Light, Weather } from './art'

import { editor, type EditControls } from './editor'
import { door, size, type Piece, type Zone, type Positions } from './placement'
export type Activity = 'tea' | 'read' | 'nap' | 'hello'
export type SceneOptions = {
  zone: Zone
  layout: Layout
  light: Light
  weather: Weather
  place: string
  activity: Activity
}
export function mount(canvas: HTMLCanvasElement, tap: (what: 'bubu' | 'yier' | Piece) => void) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  const camera = new T.OrthographicCamera(-5, 5, 5, -5, 0.1, 75)
  const scene = new T.Scene()
  const world = new T.Group()
  scene.add(world)
  const ambient = new T.HemisphereLight(0xfff6ee, 0xffd1b2, 1.7)
  const sun = new T.DirectionalLight(0xfff4d8, 2)
  sun.position.set(3.5, 8, 4.1)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.1, far: 22 })
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.014
  const hearth = new T.PointLight(0xff8832, 3, 4.5, 1.4)
  hearth.position.set(0.54 * size, 0.94, -1.39 * size)
  const windowLight = new T.PointLight(0xffe2af, 3, 6, 1.45)
  windowLight.position.set(-2.05 * size, 2.51, 0.07)
  scene.add(ambient, sun, hearth, windowLight)
  let kit = toys()
  let friends: ReturnType<typeof friend>[] = []
  let room: ReturnType<typeof furnishScene> | undefined
  let state: SceneOptions
  let placement: [Positions, EditControls?] | undefined
  let refresh = false
  const library = models(() => {
    refresh = true
  })
  let angle = 0.76,
    target = 0.76,
    zoom = 1,
    tilt = 0.448,
    goalTilt = 0.448,
    frame = 0,
    last = 0
  let touched = performance.now() // 上次有人碰它；放着不管就画慢一点，省电
  let greeting = -2,
    who = 0
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const arrangement = editor(world, camera, canvas, () => {
    renderer.shadowMap.needsUpdate = true
    last = 0
  })
  function position(poses: Positions, controls?: EditControls) {
    placement = [poses, controls]
    if (room) arrangement.sync(room.parts, friends, state.zone, state.layout, poses, controls)
  }
  function update(next: SceneOptions) {
    refresh = false
    const { layout, light, weather, place, activity } = next
    world.clear()
    kit.dispose()
    kit = toys()
    state = next
    const night = light === 'night',
      evening = light === 'dusk'
    ambient.intensity = night ? 1.51 : 1.62
    ambient.color.set(night ? 0xb5caff : 0xfff5ed)
    sun.intensity = night ? 1.54 : evening ? 1.74 : 1.88
    sun.color.set(night ? 0xffdec5 : evening ? 0xffce93 : 0xfff5e1)
    windowLight.color.set(night ? 0x96abff : evening ? 0xffbc73 : 0xffefd9)
    windowLight.intensity = night ? 2.7 : 2.1
    room = furnishScene(kit, world, layout, light, weather, place, activity === 'tea', next.zone, library.room())
    const prop = activity === 'read' ? 'book' : activity === 'tea' ? 'cup' : undefined
    const pair = library.pair(weather)
    friends = [friend(kit, world, false, prop, pair?.[0]), friend(kit, world, true, prop, pair?.[1])]
    if (activity === 'tea') {
      for (const [i, f] of friends.entries()) {
        const cup = kit.group(f.body, 0, 0.466, 0.524)
        kit.tube(cup, i ? '#e97d69' : '#75b6be', 0, 0, 0, 0.151, 0.213, 0.129)
        kit.tube(cup, '#7a3c20', 0, 0.111, 0, 0.125, 0.009)
        kit.ball(cup, '#ffedd5', 0.025, 0.12, 0, 0.047, 0.025, 0.036)
      }
    }
    renderer.shadowMap.needsUpdate = true
    last = 0
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    const unit = Math.max(11.78 / w, 8.94 / h) / 2
    camera.left = -unit * w
    camera.right = unit * w
    camera.top = unit * h
    camera.bottom = -unit * h
    camera.updateProjectionMatrix()
    last = 0
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  function wave(i: number) {
    touched = performance.now()
    who = i
    greeting = performance.now() / 1000
    last = 0
  }
  // 隔一会儿互相看一眼。只转头，睡着时不看。
  function glance(i: number, time: number) {
    if (!time || state.activity === 'nap') return 0
    const phase = (time + i * 0.6) % 17
    if (phase > 2.8) return 0
    const me = friends[i].root,
      you = friends[1 - i].root
    const to = Math.atan2(you.position.x - me.position.x, you.position.z - me.position.z) - me.rotation.y
    const near = Math.atan2(Math.sin(to), Math.cos(to))
    return T.MathUtils.clamp(near, -0.5, 0.5) * Math.sin((phase / 2.8) * Math.PI)
  }
  function tick(ms: number) {
    frame = requestAnimationFrame(tick)
    if (!room || document.hidden) return
    // Reapply the latest layout after a download, without interrupting a furniture drag.
    if (refresh && !arrangement.dragging) {
      update(state)
      if (placement) position(...placement)
    }
    const moving = Math.abs(target - angle) + Math.abs(tilt - goalTilt) > 0.001
    const t = ms / 1000
    const dt = t - greeting
    const jump = dt < 0.8 && !reduced.matches ? Math.abs(Math.sin(dt * 7.85)) * 0.27 * (1 - dt / 0.8) : 0
    if (last && !moving && ms - last < (reduced.matches ? 1000 : jump ? 15 : ms - touched > 60000 ? 80 : 32)) return
    last = ms
    angle += (target - angle) * (reduced.matches ? 1 : 0.23)
    tilt += (goalTilt - tilt) * (reduced.matches ? 1 : 0.23)
    camera.position.set(
      14 * Math.sin(angle) * Math.cos(tilt),
      1.64 + 14 * Math.sin(tilt),
      14 * Math.cos(angle) * Math.cos(tilt),
    )
    camera.lookAt(0, 1.64, 0)
    const clock = new Date()
    room.hands.children[0].rotation.z = (-Math.PI / 6) * (clock.getHours() + clock.getMinutes() / 60)
    room.hands.children[1].rotation.z = (-Math.PI / 30) * clock.getMinutes()
    const time = reduced.matches ? 0 : t
    room.drops.children.forEach((p, i) => {
      p.position.y = 0.915 - ((i * 0.717 + time * (state.weather === 'rain' ? 2.9 : 0.35)) % 1.83)
    })
    room.steam.children.forEach((w, i) => {
      const phase = time * 2.5 + i * Math.PI
      w.rotation.y = 0.48 * Math.sin(phase)
      w.scale.y = 1 + 0.14 * Math.cos(phase)
    })
    room.flames.scale.y = 0.98 + 0.121 * Math.sin(time * 8) + 0.062 * Math.cos(time * 11)
    hearth.intensity = state.zone !== 'living' ? 1.1 : (state.light === 'night' ? 4.6 : 2.5) * room.flames.scale.y
    friends.forEach(({ body, head, eyes }, i) => {
      const bounce = who === i ? jump : 0
      body.position.y = bounce
      body.scale.y = 1 + 0.012 * Math.sin(2.54 * time + i) + bounce * 0.196
      head.rotation.x =
        state.activity === 'nap'
          ? -0.18
          : state.activity === 'read'
            ? -0.145 + 0.024 * Math.sin(time * 1.45)
            : -0.31
      const lean = state.activity === 'nap' ? (i ? 1 : -1) * 0.165 : 0.02
      head.rotation.z = Math.sin(time * 1.14 + i * 3) * 0.054 + lean + bounce * 0.51
      head.rotation.y =
        state.activity === 'hello' ? angle - body.parent!.rotation.y : Math.cos(time * 0.853 + i * 2) * 0.102 + glance(i, time)

      for (const eye of eyes)
        eye.scale.y = state.activity === 'nap' || (time > 0 && (time + i * 1.83) % 4.56 < 0.14) ? 0.12 : 1
    })
    renderer.render(scene, camera)
  }
  frame = requestAnimationFrame(tick)
  let drag: { x: number; y: number; start: number; tilt: number } | undefined
  function down(e: PointerEvent) {
    if (!e.isPrimary) return
    touched = performance.now()
    canvas.setPointerCapture(e.pointerId)
    if (arrangement.down(e)) return
    drag = { x: e.clientX, y: e.clientY, start: target, tilt: goalTilt }
  }
  function move(e: PointerEvent) {
    if (!e.isPrimary) return
    if (!drag) return arrangement.move(e)
    target = T.MathUtils.clamp(drag.start - (e.clientX - drag.x) * 0.005, 0.13, 1.44)
    goalTilt = T.MathUtils.clamp(drag.tilt + (e.clientY - drag.y) * 0.003, 0.21, 0.83)
  }
  function up(e: PointerEvent) {
    if (!e.isPrimary) return
    if (!drag) return arrangement.up()
    if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) {
      const rect = canvas.getBoundingClientRect()
      const ray = new T.Raycaster()
      ray.setFromCamera(
        new T.Vector2((2 * (e.clientX - rect.x)) / rect.width - 1, 1 - (2 * (e.clientY - rect.y)) / rect.height),
        camera,
      )
      const i = friends.findIndex((f) => ray.intersectObject(f.body, true).length > 0)
      if (i >= 0) {
        wave(i)
        tap(i === 1 ? 'yier' : 'bubu')
      } else if (room) {
        const { parts } = room
        const hit = (['sofa', 'shelf'] as const)
          .filter((id) => door(state.zone, id))
          .flatMap((id) => ray.intersectObject(parts[id], true).slice(0, 1).map((h) => ({ id, at: h.distance })))
          .sort((a, b) => a.at - b.at)[0]
        if (hit) tap(hit.id)
      }
    }
    drag = undefined
  }
  function cancel() {
    arrangement.cancel()
    drag = undefined
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', cancel)
  return {
    update,
    position,
    wave,
    view(delta: number) {
      if (!delta) {
        target = 0.76
        goalTilt = 0.448
        zoom = 1
      } else zoom = T.MathUtils.clamp(zoom + delta, 0.8, 1.78)
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      last = 0
    },
    destroy() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', cancel)
      kit.dispose()
      library.dispose()
      arrangement.dispose()
      sun.shadow.dispose()
      renderer.dispose()
    },
  }
}
