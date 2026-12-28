import { BLEND_HEAD_BYTES, readBlendThumb } from './blendThumb'
import { JPEG_PREFIX, MAX_COVER_CHARS, extension, fileKind, mapRole, type AssetType, type MapRole } from './library'

// Makes the gallery picture in the browser before the upload starts, so the
// gallery never has to download the real files. Returns null when a file can't
// be drawn; the asset then shows a plain icon until a cover is chosen.

const WIDTH = 800
const HEIGHT = 500
const MAX_DRAW_BYTES = 150_000_000

function canvas(width: number, height: number) {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  const context = element.getContext('2d')
  if (!context) throw new Error('no 2d canvas')
  return { element, context }
}

function backdrop() {
  const { element, context } = canvas(WIDTH, HEIGHT)
  const glow = context.createRadialGradient(WIDTH / 2, HEIGHT * 0.42, 0, WIDTH / 2, HEIGHT * 0.42, WIDTH * 0.62)
  glow.addColorStop(0, '#4a4e5c')
  glow.addColorStop(1, '#181a22')
  context.fillStyle = glow
  context.fillRect(0, 0, WIDTH, HEIGHT)
  return { element, context }
}

function toJpeg(element: HTMLCanvasElement): string | null {
  for (const quality of [0.85, 0.7, 0.5]) {
    const url = element.toDataURL('image/jpeg', quality)
    if (url.startsWith(JPEG_PREFIX) && url.length <= MAX_COVER_CHARS) return url
  }
  return null
}

export async function pictureCover(file: Blob): Promise<string | null> {
  const picture = await createImageBitmap(file)
  const { element, context } = backdrop()
  const scale = Math.max(WIDTH / picture.width, HEIGHT / picture.height)
  const w = picture.width * scale
  const h = picture.height * scale
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h)
  picture.close()
  return toJpeg(element)
}

async function blendCover(file: File): Promise<string | null> {
  const thumb = readBlendThumb(await file.slice(0, BLEND_HEAD_BYTES).arrayBuffer())
  if (!thumb) return null
  const small = canvas(thumb.width, thumb.height)
  small.context.putImageData(new ImageData(thumb.pixels, thumb.width, thumb.height), 0, 0)
  const { element, context } = backdrop()
  const scale = Math.min(WIDTH / thumb.width, HEIGHT / thumb.height)
  const w = thumb.width * scale
  const h = thumb.height * scale
  context.imageSmoothingQuality = 'high'
  context.drawImage(small.element, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h)
  return toJpeg(element)
}

type Three = typeof import('three')
type Texture = import('three').Texture

