import * as T from 'three'
import { carpet, landscape, type Weather, type Light } from './art'
import { bunting, garden, nook as corner, stockings } from './garden'
import { goods, type Item, type Layout } from './model'
import { wood, trim, dark, gold, cream, cocoa, type Kit } from './toys'

const red = '#d7543a',
  leaf = '#438463',
  teal = '#41908e'
const colors = [teal, red, '#efaa44', '#80a982', '#e9866c', cream]
import { theme } from './themes'
import { size, type Zone } from './placement'
export function furnishScene(
  k: Kit,
  world: T.Group,
  layout: Layout,
  light: Light,
  weather: Weather,
  place: string,
  drinking: boolean,
  zone: Zone,
  details?: T.Group,
) {
  const { group, box, ball, tube, line, shadow, flat, glow } = k
  // Attach after batching so the procedural instancer never replaces a vertex-colored mesh.
  const additions: [T.Group, T.Mesh][] = []
  function detail(parent: T.Group, name: string) {
    const source = details?.getObjectByName('detail_' + name)
    if (!(source instanceof T.Mesh)) return
    const copy = source.clone()
    additions.push([parent, copy])
    return copy
  }
  const house = group(world)
  house.scale.set(size, 1, size)
  detail(house, 'walls')
  detail(house, zone)
  const curtains = detail(house, 'curtains')
  if (curtains) curtains.material.color.set({ living: '#ed9163', bedroom: '#ef91ac', study: '#6cc3af' }[zone])
  const parts = {
    rug: group(world),
    tea: group(world),
    shelf: group(world),
    sofa: group(world),
    left: group(world),
    right: group(world),
  }
  const night = light === 'night'
  const wall = goods[layout.wall][2]
  const plank = ['#dc995c', '#e8ab6c', '#f1be81', '#e3a664', '#e8af71']
  box(house, wood, 0, -0.226, 0, 6.52, 0.415, 6.52, 0.13)
  box(house, trim, 0, -0.108, 0, 6.56, 0.148, 6.56, 0.067)
  for (let i = 0; i < 16; i++) {
    const split = ((i * 1.39) % 3.6) - 1.8
    const z = -3.15 + (i + 0.5) * 0.394
    k.board(house, plank[i % 5], (split - 3.15) / 2, -0.043, z, split + 3.147, 0.09, 0.392, 0.014)
    k.board(house, plank[(i + 2) % 5], (3.15 + split) / 2, -0.043, z, 3.147 - split, 0.09, 0.392, 0.014)
  }
  const left = group(house, 0, 0, 0, Math.PI / 2)
  for (const side of [house, left]) {
    box(side, wall, 0, 1.86, -3.045, 6.38, 3.8, 0.205, 0.054)
    box(side, trim, 0, 3.763, -3.05, 6.55, 0.15, 0.348, 0.056)
    box(side, wood, 0, 0.52, -2.911, 6.24, 1.04, 0.095)
    for (let j = -8; j <= 8; j++) {
      box(side, j % 2 ? '#c8834e' : '#cb8853', j * 0.36, 0.54, -2.86, 0.35, 0.966, 0.06, 0.02)
      if (layout.wall === 'mint') box(side, '#8ebea5', j * 0.36, 2.39, -2.94, 0.083, 2.52, 0.008, 0)
      if (layout.wall === 'rose')
        for (let a = 0; a < 5; a++)
          ball(side, '#ffded2', j * 0.36, 1.39 + a * 0.5 + (j % 2) * 0.11, -2.934, 0.042, 0.06, 0.01)
    }
    for (const y of [0.1, 1.08]) box(side, trim, 0, y, -2.836, 6.35, 0.138, 0.16)
    for (const i of [-1, 1]) box(side, wood, i * 3.095, 1.87, -3, 0.192, 3.8, 0.304)
  }

  function foliage(g: T.Group, x: number, y: number, z: number, scale: number, flowers = false) {
    const pot = group(g, x, y, z)
    pot.scale.setScalar(scale)
    tube(pot, '#c36543', 0, 0.22, 0, 0.26, 0.44, 0.2)
    tube(pot, '#f79c69', 0, 0.421, 0, 0.29, 0.108)
    tube(pot, dark, 0, 0.48, 0, 0.241, 0.017)
    const plant = detail(pot, 'plant')
    for (let i = 0; !plant && i < 12; i++) {
      const stem = group(pot, 0, 0.43, 0, i * 2.4)
      const a = 0.22 + (i % 5) * 0.26
      const length = 0.42 + ((i * 13) % 7) * 0.053
      const b = ball(
        stem,
        [leaf, '#76a94d', '#367760', '#789f67'][i % 4],
        (Math.sin(a) * length) / 2,
        (Math.cos(a) * length) / 2,
        0,
        0.134,
        length / 2,
        0.06,
      )
      b.rotation.z = -a
    }
    if (flowers)
      for (const [a, b] of [
        [0, 1.48],
        [-0.306, 1.17],
        [0.32, 1.21],
      ]) {
        line(pot, leaf, 0.021, [
          [0, 0.43, 0],
          [a, 0.87, 0],
          [a, b, 0],
        ])
        for (let j = 0; j < 10; j++)
          ball(
            pot,
            gold,
            a + 0.155 * Math.sin(j * 0.628),
            b + 0.155 * Math.cos(j * 0.628),
            0.05,
            0.072,
            0.102,
            0.038,
          ).rotation.z = -j * 0.628
        ball(pot, dark, a, b, 0.07, 0.103, 0.103, 0.055)
      }
  }
  function books(g: T.Group, x: number, y: number, z: number, n: number) {
    for (let i = 0; i < n; i++) {
      const h = 0.26 + ((i * 17) % 5) * 0.039
      box(g, colors[(i + n) % 6], x + i * 0.106, y + h / 2, z, 0.101, h, 0.264, 0.017)
      box(g, cream, x + i * 0.106, y + h * 0.76, z + 0.13, 0.082, 0.023, 0.012)
    }
  }
  for (const [side, s] of [
    [house, 1],
    [left, -1],
  ] as const) {
    k.crease(side, [0, 0.012, -2.2], [-Math.PI / 2, 0, Math.PI], 6.1, 1.25, 0.5)
    k.crease(side, [0, 1.55, -2.79], [0, 0, 0], 6.1, 0.8, 0.16)
    k.crease(side, [-s * 2.35, 2.2, -2.86], [0, 0, (-s * Math.PI) / 2], 3.1, 1.3, 0.42)
    k.crease(side, [0, 3.32, -2.8], [0, 0, Math.PI], 6.1, 0.8, 0.3)
  }
  // Recessed forest window, gathered curtains and a little sill garden.
  const win = group(left, -0.03, 2.3, -2.82)
  box(win, wood, 0, 0, -0.044, 2.56, 2.06, 0.123)
  flat(win, landscape(light, weather), 0, 0, 0.029, 2.36, 1.86)
  for (const t of [-1, 0, 1]) {
    box(win, cream, t * 1.17, 0, 0.052, 0.064, 1.95, 0.06)
    box(win, cream, 0, t * 0.92, 0.054, 2.411, 0.063, 0.063)
  }
  box(win, trim, 0, -1.025, 0.104, 2.91, 0.122, 0.36)
  box(win, dark, 0, 1.105, 0.13, 3.152, 0.053, 0.065)
  for (const s of [-1, 1]) {
    ball(win, gold, s * 1.595, 1.105, 0.13, 0.08)
    if (curtains) continue
    for (let i = 0; i < 5; i++) {
      const col =
        zone === 'bedroom'
          ? i % 2
            ? '#c981aa'
            : '#ffadbd'
          : zone === 'study'
            ? i % 2
              ? '#60ad9e'
              : '#9adcc8'
            : i % 2
              ? '#e97f55'
              : '#f7a36c'
      const x = s * (0.85 + i * 0.127)
      line(win, col, 0.09, [
        [x, 1.06, 0.17],
        [x, 0.56, 0.19],
        [x * 0.6 + s * 0.595, -0.31, 0.17],
        [s * (1.09 + i * 0.08), -0.935, 0.22],
      ])
    }
    box(win, gold, s * 1.255, -0.32, 0.255, 0.399, 0.101, 0.108)
  }
  foliage(win, -0.74, -0.965, 0.18, 0.355)
  foliage(win, -0.39, -0.965, 0.14, 0.234)
  const drops = group(world, -2.732 * size, 2.3, -0.03 * size, Math.PI / 2)
  drops.scale.x = size
  if (weather !== 'clear')
    for (let i = 0; i < 42; i++) {
      const rain = weather === 'rain'
      const d = ball(
        drops,
        rain ? '#b9ecff' : '#ffffff',
        ((i * 1.41) % 1.96) - 0.98,
        0,
        0,
        rain ? 0.008 : 0.019,
        rain ? 0.082 : 0.022,
        0.008,
      )
      d.rotation.z = rain ? -0.18 : 0
      d.castShadow = false
    }
  // Suspended strand follows the two walls.
  for (const side of [left, house]) {
    const cord = (u: number) => 3.69 - 0.39 * Math.sin(Math.PI * u)
    const end = side === left ? 2.85 : 2.47
    line(
      side,
      dark,
      0.014,
      Array.from({ length: 11 }, (_, i) => [-end + 0.532 * i, cord(i / 10), -2.47]),
    )
    const bulbs = Array.from({ length: 13 }, (_, i): [number, number, number] => {
      const u = (i + 0.5) / 13
      return [-end + u * 5.32, cord(u), -2.47]
    })
    k.strand(side, bulbs)
    for (const [x, y] of bulbs) glow(side, x, y - 0.127, -2.42, night ? 0.64 : 0.31)
  }

  const shelf = parts.shelf
  shadow(shelf, 0, 0.05, 2.6, 1.4)
  box(shelf, dark, 0, 1.127, -0.172, 1.346, 2.177, 0.114)
  for (const a of [-1, 1]) k.board(shelf, wood, a * 0.686, 1.15, 0, 0.114, 2.257, 0.585)
  for (let i = 0; i < 5; i++) {
    const y = i * 0.533 + 0.116
    k.board(shelf, trim, 0, y, 0, 1.484, 0.094, 0.609)
    if (i % 2) books(shelf, -0.543, y + 0.05, 0.097, i === 1 ? 10 : 7)
    else
      for (let j = -1; j < 2; j++) {
        box(shelf, colors[(i + j + 4) % 6], j * 0.399, y + 0.21, 0.089, 0.37, 0.317, 0.39)
        box(shelf, cream, j * 0.399, y + 0.223, 0.287, 0.172, 0.062, 0.018)
      }
  }
  foliage(shelf, 0.335, 2.3, 0.01, 0.64)
  books(shelf, -0.567, 2.3, 0.011, 4)

  const fire = group(house, 0.54, 0, -2.383)
  const flames = group(world, 0.54 * size, 0.385, -1.888 * size)
  flames.scale.x = size
  if (zone === 'living') {
    shadow(fire, 0, 0.05, 2.9, 1.65)
    box(fire, '#9d5032', 0, 0.763, -0.057, 1.976, 1.46, 0.71)
    box(fire, cocoa, 0, 0.65, 0.319, 1.474, 1.09, 0.123)
    for (let i = 0; i < 5; i++)
      for (const s of [-1, 1])
        box(fire, i % 2 ? '#c06841' : '#dc7950', s * 0.835, 0.283 + i * 0.241, 0.323, 0.423, 0.229, 0.275)
    for (let i = 0; i < 6; i++)
      box(fire, i % 2 ? '#ad5637' : '#d47c54', (i - 2.5) * 0.346, 1.411, 0.337, 0.335, 0.221, 0.246)
    box(fire, dark, 0, 1.566, 0, 2.32, 0.137, 1.055)
    k.board(fire, trim, 0, 1.635, 0, 2.397, 0.104, 1.085)
    box(fire, '#a85839', 0, 0.105, 0.209, 2.18, 0.17, 1.044)
    for (const t of [-1, 1]) {
      const log = tube(fire, '#62301f', 0, 0.323, 0.599, 0.092, 1.14)
      log.rotation.z = t * 1.41
      log.rotation.y = t * 0.17
    }

    for (let i = 0; i < 7; i++) {
      const height = 0.336 + (1 - Math.abs(i - 3) / 4) * 0.309 + Math.cos(i * 3) * 0.079
      const f = tube(flames, '#ff9230', (i - 3) * 0.122, height / 2, 0, 0.009, height, 0.201)
      const ember = ball(flames, '#ff8129', (i - 3) * 0.128, 0.062, 0, 0.142, 0.179, 0.139)
      const heart = tube(flames, '#ffec73', (i - 3) * 0.113, height * 0.237, 0.112, 0.01, height * 0.56, 0.151)
      heart.rotation.z = Math.sin(i * 3) * 0.43
      f.rotation.z = (i - 3) * 0.12
      for (const [part, color] of [
        [f, '#ff9230'],
        [ember, '#ff8129'],
        [heart, '#ffec73'],
      ] as const) {
        part.material = k.bright(color)
        part.castShadow = part.receiveShadow = false
      }
    }
    glow(flames, 0, 0.22, 0.24, 1.93)
    stockings(k, fire)
    const picture = group(fire, 0, 2.454, -0.359)
    box(picture, dark, 0, 0, 0, 1.583, 1.31, 0.098)
    box(picture, cream, 0, 0, 0.053, 1.469, 1.192, 0.046)
    flat(picture, landscape('dusk', 'clear', place), 0, 0, 0.081, 1.31, 1.047)
    foliage(fire, 0.781, 1.69, 0.136, 0.532, true)
    for (let j = 0; j < 3; j++)
      box(fire, colors[j], -0.727, 1.738 + j * 0.093, 0.025, 0.467, 0.09, 0.337).rotation.y = 0.16 * j
  }
  // Round wall clock above the reading lamp.
  const clock = group(house, 2.239, 2.61, -2.79)
  tube(clock, wood, 0, 0, 0, 0.427, 0.147).rotation.x = Math.PI / 2
  tube(clock, cream, 0, 0, 0.082, 0.364, 0.034).rotation.x = Math.PI / 2
  for (let i = 0; i < 12; i++) ball(clock, dark, 0.3 * Math.sin(i * 0.524), 0.3 * Math.cos(i * 0.524), 0.103, 0.019)
  const hands = group(world, 2.239 * size, 2.61, -2.66 * size)
  for (const len of [0.16, 0.251]) box(group(hands), dark, 0, len / 2, 0, 0.029, len, 0.019)
  ball(clock, red, 0, 0, 0.151, 0.043)

  const sofa = parts.sofa
  const fabric = goods[layout.sofa][2]
  theme(k, zone, fire, sofa, fabric)
  if (zone === 'living') {
    shadow(sofa, 0, 0.02, 4.36, 2.15)
    for (const side of [-1, 1]) {
      for (const z of [-0.414, 0.414]) tube(sofa, dark, 1.179 * side, 0.154, z, 0.083, 0.295, 0.062)
      box(sofa, fabric, 1.323 * side, 0.631, 0, 0.308, 0.729, 1.324, 0.14)
    }
    box(sofa, fabric, 0, 0.351, 0, 2.733, 0.32, 1.262, 0.124)
    const panels = layout.sofa === 'peach' ? 5 : 3
    for (let i = 0; i < panels; i++) {
      const x = ((i + 0.5) / panels - 0.5) * 2.536
      box(sofa, fabric, x, 1.011, -0.436, 2.56 / panels, 0.888 - 0.053 * Math.abs(x), 0.399, 0.18).rotation.x = -0.109
      ball(sofa, cream, x, 1.07, -0.228, 0.034, 0.034, 0.018)
    }
    for (const s of [-1, 1]) {
      box(sofa, fabric, s * 0.581, 0.577, 0.153, 1.144, 0.292, 1.076, 0.106)
      const pillow = group(sofa, s * 0.855, 0.992, 0.101, -s * 0.21)
      pillow.rotation.z = -s * 0.25
      pillow.rotation.x = -0.21
      box(pillow, s < 0 ? cream : gold, 0, 0, 0, 0.548, 0.502, 0.25, 0.109)
      if (layout.sofa === 'blue')
        for (let j = -1; j <= 1; j++) box(pillow, teal, j * 0.127, 0, 0.126, 0.049, 0.435, 0.01)
      else {
        for (let j = 0; j < 6; j++)
          ball(
            pillow,
            s < 0 ? gold : cream,
            0.104 * Math.cos(j * 1.047),
            0.104 * Math.sin(j * 1.047),
            0.136,
            0.065,
            0.065,
            0.016,
          )
        ball(pillow, red, 0, 0, 0.146, 0.065, 0.065, 0.017)
      }
    }
  }
  const rugColor = goods[layout.rug][2]
  tube(parts.rug, rugColor, 0, 0.019, 0, 1, 0.03).scale.set(2.28, 0.03, 2.07)
  const rug = flat(parts.rug, carpet(rugColor, layout.rug), 0, 0.036, 0, 4.56, 4.14, true)
  rug.material.alphaTest = 0.5
  rug.rotation.x = -Math.PI / 2

  function decoration(which: Item, anchor: T.Group) {
    if (which === 'none') return
    if (which === 'books' || which === 'pine') detail(anchor, which)
    const a = group(anchor, 0, 0, 0, 0.68)
    shadow(a, 0, 0, 1.654, 1.22)
    if (which === 'lamp') {
      tube(a, dark, 0, 0.058, 0, 0.379, 0.113)
      tube(a, trim, 0, 0.932, 0, 0.044, 1.817)
      const shade = detail(anchor, 'lamp')
      if (shade) {
        // 灯罩透光，越晚越亮
        const cloth = k.own('lampshade', shade.material as T.MeshStandardMaterial)
        shade.material = cloth
        cloth.emissive.set('#ff9a3c')
        cloth.emissiveIntensity = night ? 0.8 : light === 'dusk' ? 0.55 : 0.25
      }
      if (!shade) tube(a, '#ffd181', 0, 1.793, 0, 0.296, 0.593, 0.529)
      tube(a, cream, 0, 1.51, 0, 0.535, 0.046)
      ball(a, gold, 0, 2.101, 0, 0.072)
      glow(a, 0, 1.6, 0.303, 1.88)
    } else if (which === 'pine') {
      tube(a, wood, 0, 0.324, 0, 0.143, 0.63)
      for (let i = 0; i < 3; i++) {
        const w = 0.653 - 0.104 * i
        tube(a, i === 1 ? '#458259' : '#256652', 0, 0.821 + 0.416 * i, 0, 0.044, 0.952, w)
        for (let j = 0; j < 10; j++) {
          const angle = j * 0.628 + i
          ball(a, j % 2 ? gold : red, Math.sin(angle) * w * 0.81, 0.505 + i * 0.416, Math.cos(angle) * w * 0.81, 0.068)
        }
      }
      for (let j = 0; j < 5; j++)
        ball(
          a,
          gold,
          0.092 * Math.sin(1.257 * j),
          2.135 + 0.092 * Math.cos(1.257 * j),
          0,
          0.067,
          0.129,
          0.055,
        ).rotation.z = -1.257 * j
      glow(a, 0, 2.133, 0.14, 0.843)
    } else if (which === 'books') {
      box(a, wood, 0, 0.376, 0, 0.939, 0.73, 0.657)
      box(a, trim, 0, 0.757, 0, 1.033, 0.102, 0.771)
      box(a, dark, 0, 0.422, 0.339, 0.761, 0.469, 0.026)
      books(a, -0.295, 0.21, 0.335, 6)
      foliage(a, 0.094, 0.811, 0, 0.484)
    } else foliage(a, 0, 0, 0, which === 'fern' ? 1.411 : 1.048, which === 'flowers')
  }
  decoration(layout.left, parts.left)
  decoration(layout.right, parts.right)
  detail(parts.shelf, 'shelf')
  detail(parts.rug, 'rug')
  detail(parts.sofa, { living: 'sofa', bedroom: 'bed', study: 'desk' }[zone])
  detail(parts.tea, layout.tea)
  if (!drinking) detail(parts.tea, 'cups')

  const table = group(parts.tea, 0, 0, 0, 0.716)
  const steam = group(parts.tea, 0, 0, 0, 0.716)
  for (const side of [-1, 1]) {
    const plume = group(steam, 0.391 * side, 0.776, -0.067)
    line(
      plume,
      '#fffaf0',
      0.009,
      [
        [0, 0, 0],
        [-0.018, 0.057, 0],
        [0.019, 0.123, 0],
        [0, 0.195, 0],
      ],
      0.34,
    )
  }
  shadow(table, 0, 0, 1.939, 1.466)
  for (const x of [-0.399, 0.399]) for (const z of [-0.235, 0.235]) tube(table, dark, x, 0.193, z, 0.06, 0.382, 0.046)
  tube(table, layout.tea === 'radio' ? dark : wood, 0, 0.403, 0, 0.755, 0.112).scale.z = 0.721
  k.tabletop(table, layout.tea === 'radio' ? wood : trim)
  for (const s of [-1, 1]) {
    const cup = group(table, s * 0.391, 0.498, -0.067)
    tube(cup, cream, 0, 0.02, 0, 0.17, 0.038)
    if (drinking) continue
    tube(cup, s === 1 ? red : teal, 0, 0.14, 0, 0.115, 0.198, 0.088)
    tube(cup, cocoa, 0, 0.241, 0, 0.094, 0.01)
    line(cup, s === 1 ? red : teal, 0.019, [
      [s * 0.086, 0.079, 0],
      [s * 0.18, 0.129, 0],
      [s * 0.161, 0.19, 0],
      [s * 0.09, 0.19, 0],
    ])
  }
  if (layout.tea === 'radio') {
    box(table, '#ef9957', 0, 0.671, -0.118, 0.453, 0.361, 0.199, 0.054)
    tube(table, cocoa, -0.075, 0.69, 0, 0.092, 0.022).rotation.x = Math.PI / 2
    for (const y of [0.631, 0.764]) ball(table, cream, 0.107, y, 0.005, 0.036)
    box(table, dark, 0, 0.848, -0.118, 0.257, 0.083, 0.05)
  } else {
    tube(table, cream, 0, 0.516, 0.129, 0.191, 0.032)
    if (layout.tea === 'cake') {
      tube(table, '#ffadd1', 0, 0.61, 0.129, 0.158, 0.168)
      tube(table, cream, 0, 0.697, 0.129, 0.16, 0.04)
      ball(table, red, 0, 0.766, 0.129, 0.066)
    } else
      for (let i = 0; i < 3; i++)
        ball(table, '#db8243', -0.073 + i * 0.065, 0.552 + i * 0.019, 0.129, 0.09, 0.034, 0.094)
  }
  steam.visible = !drinking
  garden(k, house, weather)
  bunting(k, house)
  const nook = group(world, 0, 0, 0, Math.PI / 2)
  nook.scale.set(size, 1, size)
  corner(k, nook, night)
  k.batch(house)
  k.batch(nook)
  for (const p of Object.values(parts)) k.batch(p)
  for (const [parent, mesh] of additions) parent.add(mesh)
  return { house, nook, parts, drops, flames, hands, steam }
}
