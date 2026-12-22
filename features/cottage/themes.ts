import type { Group } from 'three'
import { cream, trim, dark, cocoa, gold, type Kit } from './toys'
import type { Zone } from './placement'

export function theme(k: Kit, zone: Zone, wall: Group, main: Group, fabric: string) {
  const { box, ball, tube, group, glow, line, shadow } = k
  const pink = '#ff96a7'
  function star(parent: Group, x: number, y: number, z: number, r: number) {
    for (let j = 0; j < 5; j++) {
      const a = j * Math.PI * 0.4
      ball(
        parent,
        gold,
        x + Math.sin(a) * r * 0.38,
        y + Math.cos(a) * r * 0.38,
        z,
        r * 0.34,
        r * 0.59,
        r * 0.24,
      ).rotation.z = -a
    }
    for (const side of [-1, 1])
      ball(parent, cocoa, x + side * r * 0.19, y, z + r * 0.25, r * 0.054, r * 0.086, r * 0.045)
  }
  // Share the same miniature portraits on the easel, sofa, dresser and headboard.
  function plush(p: Group, x: number, y: number, z: number, r: number, yier = false) {
    const face = group(p, x, y, z)
    face.name = yier ? 'Yier portrait' : 'Bubu portrait'
    face.scale.setScalar(r)
    const color = yier ? '#fffaf5' : '#c98d64'
    ball(face, color, 0, 0, 0, 1, 0.81, 0.56)
    for (const s of [-1, 1]) {
      ball(face, yier ? cocoa : color, s * 0.69, 0.564, 0.038, 0.225, 0.225, 0.184)
      if (!yier) ball(face, dark, s * 0.69, 0.594, 0.149, 0.132, 0.132, 0.089)
      ball(face, cocoa, s * 0.36, -0.092, 0.525, 0.087, 0.089, 0.036)
      ball(face, yier ? '#eea697' : '#f6ca86', s * 0.608, -0.268, 0.408, 0.202, 0.163, 0.058).rotation.y = s * 0.46
      line(face, cocoa, 0.022, [
        [0, -0.105, 0.566],
        [s * 0.065, -0.151, 0.564],
        [s * 0.128, -0.099, 0.56],
      ])
    }
    if (yier) {
      ball(face, cocoa, 0, -0.208, 0.543, 0.1, 0.107, 0.033)
      ball(face, '#ef8885', 0, -0.216, 0.57, 0.068, 0.073, 0.019)
    }
  }
  if (zone === 'living') {
    plush(main, -0.34, 0.93, 0.12, 0.246, true)
    return
  }
  if (zone === 'bedroom') {
    shadow(main, 0, 0, 3.68, 3.16)
    k.board(main, trim, 0, 0.34, 0, 2.64, 0.53, 2.217, 0.14)
    box(main, cream, 0, 0.682, 0, 2.58, 0.389, 2.163, 0.16)
    box(main, fabric, 0, 1, -0.992, 2.65, 1.31, 0.226, 0.112)
    for (const s of [-1, 1]) {
      box(main, cream, s * 0.62, 0.959, -0.592, 1.113, 0.322, 0.632, 0.155)
      ball(main, fabric, s * 1.024, 1.58, -0.992, 0.252, 0.263, 0.113)
      ball(main, pink, s * 1.024, 1.64, -0.925, 0.149, 0.147, 0.072)
    }
    plush(main, 0, 1.503, -0.79, 0.378)
    box(main, fabric, 0, 0.755, 0.412, 2.62, 0.426, 1.46, 0.2)
    box(main, '#ffe0e9', 0, 0.952, -0.156, 2.602, 0.197, 0.32, 0.098)
    for (let i = -2; i <= 2; i++)
      for (let j = 0; j < 2; j++) {
        const x = i * 0.457 + j * 0.095,
          z = 0.25 + j * 0.44
        for (let a = 0; a < 5; a++)
          ball(main, cream, x + 0.074 * Math.cos(a * 1.257), 0.97, z + 0.074 * Math.sin(a * 1.257), 0.055, 0.014, 0.055)
        ball(main, gold, x, 0.977, z, 0.046, 0.018, 0.046)
      }
    // Scalloped dresser with a moon lamp and suspended star mobile.
    box(wall, '#e59391', 0, 0.713, 0, 2.11, 1.29, 0.727, 0.096)
    for (let j = 0; j < 3; j++) {
      box(wall, '#ffcfbb', 0, 0.354 + j * 0.386, 0.368, 1.938, 0.344, 0.087, 0.043)
      for (const s of [-1, 1]) ball(wall, trim, s * 0.443, 0.354 + j * 0.386, 0.424, 0.059)
    }
    box(wall, cream, 0, 1.392, 0, 2.26, 0.147, 0.88)
    for (let i = -5; i <= 5; i++) ball(wall, cream, i * 0.191, 1.342, 0.391, 0.109, 0.102, 0.045)
    plush(wall, 0.564, 1.748, 0.091, 0.339, true)
    for (let i = 0; i < 23; i++) {
      const a = i * 0.19 - 2.08
      ball(
        wall,
        '#ffcf68',
        -0.446 - 0.393 * Math.cos(a),
        2.014 + 0.448 * Math.sin(a),
        0.062,
        0.143 * Math.sin(i * 0.142) + 0.017,
      )
    }
    glow(wall, -0.78, 2.006, 0.248, 1.76)
    for (let j = -2; j <= 2; j++) {
      const y = 2.855 + 0.223 * Math.cos(j * 2.7)
      tube(wall, trim, j * 0.47, (y + 3.63) / 2, -0.212, 0.01, 3.63 - y)
      star(wall, j * 0.47, y, -0.212, j === 0 ? 0.286 : 0.178)
    }
  } else {
    shadow(main, 0, 0, 3.78, 2.69)
    for (const x of [-1.242, 1.242]) for (const z of [-0.669, 0.056]) tube(main, trim, x, 0.548, z, 0.086, 1.056, 0.059)
    k.board(main, fabric, 0, 1.118, -0.331, 2.91, 0.161, 1.154, 0.072)
    box(main, cream, 0, 1.215, -0.305, 1.041, 0.024, 0.808)
    for (let i = 0; i < 5; i++)
      ball(
        main,
        [pink, gold, '#97ceb1', '#73c7ef', '#ac86e6'][i],
        0.34 * Math.sin(i * 1.257),
        1.243,
        -0.302 + 0.241 * Math.cos(i * 1.257),
        0.103,
        0.017,
        0.075,
      )
    for (let j = 0; j < 3; j++)
      box(main, [pink, cream, '#4ea380'][j], -0.97, 1.247 + j * 0.083, -0.427, 0.53, 0.08, 0.657).rotation.y = j * 0.11
    tube(main, '#f09276', 1.033, 1.394, -0.431, 0.17, 0.391)
    for (let i = -2; i <= 2; i++) {
      const pen = group(main, 1.033 + i * 0.04, 1.434, -0.431)
      pen.rotation.z = -i * 0.19
      tube(pen, [pink, gold, '#64b497', '#56b1ce', '#9b69dd'][i + 2], 0, 0.229, 0, 0.032, 0.595)
      tube(pen, trim, 0, 0.571, 0, 0.002, 0.089, 0.034)
    }
    tube(main, trim, 0, 0.331, 0.555, 0.233, 0.588, 0.317)
    tube(main, '#ed8f72', 0, 0.644, 0.555, 0.385, 0.142)
    // Easel with a portrait painted by Yier.
    for (const s of [-1, 1]) box(wall, trim, s * 0.548, 1.214, 0, 0.128, 2.673, 0.161).rotation.z = s * 0.25
    box(wall, dark, 0, 1.954, 0, 0.126, 2.189, 0.121)
    box(wall, trim, 0, 0.864, 0.147, 2.016, 0.144, 0.336)
    box(wall, cream, 0, 1.798, 0.162, 1.913, 1.763, 0.133)
    box(wall, '#98d9ce', 0, 1.798, 0.238, 1.699, 1.549, 0.023)
    plush(wall, -0.338, 1.789, 0.267, 0.428)
    plush(wall, 0.385, 1.664, 0.32, 0.399, true)
    star(wall, 0.056, 2.347, 0.31, 0.15)
    for (let j = 0; j < 5; j++)
      ball(wall, [pink, gold, cream, '#58c7c5', '#bf8ddd'][j], -0.673 + j * 0.305, 0.977, 0.322, 0.099, 0.052, 0.078)
  }
}