async function rawTexture(file: File): Promise<Texture | null> {
  const ext = extension(file.name)
  const url = URL.createObjectURL(file)
  try {
    if (ext === 'exr') return await new (await import('three/addons/loaders/EXRLoader.js')).EXRLoader().loadAsync(url)
    if (ext === 'hdr') return await new (await import('three/addons/loaders/HDRLoader.js')).HDRLoader().loadAsync(url)
    if (ext === 'tga') return await new (await import('three/addons/loaders/TGALoader.js')).TGALoader().loadAsync(url)
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Large maps are shrunk first: a 4K map would need 64 MB of graphics memory.
async function mapTexture(T: Three, file: File): Promise<Texture | null> {
  if (fileKind(file.name) === 'raw') return rawTexture(file)
  const picture = await createImageBitmap(file)
  const scale = Math.min(1, 1024 / Math.max(picture.width, picture.height))
  const { element, context } = canvas(Math.max(1, Math.round(picture.width * scale)), Math.max(1, Math.round(picture.height * scale)))
  context.drawImage(picture, 0, 0, element.width, element.height)
  picture.close()
  return new T.CanvasTexture(element)
}

async function studio(T: Three) {
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js')
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(WIDTH, HEIGHT, false)
  renderer.toneMapping = T.ACESFilmicToneMapping
  const scene = new T.Scene()
  const generator = new T.PMREMGenerator(renderer)
  const room = generator.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = room.texture
  scene.environmentIntensity = 0.7
  const key = new T.DirectionalLight(0xffffff, 2.4)
  key.position.set(-3, 4, 4)
  const rim = new T.DirectionalLight(0xbfd0ff, 1)
  rim.position.set(4, 1, -2)
  scene.add(key, rim)
  return {
    scene,
    shoot(camera: import('three').Camera): string | null {
      renderer.render(scene, camera)
      const { element, context } = backdrop()
      context.drawImage(renderer.domElement, 0, 0, WIDTH, HEIGHT)
      return toJpeg(element)
    },
    close() {
      room.dispose()
      generator.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

async function ballCover(maps: Partial<Record<MapRole, File>>): Promise<string | null> {
  const T = await import('three')
  const set = await studio(T)
  try {
    const material = new T.MeshPhysicalMaterial({ roughness: 0.55 })
    const load = async (role: MapRole) => {
      const file = maps[role]
      if (!file) return null
      const texture = await mapTexture(T, file).catch(() => null)
      if (!texture) return null
      texture.wrapS = texture.wrapT = T.RepeatWrapping
      texture.repeat.set(2, 1) // a sphere is twice as wide as it is tall
      if (role === 'color' && fileKind(file.name) === 'image') texture.colorSpace = T.SRGBColorSpace
      return texture
    }
    material.map = await load('color')
    material.normalMap = await load('normal')
    if (maps.normal && /dx|directx/i.test(maps.normal.name)) material.normalScale.y = -1
    material.roughnessMap = await load('rough')
    if (material.roughnessMap) material.roughness = 1
    material.metalnessMap = await load('metal')
    if (material.metalnessMap) material.metalness = 1
    material.aoMap = await load('ao')
    if (!material.normalMap) material.bumpMap = await load('height')
    if (!material.map && !material.normalMap && !material.roughnessMap && !material.bumpMap) return null
    const ball = new T.Mesh(new T.SphereGeometry(1, 96, 64), material)
    ball.rotation.y = -0.5
    set.scene.add(ball)
    const camera = new T.PerspectiveCamera(30, WIDTH / HEIGHT, 0.1, 20)
    camera.position.set(0, 0.25, 4.7)
    camera.lookAt(0, 0, 0)
    return set.shoot(camera)
  } finally {
    set.close()
  }
}

// EXR, HDR and TGA pictures, which browsers can't show by themselves.
async function rawCover(file: File): Promise<string | null> {
  const T = await import('three')
  const texture = await rawTexture(file)
  if (!texture) return null
  const set = await studio(T)
  try {
    const size = texture.image as { width: number; height: number }
    const ratio = size.width / size.height / (WIDTH / HEIGHT)
    const plane = new T.Mesh(new T.PlaneGeometry(Math.max(2, 2 * ratio), Math.max(2, 2 / ratio)), new T.MeshBasicMaterial({ map: texture }))
    set.scene.add(plane)
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
    camera.position.z = 1
    return set.shoot(camera)
  } finally {
    texture.dispose()
    set.close()
  }
}

// 模型文件里可以写别处的网址（贴图、.bin）。只用文件自己带的，不替陌生文件去连外面。
function onlyInside(T: Three) {
  const manager = new T.LoadingManager()
  manager.setURLModifier((url) => (/^(data|blob):/.test(url) ? url : 'data:,'))
  return manager
}

export async function loadModel(T: Three, file: File): Promise<import('three').Object3D | null> {
  const plain = () => new T.MeshStandardMaterial({ color: 0xb9bdc9, roughness: 0.6 })
  switch (extension(file.name)) {
    case 'glb':
    case 'gltf': {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
      const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js')
      return (await new GLTFLoader(onlyInside(T)).setMeshoptDecoder(MeshoptDecoder).parseAsync(await file.arrayBuffer(), '')).scene
    }
    case 'fbx': {
      const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js')
      return new FBXLoader(onlyInside(T)).parse(await file.arrayBuffer(), '')
    }
    case 'obj': {
      const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js')
      const object = new OBJLoader().parse(await file.text())
      object.traverse((part) => {
        if (part instanceof T.Mesh) part.material = plain()
      })
      return object
    }
    case 'stl':
    case 'ply': {
      const data = await file.arrayBuffer()
      const shape =
        extension(file.name) === 'stl'
          ? new (await import('three/addons/loaders/STLLoader.js')).STLLoader().parse(data)
          : new (await import('three/addons/loaders/PLYLoader.js')).PLYLoader().parse(data)
      if (!shape.getAttribute('normal')) shape.computeVertexNormals()
      const material = plain()
      if (shape.getAttribute('color')) Object.assign(material, { vertexColors: true, color: new T.Color(0xffffff) })
      const mesh = new T.Mesh(shape, material)
      mesh.rotation.x = -Math.PI / 2 // these formats usually have Z pointing up, like Blender
      return new T.Group().add(mesh)
    }
    default:
      return null
  }
}

async function modelCover(file: File): Promise<string | null> {
  const T = await import('three')
  const model = await loadModel(T, file)
  if (!model) return null
  const set = await studio(T)
  try {
    set.scene.add(model)
    model.updateMatrixWorld(true)
    const ball = new T.Box3().setFromObject(model).getBoundingSphere(new T.Sphere())
    if (!Number.isFinite(ball.radius) || ball.radius <= 0) return null
    const camera = new T.PerspectiveCamera(30, WIDTH / HEIGHT, ball.radius / 100, ball.radius * 20)
    camera.position.copy(ball.center).add(new T.Vector3(0.75, 0.5, 1).normalize().multiplyScalar(ball.radius * 3.6))
    camera.lookAt(ball.center)
    return set.shoot(camera)
  } finally {
    set.close()
  }
}

export async function makeCover(files: File[], type: AssetType): Promise<string | null> {
  const small = files.filter((file) => file.size <= MAX_DRAW_BYTES || fileKind(file.name) === 'blend')
  const pictures = small.filter((file) => fileKind(file.name) === 'image')
  const maps: Partial<Record<MapRole, File>> = {}
  for (const file of small) {
    const role = mapRole(file.name)
    if (role && !maps[role]) maps[role] = file
  }
  // A picture next to a scene or model, without a map's name, is most likely its render.
  const render = pictures.find((file) => !mapRole(file.name))
  const tries: (() => Promise<string | null>)[] = []
  const blend = small.find((file) => fileKind(file.name) === 'blend')
  const model = small.find((file) => fileKind(file.name) === 'model')
  const raw = small.find((file) => fileKind(file.name) === 'raw')
  if ((blend || model) && render) tries.push(() => pictureCover(render))
  if (blend) tries.push(() => blendCover(blend))
  if (model) tries.push(() => modelCover(model))
  if (type === 'material') tries.push(() => ballCover(maps.color || !render ? maps : { ...maps, color: render }))
  const picture = maps.color && fileKind(maps.color.name) === 'image' ? maps.color : (render ?? pictures[0])
  if (picture) tries.push(() => pictureCover(picture))
  if (raw) tries.push(() => rawCover(raw))
  for (const attempt of tries) {
    try {
      const cover = await attempt()
      if (cover) return cover
    } catch (error) {
      console.warn('Preview failed:', error)
    }
  }
  return null
}
