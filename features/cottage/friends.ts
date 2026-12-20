import * as T from 'three'
import { cocoa, cream, gold, type Kit } from './toys'

export function friend(k: Kit, parent: T.Group, panda: boolean, holding: boolean) {
  const { group, ball, box, shadow, line } = k
  const root = group(parent, panda ? 0.78 : -0.37, 0.06, panda ? -0.34 : 0.68, panda ? 0.32 : 1.04)
  if (panda) root.scale.setScalar(0.93)
  shadow(root, 0, 0.04, 1.45, 1.13)
  const body = group(root)
  const fur = panda ? '#fff9ec' : '#c38b65'
  const bag = panda ? '#ffbb31' : '#61bad7'
  const edge = panda ? '#a65a1a' : '#306888'
  ball(body, fur, 0, 0.42, 0, 0.407, 0.46, 0.345)
  for (const side of [-1, 1]) {
    ball(body, panda ? cocoa : fur, 0.235 * side, 0.146, 0.228, 0.17, 0.156, 0.2)
    if (holding) {
      const paw = ball(body, fur, 0.335 * side, 0.49, 0.285, 0.124, 0.127, 0.242)
      paw.rotation.y = -side * 0.36
    } else ball(body, fur, 0.38 * side, 0.47, 0.08, 0.123, 0.2, 0.14).rotation.z = side * 0.36
  }
  line(body, bag, 0.032, [
    [-0.31, 0.74, 0.105],
    [-0.19, 0.62, 0.295],
    [0.09, 0.48, 0.345],
    [0.36, 0.39, 0.23],
  ])
  const purse = group(body, 0.347, 0.32, 0.247, 0.47)
  purse.rotation.z = 0.08
  box(purse, edge, 0, 0, 0, 0.33, 0.247, 0.132, 0.065)
  box(purse, bag, 0, 0, 0.02, 0.315, 0.23, 0.127, 0.063)
  box(purse, edge, 0, 0.045, 0.061, 0.31, 0.135, 0.065, 0.05)
  box(purse, bag, 0, 0.053, 0.068, 0.31, 0.132, 0.07, 0.05)
  ball(purse, gold, 0, 0.011, 0.106, 0.024)
  if (panda)
    for (const side of [-1, 1])
      ball(body, cocoa, 0.066 * side, 0.697, 0.314, 0.083, 0.067, 0.047).rotation.z = 0.38 * side
  const head = group(body, 0, 1.146, 0)
  // Full lower cheeks, a flatter chin and a gently domed crown.
  const shape = k.geometry('cheeks', () => {
    const geo = new T.SphereGeometry(1, 56, 40)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i),
        spread = 1 - 0.09 * y + 0.16 * y * y
      pos.setXYZ(
        i,
        pos.getX(i) * spread * 0.582,
        (y < 0 ? y * (1.22 - 0.22 * y * y) : y) * 0.485,
        pos.getZ(i) * spread * 0.469,
      )
    }
    geo.computeVertexNormals()
    return geo
  })
  k.mesh(head, shape, fur, 0, 0, 0)
  const eyes = []
  for (const s of [-1, 1]) {
    ball(head, panda ? cocoa : fur, s * 0.424, 0.367, 0.008, 0.151, 0.153, 0.121)
    if (!panda) ball(head, cocoa, s * 0.424, 0.372, 0.079, 0.099, 0.101, 0.061)
    const eye = group(head, s * 0.201, -0.041, 0.45, s * 0.28)
    ball(eye, '#341c19', 0, 0, 0, 0.05, 0.052, 0.026)
    ball(eye, cream, -0.012, 0.017, 0.024, 0.009)
    eyes.push(eye)
    const cheek = ball(head, panda ? '#ffaba3' : '#ffc073', s * 0.352, -0.153, 0.376, 0.108, 0.096, 0.03)
    cheek.rotation.order = 'YXZ'
    cheek.rotation.set(0.12, s * 0.605, 0)
    line(head, cocoa, 0.011, [
      [0, -0.08, 0.476],
      [s * 0.034, -0.101, 0.477],
      [s * 0.061, -0.092, 0.475],
      [s * 0.067, -0.076, 0.474],
    ])
  }
  if (panda) {
    ball(head, cocoa, 0, -0.139, 0.473, 0.049, 0.064, 0.012)
    ball(head, '#ec8581', 0, -0.147, 0.483, 0.033, 0.043, 0.01)
  }
  return { root, body, head, eyes }
}
