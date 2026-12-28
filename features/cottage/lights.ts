import * as T from 'three'
import { paint, type Light, type Weather } from './art'
import { size, type Zone } from './placement'

// 窗玻璃在世界里的中心和半边长（和 room.ts 里的窗户对齐）
export const pane = {
  x: -2.82 * size,
  y: 2.3,
  z: 0.03 * size,
  wide: 1.18 * size,
  high: 0.93,
}
const DISTANCE = 14

type Mood = {
  sky: number
  ground: number
  ambient: number
  sun: [number, number]
  beam: [number, number]
  from: [number, number, number]
  lamp: number
  fire: Record<Zone, number>
}
const moods: Record<Light, Mood> = {
  day: {
    sky: 0xfff3e6,
    ground: 0xffd1b2,
    ambient: 1.66,
    sun: [0xfff0dc, 1.5],
    beam: [0xffd98a, 6.5],
    from: [-1, 0.68, -0.42],
    lamp: 1,
    fire: { living: 2.4, bedroom: 1, study: 0.6 },
  },
  dusk: {
    sky: 0xffddd4,
    ground: 0xe89a78,
    ambient: 1.45,
    sun: [0xffbe92, 0.95],
    beam: [0xffa35c, 9],
    from: [-1, 0.6, -0.34],
    lamp: 2.8,
    fire: { living: 4.2, bedroom: 2.4, study: 0.6 },
  },
  night: {
    sky: 0x8f9ce0,
    ground: 0x9a6a5a,
    ambient: 1.25,
    sun: [0xa9b8ff, 0.55],
    beam: [0xaebcff, 2.6],
    from: [-1, 0.68, -0.42],
    lamp: 4.4,
    fire: { living: 5.6, bedroom: 3.4, study: 2 },
  },
}
// 下雨下雪时窗外的光淡一些
const haze: Record<Weather, number> = { clear: 1, snow: 0.5, rain: 0.2 }

// 从光那边看过来的窗格，画成一张小遮片：只有玻璃的地方透光。
export function windowMask(camera: T.Camera) {
  camera.updateMatrixWorld(true)
  const at = (u: number, v: number) => {
    const p = new T.Vector3(pane.x, pane.y + v * pane.high, pane.z + u * pane.wide).project(camera)
    return [(p.x + 1) * 256, (1 - p.y) * 256]
  }
  return paint((c) => {
    c.fillStyle = '#000000'
    c.fillRect(0, 0, 512, 512)
    // 四块玻璃，中间空出窗棂
    for (const u of [-1, 1])
      for (const v of [-1, 1]) {
        // 由虚到实描三遍，边缘才柔和
        for (const [inset, tone] of [
          [0, '#565656'],
          [0.014, '#a8a8a8'],
          [0.028, '#ffffff'],
        ] as const) {
          c.fillStyle = tone
          c.beginPath()
          for (const [a, b] of [
            [0.03, 0.04],
            [1, 0.04],
            [1, 1],
            [0.03, 1],
          ]) {
            const [x, y] = at(u * (a < 0.5 ? a + inset : a - inset), v * (b < 0.5 ? b + inset : b - inset))
            c.lineTo(x, y)
          }
          c.fill()
        }
      }
  }, 256)
}

export function lighting(scene: T.Scene) {
  const ambient = new T.HemisphereLight()
  const sun = new T.DirectionalLight()
  sun.position.set(3.5, 8, 4.1)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, {
    left: -5.2,
    right: 5.2,
    top: 5.2,
    bottom: -5.2,
    near: 0.1,
    far: 22,
  })
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.014
  // 从窗户照进来的那一道光。影子只在布置变了时重画，平时不花力气。
  const beam = new T.SpotLight(0xffffff, 1, 0, Math.atan(1.95 / DISTANCE), 0, 0)
  beam.target.position.set(pane.x, pane.y, pane.z)
  beam.castShadow = true
  beam.shadow.mapSize.set(512, 512)
  Object.assign(beam.shadow.camera, { near: 10, far: 30 })
  beam.shadow.bias = -0.0006
  beam.shadow.normalBias = 0.02
  const hearth = new T.PointLight(0xff8a3c, 1, 7, 1.35)
  const lamp = new T.PointLight(0xffbb6c, 1, 6.5, 1.4)
  scene.add(ambient, sun, beam, beam.target, hearth, lamp)

  let glow = 1,
    fire = 1,
    flicker = false,
    aimed = ''
  function set(light: Light, weather: Weather, zone: Zone) {
    const mood = moods[light]
    ambient.color.set(mood.sky)
    ambient.groundColor.set(mood.ground)
    ambient.intensity = mood.ambient
    sun.color.set(mood.sun[0])
    sun.intensity = mood.sun[1]
    beam.color.set(mood.beam[0])
    beam.intensity = mood.beam[1] * haze[weather]
    glow = mood.lamp
    fire = mood.fire[zone]
    flicker = zone === 'living'
    hearth.color.set(flicker ? 0xff8a3c : 0xffc070)
    hearth.position.set(0.54 * size, flicker ? 0.94 : 2, -1.25 * size)
    hearth.intensity = fire
    if (aimed === mood.from.join()) return
    aimed = mood.from.join()
    beam.position
      .set(...mood.from)
      .normalize()
      .multiplyScalar(DISTANCE)
      .add(beam.target.position)
    beam.updateMatrixWorld()
    beam.target.updateMatrixWorld()
    beam.shadow.updateMatrices(beam)
    beam.map?.dispose()
    beam.map = windowMask(beam.shadow.camera)
  }
  return {
    set,
    // 台灯放在哪，光就在哪；没有台灯时只剩灯串的一点光。
    follow(at?: T.Vector3) {
      if (at) lamp.position.set(at.x, 2.05, at.z)
      else lamp.position.set(-0.4, 2.9, -1.6)
      lamp.intensity = at ? glow : glow * 0.45
    },
    flames(scale: number) {
      hearth.intensity = flicker ? fire * scale : fire
    },
    // 墙不能挡住从窗户进来的光，所以墙和地板不进这盏灯的影子。
    letThrough(o: T.Object3D) {
      o.onBeforeShadow = (_r, _o, _c, view, _g, depth) => {
        if (view === beam.shadow.camera) depth.depthWrite = depth.colorWrite = false
      }
      o.onAfterShadow = (_r, _o, _c, _v, _g, depth) => {
        depth.depthWrite = depth.colorWrite = true
      }
    },
    dispose() {
      beam.map?.dispose()
      sun.shadow.dispose()
      beam.shadow.dispose()
    },
  }
}
