import * as T from 'three'
import { cocoa, cream, gold, type Kit } from './toys'

type Prop = 'book' | 'cup' | undefined

// The merged Blender surface spans both the torso and face. The shoulders
// follow the nod gradually while the feet and book stay in the body's frame.
function bindCoat(k: Kit, coat: T.Mesh, face: T.Object3D) {
  const geo = coat.geometry as T.BufferGeometry
  const pivot = face.position.y - 0.225
  if (!geo.hasAttribute('skinWeight')) {
    const pos = geo.getAttribute('position')
    const indices = new Uint16Array(pos.count * 4)
    const weights = new Float32Array(pos.count * 4)
    for (let i = 0; i < pos.count; i++) {
      const w = T.MathUtils.smootherstep(pos.getY(i), 0.27, pivot - 0.1)
      indices[i * 4 + 1] = 1
      weights[i * 4] = 1 - w
      weights[i * 4 + 1] = w
    }
    geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4))
    geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  }
  const skin = new T.SkinnedMesh(geo, coat.material)
  skin.name = coat.name
  skin.castShadow = true
  coat.parent!.add(skin)
  coat.removeFromParent()
  const torso = new T.Bone()
  const head = new T.Bone()
  head.position.y = pivot
  face.position.y -= pivot
  head.add(face)
  torso.add(head)
  skin.add(torso)
  skin.bind(new T.Skeleton([torso, head]))
  k.skeletons.add(skin.skeleton)
  return head
}

// The Blender portraits have asymmetric arms and raised feet. Fit each limb to
// the in-room stance using its own local radii, including the shorter winter paws.
function fitLimb(part: T.Mesh, x: number, y: number, z: number) {
  const geometry = part.geometry as T.BufferGeometry
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const size = geometry.boundingBox!.getSize(new T.Vector3())
  part.scale.set((2 * x) / size.x, (2 * y) / size.y, (2 * z) / size.z)
  part.rotation.set(0, 0, 0)
}

function posePaw(part: T.Mesh, side: number, prop: Prop) {
  if (prop === 'book') {
    // The forearm ends at the outer edge of the open book, outside both covers.
    fitLimb(part, 0.105, 0.224, 0.114)
    part.position.set(side * 0.378, 0.438, 0.31)
    part.rotation.x = -1.28
  } else if (prop === 'cup') {
    fitLimb(part, 0.106, 0.231, 0.11)
    part.position.set(side * 0.276, 0.47, 0.332)
    part.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(-side * 0.48, -0.18, 1).normalize())
  } else {
    fitLimb(part, 0.112, 0.198, 0.123)
    part.position.set(side * 0.411, 0.465, 0.107)
    part.rotation.z = side * 0.49
  }
}

function storybook(k: Kit, body: T.Group, panda: boolean) {
  const book = k.group(body, 0, 0.422, 0.61)
  book.name = 'Storybook'
  book.rotation.x = 0.48
  const cover = panda ? '#bd524c' : '#337679'
  const binding = panda ? '#873532' : '#215257'
  for (const side of [-1, 1]) {
    const half = k.group(book, 0, 0, 0, side * 0.46)
    const x = side * 0.172
    k.box(half, '#ffedc6', x, 0, -0.043, 0.32, 0.295, 0.064, 0.01)
    k.box(half, '#dfb579', x, 0.148, -0.043, 0.299, 0.002, 0.006, 0.001)
    k.box(half, cover, x, 0, 0, 0.344, 0.33, 0.028, 0.012).name = side > 0 ? 'Cover.L' : 'Cover.R'
    for (const y of [-0.128, 0.128]) k.box(half, gold, x, y, 0.015, 0.241, 0.008, 0.004, 0.002)
    if (side === 1) {
      for (let j = 0; j < 5; j++) {
        const a = (j * 2 * Math.PI) / 5
        k.ball(half, cream, x + 0.044 * Math.sin(a), 0.044 * Math.cos(a), 0.017, 0.022, 0.034, 0.006).rotation.z = -a
      }
      k.ball(half, gold, x, 0, 0.022, 0.03, 0.03, 0.007)
    }
  }
  k.box(book, binding, 0, 0, -0.018, 0.054, 0.334, 0.074, 0.022)
  k.box(book, '#f7ae48', -0.049, -0.164, -0.061, 0.038, 0.104, 0.009, 0.004)
}

