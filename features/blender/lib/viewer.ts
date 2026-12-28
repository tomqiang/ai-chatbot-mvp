import { loadModel } from './preview'

// 详情里的 3D 预览：点了才加载 three.js 和文件，关掉就全部放掉。

export const LIGHTS = [
  { id: 'studio', label: '摄影棚' },
  { id: 'side', label: '侧光' },
  { id: 'flat', label: '平光' },
] as const
export type LightId = (typeof LIGHTS)[number]['id']

export const BACKDROPS = [
  { id: 'dark', label: '深色', color: '#23262f' },
  { id: 'mid', label: '中灰', color: '#8b8f99' },
  { id: 'light', label: '浅色', color: '#eceae5' },
] as const
export type BackdropId = (typeof BACKDROPS)[number]['id']

export interface ModelInfo {
  triangles: number
  meshes: number
  materials: number
  size: [number, number, number] // 文件里的单位，不一定是米
  clips: number
}

export async function openModel(canvas: HTMLCanvasElement, file: File) {
  const T = await import('three')
  const [{ OrbitControls }, { RoomEnvironment }, model] = await Promise.all([
    import('three/addons/controls/OrbitControls.js'),
    import('three/addons/environments/RoomEnvironment.js'),
    loadModel(T, file),
  ])
  if (!model) throw new Error('这种文件不能预览')
  model.updateMatrixWorld(true)
  const box = new T.Box3().setFromObject(model)
  const ball = box.getBoundingSphere(new T.Sphere())
  if (!Number.isFinite(ball.radius) || ball.radius <= 0) throw new Error('这个文件里没有能看的模型')

  const geometries = new Set<import('three').BufferGeometry>()
  const materials = new Set<import('three').Material>()
  const info: ModelInfo = { triangles: 0, meshes: 0, materials: 0, size: box.getSize(new T.Vector3()).toArray(), clips: model.animations.length }
  model.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    const geometry = part.geometry as import('three').BufferGeometry
    info.meshes++
    info.triangles += Math.round((geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0) / 3)
    geometries.add(geometry)
    for (const material of [part.material].flat()) materials.add(material)
  })
  info.materials = materials.size

  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
  renderer.toneMapping = T.ACESFilmicToneMapping
  const scene = new T.Scene()
  scene.add(model)
  const generator = new T.PMREMGenerator(renderer)
  const room = generator.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = room.texture
  const key = new T.DirectionalLight(0xffffff, 2.4)
  const rim = new T.DirectionalLight(0xbfd0ff, 1)
  for (const light of [key, rim]) {
    light.target.position.copy(ball.center)
    scene.add(light, light.target)
  }
  const aim = (light: import('three').DirectionalLight, x: number, y: number, z: number) =>
    light.position.copy(ball.center).add(new T.Vector3(x, y, z).multiplyScalar(ball.radius))

  const camera = new T.PerspectiveCamera(35, 1, ball.radius / 200, ball.radius * 60)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = false // 停手就停，不用一直画
  controls.minDistance = ball.radius * 0.3
  controls.maxDistance = ball.radius * 14

  let frame = 0
  // 只在有变化时画一帧
  function draw() {
    frame ||= requestAnimationFrame(() => {
      frame = 0
      renderer.render(scene, camera)
    })
  }
  controls.addEventListener('change', draw)
  function reset() {
    controls.target.copy(ball.center)
    camera.position.copy(ball.center).add(new T.Vector3(0.75, 0.5, 1).normalize().multiplyScalar(ball.radius * (camera.aspect < 1 ? 4.4 : 3.5)))
    controls.update()
    draw()
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    draw()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  reset()

  return {
    info,
    reset,
    turn(x: number, y: number) {
      const s = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target))
      s.theta += x
      s.phi = T.MathUtils.clamp(s.phi + y, 0.05, Math.PI - 0.05)
      camera.position.setFromSpherical(s).add(controls.target)
      controls.update()
      draw()
    },
    zoom(by: number) {
      const arm = camera.position.clone().sub(controls.target)
      arm.setLength(T.MathUtils.clamp(arm.length() * by, controls.minDistance, controls.maxDistance))
      camera.position.copy(controls.target).add(arm)
      controls.update()
      draw()
    },
    light(id: LightId) {
      scene.environmentIntensity = id === 'studio' ? 0.7 : id === 'side' ? 0.18 : 1.4
      key.intensity = id === 'studio' ? 2.4 : id === 'side' ? 4 : 0
      rim.intensity = id === 'studio' ? 1 : id === 'side' ? 0.4 : 0
      if (id === 'side') aim(key, -5, 1.2, 0.6)
      else aim(key, -3, 4, 4)
      aim(rim, 4, 1, -2)
      draw()
    },
    backdrop(id: BackdropId) {
      scene.background = new T.Color(BACKDROPS.find((b) => b.id === id)!.color)
      draw()
    },
    wire(on: boolean) {
      for (const material of materials) if ('wireframe' in material) material.wireframe = on
      draw()
    },
    close() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      controls.dispose()
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials) {
        for (const value of Object.values(material)) if (value instanceof T.Texture) value.dispose()
        material.dispose()
      }
      room.dispose()
      generator.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
