import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { defaults, fits, size, zones } from '../features/cottage/placement'
import { decor, initial } from '../features/cottage/model'
import { nookFree } from '../features/cottage/garden'
import { lighting, pane } from '../features/cottage/lights'
import { furnishScene } from '../features/cottage/room'
import { toys } from '../features/cottage/toys'

// 只记下多边形的假画布
type Shape = { color: string; points: number[][] }
const drawn: Shape[] = []
const context = () => {
  let color = '',
    points: number[][] = []
  const real: Record<string, unknown> = {
    beginPath: () => (points = []),
    lineTo: (x: number, y: number) => points.push([x, y]),
    fill: () => drawn.push({ color, points }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  }
  return new Proxy(real, {
    get: (o, key: string) => o[key] ?? (() => {}),
    set: (_o, key, value) => {
      if (key === 'fillStyle') color = value
      return true
    },
  })
}
Object.assign(globalThis, {
  document: {
    createElement: () => {
      const c = context()
      return { width: 1, height: 1, getContext: () => c }
    },
  },
})
const home = { layout: initial } as Parameters<typeof decor>[0]

test('每个房间、每种天气都搭得起来，墙上的装饰合批后没有拖慢画面', () => {
  for (const zone of zones)
    for (const weather of ['clear', 'rain', 'snow'] as const) {
      const kit = toys(new T.Texture())
      const world = new T.Group()
      const room = furnishScene(kit, world, decor(home, zone), 'night', weather, '', true, zone)
      let calls = 0
      room.house.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Sprite) calls++
      })
      assert.ok(calls < 140, `${zone} ${weather}: ${calls}`)
      assert.equal(room.nook.parent, world)
      kit.dispose()
    }
})

test('新装饰不改家具能放的地方，默认摆放都还合规', () => {
  for (const zone of zones) {
    const layout = decor(home, zone)
    assert.ok(fits(zone, layout, defaults(zone)))
    assert.ok(nookFree(layout, defaults(zone)))
  }
})

test('书柜或圣诞树搬到左墙搁板下面，搁板就收起来', () => {
  const poses = defaults('living')
  assert.equal(nookFree(initial, { ...poses, shelf: { x: -3, z: 2.8, turn: 1 } }), false)
  assert.equal(nookFree({ ...initial, left: 'pine' }, poses), false)
  assert.equal(nookFree({ ...initial, left: 'fern' }, poses), true)
})

test('窗外的光只从玻璃透进来，落在屋里的地板上', () => {
  for (const light of ['day', 'dusk', 'night'] as const) {
    drawn.length = 0
    const scene = new T.Scene()
    const lights = lighting(scene)
    lights.set(light, 'clear', 'living')
    const beam = scene.children.find((o): o is T.SpotLight => o instanceof T.SpotLight)!
    assert.ok(beam.map)
    const glass = drawn.filter((d) => d.color === '#ffffff')
    assert.equal(glass.length, 4)
    // 整块玻璃都落在光锥里
    for (const { points } of drawn)
      for (const [x, y] of points) assert.ok(Math.hypot(x - 256, y - 256) < 254, light)
    // 窗户四角顺着光往下落到地板，都在屋子里，不会照到外面的草
    const way = beam.target.position.clone().sub(beam.position).normalize()
    for (const u of [-1, 1])
      for (const v of [-1, 1]) {
        const p = new T.Vector3(pane.x, pane.y + v * pane.high, pane.z + u * pane.wide)
        p.addScaledVector(way, -p.y / way.y)
        assert.ok(Math.abs(p.x) < 3.28 * size && Math.abs(p.z) < 3.28 * size, `${light} ${p.x} ${p.z}`)
      }
    lights.dispose()
  }
})

test('灯跟着台灯走；没有台灯时只留灯串的光', () => {
  const scene = new T.Scene()
  const lights = lighting(scene)
  lights.set('night', 'clear', 'living')
  const lamp = scene.children.filter((o): o is T.PointLight => o instanceof T.PointLight)[1]
  lights.follow(new T.Vector3(2, 0, -1))
  assert.deepEqual([lamp.position.x, lamp.position.z], [2, -1])
  const full = lamp.intensity
  lights.follow()
  assert.ok(lamp.intensity < full)
  lights.dispose()
})

test('墙不挡窗外的光，只在那盏灯的影子里让开，画完恢复', () => {
  const scene = new T.Scene()
  const lights = lighting(scene)
  const wall = new T.Mesh()
  lights.letThrough(wall)
  const depth = new T.MeshDepthMaterial()
  const cast = (l: T.SpotLight | T.DirectionalLight) => {
    const args = [undefined, wall, undefined, l.shadow.camera, wall.geometry, depth, undefined] as unknown as Parameters<
      typeof wall.onBeforeShadow
    >
    wall.onBeforeShadow(...args)
    const during = depth.depthWrite
    wall.onAfterShadow(...args)
    assert.ok(depth.depthWrite && depth.colorWrite)
    return during
  }
  assert.equal(cast(scene.children.find((o) => o instanceof T.SpotLight) as T.SpotLight), false)
  assert.equal(cast(scene.children.find((o) => o instanceof T.DirectionalLight) as T.DirectionalLight), true)
  lights.dispose()
})