export function friend(k: Kit, parent: T.Group, panda: boolean, prop: Prop, model?: T.Group) {
  const { group, ball, box, shadow, line } = k
  const root = group(parent, panda ? 0.78 : -0.37, 0.06, panda ? -0.34 : 0.68, panda ? 0.32 : 1.04)
  root.scale.setScalar(panda ? 1.015 : 1.09)
  shadow(root, 0, 0.04, 1.45, 1.13)
  const body = group(root)
  if (prop === 'book') storybook(k, body, panda)
  if (model) {
    const character = model.clone()
    const eyes: T.Object3D[] = []
    let head: T.Object3D | undefined
    let coat: T.Mesh | undefined
    character.traverse((part) => {
      const name = part.userData.name as string | undefined
      if (name?.endsWith('.Head')) head = part
      if (name?.includes('.Eye.')) eyes.push(part)
      if (!name || !(part instanceof T.Mesh)) return
      const side = name.endsWith('.L') ? 1 : -1
      if (name.endsWith('.Coat')) coat = part
      if (name.includes('.Bow')) {
        part.position.x -= 0.046
        part.position.y -= 0.031
        part.position.z += 0.044
      }
      if (name.includes('.Step.')) {
        fitLimb(part, 0.155, 0.149, 0.19)
        part.position.set(side * 0.213, panda ? 0.195 : 0.147, 0.17)
        shadow(root, part.position.x, 0.17, 0.51, 0.55, 0.006)
      } else if (name.includes('.Boot.')) {
        fitLimb(part, 0.132, 0.071, 0.166)
        part.position.set(side * 0.213, 0.069, 0.189)
      } else if (/\.(Hug|Paw)\./.test(name)) {
        posePaw(part, side, prop)
      }
    })
    if (head) {
      // The everyday Yier portrait has smiling arcs. Use their surface anchors
      // for open, blinking eyes while reading, keeping the smile in other poses.
      if (prop === 'book' && !eyes.length) {
        for (const part of [...head.children]) {
          const name = part.userData.name
          if (name?.includes('.Happy.')) part.visible = false
          if (!name?.includes('.Arc.')) continue
          part.visible = false
          const pivot = group(head, 0, 0, 0, Math.sign(part.position.x) * 0.32)
          pivot.position.copy(part.position)
          ball(pivot, '#482d27', 0, -0.009, 0, 0.054, 0.057, 0.015).castShadow = false
          eyes.push(pivot)
        }
      }
      if (coat) head = bindCoat(k, coat, head)
      root.scale.setScalar(1)
      body.add(character)
      return { root, body, head, eyes }
    }
  }
  const fur = panda ? '#fffaf3' : '#cf9979'
  const bag = panda ? '#ffbb31' : '#61bad7'
  const edge = panda ? '#a65a1a' : '#306888'
  ball(body, fur, 0, 0.42, 0, 0.41, 0.47, 0.352)
  for (const side of [-1, 1]) {
    ball(body, panda ? cocoa : fur, 0.229 * side, 0.146, 0.218, 0.165, 0.153, 0.211).rotation.y = side * 0.18
    posePaw(ball(body, fur, 0, 0, 0, 1), side, prop)
  }
  line(body, bag, 0.032, [
    [0.333, 0.372, -0.176],
    [0.163, 0.48, -0.331],
    [-0.122, 0.631, -0.302],
    [-0.282, 0.719, -0.109],
    [-0.298, 0.732, 0],
    [-0.31, 0.74, 0.105],
    [-0.19, 0.62, 0.289],
    [-0.035, 0.537, 0.351],
    [0.09, 0.48, 0.35],
    [0.36, 0.39, 0.23],
  ])
  const purse = group(body, 0.347, 0.32, 0.247, 0.47)
  purse.rotation.z = 0.08
  box(purse, edge, 0, 0, 0, 0.33, 0.247, 0.132, 0.065)
  box(purse, bag, 0, 0, 0.02, 0.315, 0.23, 0.127, 0.063)
  box(purse, edge, 0, 0.045, 0.061, 0.31, 0.135, 0.065, 0.05)
  box(purse, bag, 0, 0.053, 0.068, 0.31, 0.132, 0.07, 0.05)
  for (let j = 0; j < 8; j++) ball(purse, cream, (j - 3.5) * 0.032, 0.036, 0.104, 0.009, 0.004, 0.004)
  if (panda) {
    for (let i = 0; i < 5; i++)
      ball(
        purse,
        cream,
        0.023 * Math.sin(i * 1.257),
        0.009 + 0.023 * Math.cos(i * 1.257),
        0.11,
        0.017,
        0.022,
        0.007,
      ).rotation.z = -i * 1.257
    ball(purse, gold, 0, 0.009, 0.12, 0.016)
  } else {
    box(purse, '#954935', 0, 0, 0.107, 0.051, 0.076, 0.023, 0.01)
    ball(purse, gold, 0, 0.011, 0.119, 0.018)
  }
  if (panda)
    for (const side of [-1, 1])
      ball(body, cocoa, 0.074 * side, 0.677, 0.303, 0.092, 0.069, 0.055).rotation.z = 0.38 * side
  if (panda) ball(body, '#321a19', 0, 0.68, 0.344, 0.05, 0.052, 0.04)
  const head = group(body, 0, 1.155, 0)

  // A rounded dome flows into a cushion-shaped jaw. Evaluate the same cross-section
  // for the facial features so blush and the mouth stay flush in profile.
  const power = 2.38
  const radius = (y: number) => {
    const e = y < 0 ? 3.48 : 2.13
    return (1 - 0.069 * y) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(y), e)), 1 / e)
  }
  const depth = (x: number, y: number) => {
    const r = radius(y / 0.481)
    return 0.461 * Math.pow(Math.max(0, r ** power - Math.abs(x / 0.59) ** power), 1 / power)
  }
  const shape = k.geometry('cheeks', () => {
    const geo = new T.SphereGeometry(1, 64, 48)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i),
        a = Math.atan2(pos.getX(i), pos.getZ(i))
      const curve = (n: number) => Math.sign(n) * Math.abs(n) ** (2 / power) * radius(y)
      pos.setXYZ(i, 0.59 * curve(Math.sin(a)), 0.481 * y, 0.461 * curve(Math.cos(a)))
    }
    geo.computeVertexNormals()
    return geo
  })
  k.mesh(head, shape, fur, 0, 0, 0)
  const eyes = []
  for (const s of [-1, 1]) {
    const ear = group(head, s * 0.413, 0.359, 0.004, s * 0.25)
    ball(ear, panda ? cocoa : fur, 0, 0, 0, 0.142, 0.145, 0.113)
    if (!panda) ball(ear, '#593229', 0, 0.002, 0.077, 0.099, 0.099, 0.049)
    const eye = group(head, s * 0.208, -0.083, depth(0.208, -0.083), s * 0.216)
    ball(eye, '#331b18', 0, 0, 0, 0.05, 0.053, 0.023)
    ball(eye, '#fff4da', -0.012, 0.017, 0.022, 0.01)
    eyes.push(eye)
    const flush = k.geometry('blush' + s, () => {
      const geo = new T.CircleGeometry(1, 32)
      const pos = geo.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const x = s * 0.375 + 0.11 * pos.getX(i),
          y = -0.211 + 0.106 * pos.getY(i)
        pos.setXYZ(i, x, y, depth(x, y) + 0.006)
      }
      geo.computeVertexNormals()
      return geo
    })
    k.mesh(head, flush, panda ? '#ffb3af' : '#ffd08b', 0, 0, 0)
    for (const offset of [-0.023, 0.023]) {
      const x = s * 0.375 + offset
      ball(head, panda ? '#f38f94' : '#eea864', x, -0.21, depth(x, -0.21) + 0.011, 0.009, 0.024, 0.008).rotation.z =
        -0.39
    }
    line(head, cocoa, 0.011, [
      [0, -0.096, 0.47],
      [s * 0.028, -0.115, 0.47],
      [s * 0.054, -0.108, 0.467],
      [s * 0.062, -0.087, 0.466],
    ])
  }
  if (panda) {
    ball(head, cocoa, 0, -0.158, 0.47, 0.045, 0.068, 0.014)
    ball(head, '#f38787', 0, -0.16, 0.482, 0.031, 0.052, 0.01)
  }
  return { root, body, head, eyes }
}
