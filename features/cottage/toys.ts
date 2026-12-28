import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { fade, maple, shade } from './art'

export const wood = '#ab6140',
  dark = '#72402d',
  trim = '#db9356',
  cream = '#fff0c7',
  cocoa = '#44231d',
  gold = '#ffc44e'
export function toys(soft: T.Texture = shade()) {
  const geometries = new Map<string, T.BufferGeometry>()
  const materials = new Map<string, T.Material>()
  const textures = new Set<T.Texture>()
  const skeletons = new Set<T.Skeleton>()
  textures.add(soft)
  let grain: T.Texture | undefined
  function timber(color: string) {
    if (!grain && typeof document !== 'undefined') {
      grain = maple()
      textures.add(grain)
    }
    const key = 'wood:' + color
    if (!materials.has(key))
      materials.set(
        key,
        new T.MeshStandardMaterial({
          color,
          map: grain ?? null,
          roughness: 0.48,
        }),
      )
    return materials.get(key)!
  }
  function geometry(id: string, build: () => T.BufferGeometry) {
    if (!geometries.has(id)) geometries.set(id, build())
    return geometries.get(id)!
  }
  function mat(color: string) {
    if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.84 }))
    return materials.get(color)!
  }
  // 自己发光的东西：火苗、灯泡
  function bright(color: string) {
    const key = 'bright:' + color
    if (!materials.has(key)) materials.set(key, new T.MeshBasicMaterial({ color }))
    return materials.get(key)!
  }
  // 只给一件东西单独调的材质，跟着房间一起释放
  function own<M extends T.Material>(key: string, material: M) {
    if (!materials.has(key)) materials.set(key, material.clone())
    return materials.get(key) as M
  }
  function put<A extends T.Object3D>(p: T.Object3D, obj: A, x: number, y: number, z: number) {
    p.add(obj)
    obj.position.set(x, y, z)
    return obj
  }
  function group(p: T.Object3D, x = 0, y = 0, z = 0, angle = 0) {
    const g = put(p, new T.Group(), x, y, z)
    g.rotation.y = angle
    return g
  }
  function mesh(p: T.Object3D, shape: T.BufferGeometry, color: string, x: number, y: number, z: number) {
    const obj = put(p, new T.Mesh(shape, mat(color)), x, y, z)
    obj.castShadow = obj.receiveShadow = true
    return obj
  }
  function box(p: T.Object3D, c: string, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.035) {
    const geo = geometry([w, h, d, r].join(), () => new RoundedBoxGeometry(w, h, d, r > 0.08 ? 3 : 1, r))
    return mesh(p, geo, c, x, y, z)
  }
  function board(
    p: T.Object3D,
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.035,
  ) {
    const geo = geometry('board:' + [w, h, d, r].join(), () => new RoundedBoxGeometry(w, h, d, 2, r))
    const plank = put(p, new T.Mesh(geo, timber(c)), x, y, z)
    plank.castShadow = plank.receiveShadow = true
    return plank
  }
  function tabletop(p: T.Object3D, color: string) {
    const top = put(
      p,
      new T.Mesh(
        geometry('tabletop', () => new T.CylinderGeometry(0.763, 0.763, 0.059, 72)),
        timber(color),
      ),
      0,
      0.464,
      0,
    )
    top.scale.z = 0.721
    top.castShadow = top.receiveShadow = true
  }
  function ball(p: T.Object3D, c: string, x: number, y: number, z: number, w: number, h = w, d = w) {
    const geo =
      w > 0.18
        ? geometry('sphere', () => new T.SphereGeometry(1, 28, 20))
        : geometry('dot', () => new T.SphereGeometry(1, 14, 10))
    const b = mesh(p, geo, c, x, y, z)
    b.scale.set(w, h, d)
    return b
  }
  function tube(p: T.Object3D, c: string, x: number, y: number, z: number, r: number, h: number, bottom = r) {
    const shape = geometry('c' + bottom / r, () => new T.CylinderGeometry(1, bottom / r, 1, 32))
    const obj = mesh(p, shape, c, x, y, z)
    obj.scale.set(r, h, r)
    return obj
  }
  function line(p: T.Object3D, c: string, r: number, pts: number[][], opacity = 1) {
    const curve = new T.CatmullRomCurve3(pts.map(([x, y, z]) => new T.Vector3(x, y, z)))
    const stroke = mesh(
      p,
      geometry('l' + JSON.stringify([pts, r]), () => new T.TubeGeometry(curve, 24, r, 8)),
      c,
      0,
      0,
      0,
    )
    if (opacity < 1) {
      const key = c + ':' + opacity
      if (!materials.has(key))
        materials.set(
          key,
          new T.MeshBasicMaterial({
            color: c,
            transparent: true,
            opacity,
            depthWrite: false,
          }),
        )
      stroke.material = materials.get(key)!
      stroke.castShadow = stroke.receiveShadow = false
    }
    return stroke
  }
  function flat(p: T.Object3D, map: T.Texture, x: number, y: number, z: number, w: number, h: number, lit = false) {
    textures.add(map)
    const material = lit ? new T.MeshStandardMaterial({ map }) : new T.MeshBasicMaterial({ map })
    materials.set(map.uuid, material)
    const obj = put(
      p,
      new T.Mesh(
        geometry('plane', () => new T.PlaneGeometry()),
        material,
      ),
      x,
      y,
      z,
    )
    obj.scale.set(w, h, 1)
    obj.receiveShadow = lit
    return obj
  }
  function shadow(p: T.Object3D, x: number, z: number, w: number, d: number, y = 0.01) {
    if (!materials.has('ao'))
      materials.set(
        'ao',
        new T.MeshBasicMaterial({
          color: '#542513',
          transparent: true,
          opacity: 0.55,
          map: soft,
          depthWrite: false,
        }),
      )
    const plane = put(
      p,
      new T.Mesh(
        geometry('plane', () => new T.PlaneGeometry()),
        materials.get('ao'),
      ),
      x,
      y,
      z,
    )
    plane.rotation.x = -Math.PI / 2
    plane.scale.set(w, d, 1)
  }
  // 墙角、墙根压暗一点，房间才有深浅。
  let gradient: T.Texture | undefined
  function crease(p: T.Object3D, at: number[], turn: number[], w: number, h: number, opacity: number) {
    if (!gradient) {
      gradient = fade()
      textures.add(gradient)
    }
    const key = 'crease:' + opacity
    if (!materials.has(key))
      materials.set(
        key,
        new T.MeshBasicMaterial({
          color: '#4a2112',
          transparent: true,
          opacity,
          map: gradient,
          depthWrite: false,
        }),
      )
    const plane = new T.Mesh(
      geometry('plane', () => new T.PlaneGeometry()),
      materials.get(key),
    )
    put(p, plane, at[0], at[1], at[2]).scale.set(w, h, 1)
    plane.rotation.set(turn[0], turn[1], turn[2])
  }
  function glow(p: T.Object3D, x: number, y: number, z: number, size: number) {
    if (!materials.has('glow'))
      materials.set(
        'glow',
        new T.SpriteMaterial({
          map: soft,
          color: '#ffba55',
          blending: T.AdditiveBlending,
          opacity: 0.55,
          depthWrite: false,
        }),
      )
    put(p, new T.Sprite(materials.get('glow') as T.SpriteMaterial), x, y, z).scale.setScalar(size)
  }
  // Batch the repeated planks, leaves, ornaments and books, preserving movable groups.
  const batches: T.InstancedMesh[] = []
  function batch(parent: T.Group) {
    parent.updateWorldMatrix(true, true)
    const inverse = parent.matrixWorld.clone().invert()
    const groups = new Map<T.BufferGeometry, T.Mesh[]>()
    parent.traverse((o) => {
      if (!(o instanceof T.Mesh) || !o.castShadow) return
      if (!groups.has(o.geometry)) groups.set(o.geometry, [])
      groups.get(o.geometry)!.push(o)
    })
    for (const [geo, objects] of groups) {
      if (objects.length < 2) continue
      const textured = (objects[0].material as T.MeshStandardMaterial).map
      const inst = new T.InstancedMesh(geo, textured ? timber('#ffffff') : mat('#ffffff'), objects.length)
      objects.forEach((o, i) => {
        inst.setMatrixAt(i, new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld))
        inst.setColorAt(i, (o.material as T.MeshStandardMaterial).color)
        o.removeFromParent()
      })
      inst.castShadow = inst.receiveShadow = true
      batches.push(inst)
      parent.add(inst)
    }
  }
  // 灯串：灯头和灯泡各画一次，不在墙上留影子。
  function strand(p: T.Object3D, points: [number, number, number][]) {
    const place = new T.Matrix4()
    const parts: [T.BufferGeometry, T.Material, number, T.Vector3][] = [
      [
        geometry('c1', () => new T.CylinderGeometry(1, 1, 1, 32)),
        mat(dark),
        -0.049,
        new T.Vector3(0.032, 0.093, 0.032),
      ],
      [
        geometry('dot', () => new T.SphereGeometry(1, 14, 10)),
        bright('#ffefb0'),
        -0.122,
        new T.Vector3(0.067, 0.081, 0.067),
      ],
    ]
    for (const [geo, material, drop, scale] of parts) {
      const inst = new T.InstancedMesh(geo, material, points.length)
      points.forEach(([x, y, z], i) =>
        inst.setMatrixAt(i, place.compose(new T.Vector3(x, y + drop, z), new T.Quaternion(), scale)),
      )
      batches.push(inst)
      p.add(inst)
    }
  }
  function dispose() {
    for (const bag of [geometries, materials, textures, batches, skeletons])
      for (const resource of bag.values()) resource.dispose()
  }
  return {
    box,
    board,
    tabletop,
    group,
    ball,
    line,
    tube,
    shadow,
    glow,
    crease,
    strand,
    bright,
    own,
    flat,
    batch,
    mesh,
    geometry,
    skeletons,
    dispose,
  }
}
export type Kit = ReturnType<typeof toys>
