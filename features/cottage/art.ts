// Tiny illustrated textures, generated once per scene without network requests.
import { CanvasTexture, SRGBColorSpace } from 'three'

export function paint(draw: (c: CanvasRenderingContext2D) => void, size = 512) {
  const image = document.createElement('canvas')
  image.width = image.height = size
  const c = image.getContext('2d')!
  c.scale(size / 512, size / 512)
  draw(c)
  const map = new CanvasTexture(image)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}

export type Light = 'day' | 'dusk' | 'night'

// 从墙根往外淡掉的影子
export function fade() {
  return paint((c) => {
    const g = c.createLinearGradient(0, 512, 0, 0)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.35, '#ffffff66')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 512, 512)
  }, 128)
}

// A lightly figured maple pattern tinted by the furniture's existing finish.
export function maple() {
  return paint((c) => {
    c.fillStyle = '#fffdf9'
    c.fillRect(0, 0, 512, 512)
    for (let i = -3; i < 79; i++) {
      const y = i * 7 + 3 * Math.sin(9 * i)
      c.beginPath()
      for (let x = 0; x <= 512; x += 4) {
        const knot = Math.exp(-(((x - 162) / 93) ** 2 + ((y - 276) / 58) ** 2))
        c.lineTo(x, y + (y - 276) * knot * 1.3 + 5 * Math.sin(x / 74 + y / 36) + 2 * Math.sin(x / 28 + i))
      }
      c.strokeStyle = i % 3 ? '#9953251a' : '#aa65252e'
      c.lineWidth = 1.7 + Math.sin(i * 5.4)
      c.stroke()
    }
    for (const r of [8, 19, 30]) {
      c.beginPath()
      c.ellipse(162, 275, r, r * 0.29, -0.045, 0, 2 * Math.PI)
      c.stroke()
    }
  })
}
export type Weather = 'clear' | 'rain' | 'snow'

export function landscape(time: Light, weather: Weather, place = '') {
  return paint((c) => {
    const variant = Array.from(place).reduce((sum, c) => sum + c.codePointAt(0)!, 0) % 4
    const night = time === 'night' || variant === 3
    const sky = c.createLinearGradient(0, 0, 0, 450)
    const tones = night
      ? ['#202451', '#8788c8']
      : weather === 'rain'
        ? ['#7192ae', '#cbdfdb']
        : time === 'dusk'
          ? ['#ff978e', '#ffe9ae']
          : ['#75c8ed', '#fffada']
    if (variant === 1) tones.splice(0, 2, '#F19AAA', '#FFDFDC')
    if (variant === 2) tones.splice(0, 2, '#44C4DB', '#FFEC9F')
    sky.addColorStop(0, tones[0])
    sky.addColorStop(1, tones[1])
    c.fillStyle = sky
    c.fillRect(0, 0, 512, 512)
    const dot = (x: number, y: number, w: number, h: number, color: string) => {
      c.fillStyle = color
      c.beginPath()
      c.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
      c.fill()
    }
    c.shadowBlur = 30
    c.shadowColor = '#ffe299'
    dot(variant % 2 ? 146 : 360, 111, 49, 57, '#fff4c6')
    c.shadowBlur = 0
    if (night) for (let i = 0; i < 50; i++) dot((i * 137) % 512, (i * i * 17) % 260, 2, 2, '#ffebc7')
    else
      for (const [x, y] of [
        [112, 90],
        [304, 204],
        [12, 230],
      ]) {
        for (let j = -1; j <= 1; j++) dot(x + j * 40, y, 44, j ? 18 : 32, '#fff9eb')
      }
    for (let i = 0; i < 3; i++) {
      c.fillStyle = (night ? ['#656596', '#464d7b', '#243b5a'] : ['#adc8b4', '#68a597', '#338079'])[i]
      c.beginPath()
      c.moveTo(0, 512)
      for (let x = 0; x <= 515; x += 5) c.lineTo(x, 267 + 65 * i + 49 * Math.sin(x * 0.015 + i * 4 + variant * 1.6))
      c.lineTo(512, 512)
      c.fill()
    }
    for (let i = 0; i < 17; i++) {
      const x = i * 34,
        y = 315 + ((i * 71) % 117)
      for (let j = 0; j < 4; j++) {
        c.fillStyle = night ? '#1f2c4a' : i % 2 ? '#216467' : '#357577'
        c.beginPath()
        c.moveTo(x, y + j * 38)
        c.lineTo(x - 39, y + 96 + j * 38)
        c.lineTo(x + 39, y + 96 + j * 38)
        c.fill()
        if (weather === 'snow' || variant === 3) dot(x, y + j * 38 + 28, 14, 13, '#eef8ff')
      }
    }
    if (variant === 2) {
      c.fillStyle = '#3198b2'
      c.fillRect(0, 289, 512, 97)
      for (let i = 0; i < 16; i++) dot((i * 117) % 512, 303 + ((i * 11) % 72), 24, 3, '#afffff')
      c.fillStyle = '#fff8e7'
      c.beginPath()
      c.moveTo(184, 307)
      c.lineTo(314, 307)
      c.lineTo(270, 151)
      c.fill()
      dot(249, 325, 94, 13, '#ae4637')
    }
    if (place) {
      c.fillStyle = '#fff6dc'
      c.fillRect(0, 380, 512, 132)
      c.fillStyle = '#70432e'
      c.font = 'bold 69px sans-serif'
      c.textAlign = 'center'
      c.fillText(place, 256, 469, 475)
    }
  })
}

export const shade = () =>
  paint((c) => {
    const g = c.createRadialGradient(256, 256, 0, 256, 256, 256)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.45, '#ffffff99')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 512, 512)
  }, 128)

export function carpet(color: string, style: string) {
  return paint((c) => {
    const oval = (x: number, y: number, w: number, h: number, a: number, fill: string) => {
      c.fillStyle = fill
      c.beginPath()
      c.ellipse(x, y, w, h, a, 0, Math.PI * 2)
      c.fill()
    }
    const cream = '#fff2d0'
    oval(256, 256, 256, 256, 0, color)
    for (const r of [246, 226, 164]) {
      c.lineWidth = r === 246 ? 7 : 3
      c.strokeStyle = cream
      c.beginPath()
      c.arc(256, 256, r, 0, Math.PI * 2)
      c.stroke()
    }
    for (let i = 0; i < 24; i++) {
      const angle = (i * Math.PI) / 12
      const x = 256 + 195 * Math.cos(angle),
        y = 256 + 195 * Math.sin(angle)
      if (style === 'wave' || i % 2)
        oval(x, y, style === 'wave' ? 9 : 5, style === 'wave' ? 24 : 5, angle + 0.48, cream)
      else if (style === 'berry') {
        c.save()
        c.translate(x, y)
        c.rotate(angle + 0.785)
        c.fillStyle = cream
        c.fillRect(-12, -12, 24, 24)
        c.restore()
      } else {
        for (let j = 0; j < 6; j++) {
          const a = (j * Math.PI) / 3
          oval(x + 12 * Math.cos(a), y + 12 * Math.sin(a), 9, 5.8, a, cream)
        }
        oval(x, y, 6, 6, 0, '#bb6428')
      }
    }
    for (let i = 0; i < 5000; i++) oval((i * 73.73) % 512, (i * i * 7.19) % 512, 1, 1, 0, '#fff7da30')
  })
}
