import * as T from 'three'
import { dimensions, fits, movable, onRug, present, type Positions, type Zone, type Piece } from './placement'
import type { Layout } from './model'
import type { friend } from './friends'

export type EditControls = {
  selected: Piece
  select: (id: Piece) => void
  commit: (next: Positions) => void
  blocked: () => void
}
export function editor(world: T.Group, camera: T.Camera, canvas: HTMLCanvasElement, invalidate: (poses: Positions) => void) {
  const floor = new T.Plane(new T.Vector3(0, 1, 0), 0)
  const ray = new T.Raycaster()
  const pad = new T.Mesh(
    new T.BoxGeometry(1, 0.032, 1),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }),
  )
  const trim = new T.LineSegments(new T.EdgesGeometry(pad.geometry), new T.LineBasicMaterial({ color: '#fff9ee' }))
  pad.add(trim)
  let pieces: Record<Piece, T.Group>,
    positions: Positions,
    layout: Layout,
    zone: Zone,
    residents: ReturnType<typeof friend>[]
  let controls: EditControls | undefined
  let drag: { id: Piece; offset: T.Vector3; at: Positions } | undefined
  const point = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect()
    ray.setFromCamera(
      new T.Vector2((2 * (e.clientX - rect.x)) / rect.width - 1, 1 - (2 * (e.clientY - rect.y)) / rect.height),
      camera,
    )
    return ray.ray.intersectPlane(floor, new T.Vector3())!
  }
  function draw(poses: Positions, id?: Piece) {
    for (const part of movable) {
      const p = poses[part]
      const y = part !== 'rug' && onRug(p.x, p.z, poses.rug) ? 0.036 : 0
      pieces[part].position.set(p.x, y, p.z)
      pieces[part].rotation.y = (p.turn * Math.PI) / 2
    }
    for (const { root } of residents)
      root.position.y = onRug(root.position.x, root.position.z, poses.rug) ? 0.038 : 0.004
    pad.visible = !!id
    if (id) {
      const { x, z, turn } = poses[id]
      const { w, d } = dimensions(zone, id, turn)
      pad.scale.set(w + 0.14, 1, d + 0.14)
      pad.position.set(x, 0.058, z)
      pad.material.color.set(fits(zone, layout, poses) ? '#73ffd0' : '#ff3053')
    }
    invalidate(poses)
  }
  function sync(
    parts: typeof pieces,
    people: typeof residents,
    space: Zone,
    items: Layout,
    poses: Positions,
    edit?: EditControls,
  ) {
    if (pieces !== parts || positions !== poses || !edit) drag = undefined
    pieces = parts
    positions = poses
    layout = items
    zone = space
    controls = edit
    residents = people
    if (pad.parent !== world) world.add(pad)
    if (!drag) draw(poses, edit?.selected)
  }
  function down(e: PointerEvent) {
    if (!controls) return false
    const pos = point(e)
    const ids = movable.filter((id) => present(layout, id))
    const hits = ray.intersectObjects(
      ids.map((id) => pieces[id]),
      true,
    )
    let id: Piece | undefined
    for (const h of hits) {
      if (!(h.object instanceof T.Mesh) || h.object.material.transparent) continue
      let target: T.Object3D = h.object
      while (target.parent && target.parent !== world) target = target.parent
      id = ids.find((i) => pieces[i] === target)
      if (id) break
    }
    if (id === 'rug' && controls.selected !== 'rug') id = undefined
    const key = id ?? controls.selected
    const p = positions[key]
    drag = { id: key, offset: id ? new T.Vector3(p.x, 0, p.z).sub(pos) : new T.Vector3(), at: positions }
    if (id) {
      controls.select(id)
      draw(positions, id)
    } else move(e)
    return true
  }
  function move(e: PointerEvent) {
    if (!drag) return
    const current = point(e).add(drag.offset),
      { id } = drag
    const snap = (v: number) => Math.round(v * 20) / 20
    drag.at = { ...positions, [id]: { ...positions[id], x: snap(current.x), z: snap(current.z) } }
    draw(drag.at, id)
  }
  function up() {
    if (!drag || !controls) return
    const { id, at } = drag
    drag = undefined
    if (!fits(zone, layout, at)) {
      controls.blocked()
      draw(positions, id)
    } else if (at[id].x !== positions[id].x || at[id].z !== positions[id].z) controls.commit(at)
  }
  function cancel() {
    if (drag) draw(positions, controls?.selected)
    drag = undefined
  }
  return {
    get dragging() {
      return !!drag
    },
    down,
    move,
    up,
    cancel,
    sync,
    dispose() {
      pad.geometry.dispose()
      pad.material.dispose()
      trim.geometry.dispose()
      trim.material.dispose()
    },
  }
}
