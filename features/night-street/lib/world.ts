import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { buildTrain, Cat } from './cat'
import { bake, lightAt, seeded, type Ambient, type Lamp } from './kit'
import { Street } from './street'

const c = (v: string) => new THREE.Color(v)

// 雨夜的底光、雾和天空
const AMBIENT: Ambient = {
  sky: c('#2b4463').multiplyScalar(0.55),
  ground: c('#1c2436').multiplyScalar(0.5),
  inside: c('#a08060').multiplyScalar(0.35),
}
const FOG_COLOR = c('#15253a')
const SKY_TOP = '#070d1a'
const SKY_LOW = '#2a3f5e'

// 从清楚到省电。跑不动时自动往下走一档，记在这台设备上。
export interface Quality {
  pixels: number // 主画面最多画多少像素
  samples: number // 抗锯齿
  mirror: number // 倒影图的边长
  every: number // 隔几帧画一次倒影
  bloom: boolean
  rain: number
}
export const QUALITY: Quality[] = [
  { pixels: 2.4e6, samples: 4, mirror: 1024, every: 1, bloom: true, rain: 2600 },
  { pixels: 1.7e6, samples: 4, mirror: 768, every: 1, bloom: true, rain: 2000 },
  { pixels: 1.15e6, samples: 2, mirror: 512, every: 2, bloom: true, rain: 1400 },
  { pixels: 0.75e6, samples: 0, mirror: 384, every: 2, bloom: false, rain: 900 },
]

const NOISE = /* glsl */ `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<4;i++){ s += a*noise(p); p = p*2.03+17.1; a *= 0.5; } return s; }
`
const FOG = /* glsl */ `
uniform vec3 uFog;
vec3 fogged(vec3 col, vec3 wp){ float d = max(0.0, distance(wp, cameraPosition) - 6.0); return mix(col, uFog, 1.0 - exp(-d * 0.026)); }
`

const SOLID_FRAGMENT = /* glsl */ `
        varying vec3 vC; varying vec3 vW; varying vec3 vN; varying float vM; uniform vec3 uTint;
        ${NOISE}${FOG}
        float line(float x, float w){ float f = abs(fract(x) - 0.5); return smoothstep(0.5 - w, 0.5, f); }
        void main(){
          vec3 col = vM > -0.5 ? vC * uTint : vC; vec3 n = normalize(vN); vec3 an = abs(n);
          vec2 uv = an.y > 0.7 ? vW.xz : (an.x > an.z ? vW.zy : vW.xy);
          if (vM > -0.5) {
            float k = 1.0; float grain = fbm(uv * 7.0);
            int m = int(vM + 0.5);
            if (m == 1) { float id = floor(uv.x / 0.15); k = 0.82 + 0.3 * hash(vec2(id, 3.0)); k *= 1.0 - 0.55 * line(uv.x / 0.15, 0.07); k *= 0.86 + 0.28 * noise(vec2(uv.x * 46.0, uv.y * 2.2)); }
            else if (m == 2) { vec2 q = uv / vec2(0.3, 0.15); q.x += 0.5 * mod(floor(q.y), 2.0); k = (0.92 + 0.14 * hash(floor(q))) * (1.0 - 0.28 * max(line(q.x, 0.05), line(q.y, 0.09))); }
            else if (m == 3) { k = 0.82 + 0.34 * grain; k *= 1.0 - 0.3 * smoothstep(0.45, 0.8, noise(vec2(uv.x * 5.0, uv.y * 0.5))) ; }
            else if (m == 4) { k = 0.8 + 0.3 * abs(sin(uv.x * 22.0)); }
            else if (m == 5) { vec2 q = vec2(an.x > 0.45 && an.y < 0.95 ? vW.z : (an.z > 0.25 ? vW.x : vW.z), 0.0); float s = an.z > an.x ? vW.z : vW.x; float a = fract(q.x / 0.24); k = 0.62 + 0.62 * sin(a * 3.14159); k *= 0.82 + 0.3 * fract(s / 0.28); }
            else if (m == 6) { vec2 q = uv / vec2(0.23, 0.075); q.x += 0.5 * mod(floor(q.y), 2.0); k = (0.74 + 0.5 * hash(floor(q))) * (1.0 - 0.42 * max(line(q.x, 0.05), line(q.y, 0.14))); }
            else if (m == 7) { vec2 q = uv / vec2(0.9, 0.45); q.x += 0.5 * mod(floor(q.y), 2.0); k = (0.8 + 0.25 * hash(floor(q))) * (1.0 - 0.3 * max(line(q.x, 0.02), line(q.y, 0.04))) * (0.8 + 0.4 * grain); }
            else if (m == 8) { k = 0.55 + 0.95 * noise(vW.xy * 11.0 + vW.z * 9.0); }
            else k = 0.92 + 0.16 * grain;
            col *= k;
            // 迎着视线的边缘有一点湿亮
            vec3 v = normalize(cameraPosition - vW); float f = pow(1.0 - max(0.0, dot(n, v)), 4.0);
            col += (col * 1.6 + uFog * 0.5) * f * 0.5 * (0.4 + 0.6 * an.y);
          }
          gl_FragColor = vec4(fogged(col, vW), 1.0);
        }`

export class World {
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(62, 1, 0.1, 260)
  street = new Street()
  lamps: Lamp[] = this.street.kit.lamps
  cat!: Cat
  solid!: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  // 1 在下雨，0 停了，天上有星星和月亮
  rain = { value: 1 }
  private time = { value: 0 }
  private composer: EffectComposer | null = null
  private mirror = new THREE.WebGLRenderTarget(4, 4)
  private mirrorCam = new THREE.PerspectiveCamera()
  private ground!: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private drops!: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private train!: THREE.Mesh
  private dots!: THREE.InstancedBufferAttribute
  private noMirror: THREE.Object3D[] = []
  private frame = 0
  private size = { w: 1, h: 1 }
  private trash: { dispose(): void }[] = []
  quality = QUALITY[1]

  constructor(public renderer: THREE.WebGLRenderer) {}

  private solidMaterial() {
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uFog: { value: FOG_COLOR }, uTint: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: /* glsl */ `
        attribute vec3 color; attribute float mat; varying vec3 vC; varying vec3 vW; varying vec3 vN; varying float vM;
        void main(){ vC = color; vN = mat3(modelMatrix) * normal; vM = mat; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: SOLID_FRAGMENT,
    })
    this.trash.push(m)
    return m
  }

  async init() {
    const fog = { uFog: { value: FOG_COLOR } }
    const kit = this.street.kit
    this.solid = new THREE.Mesh(bake(kit.parts, this.lamps, AMBIENT), this.solidMaterial())
    this.scene.add(this.solid)
    kit.parts.length = 0

    this.cat = new Cat(() => this.solidMaterial(), this.lamps, AMBIENT)
    this.scene.add(this.cat.group)
    this.train = buildTrain(this.solidMaterial())
    this.train.visible = false
    this.scene.add(this.train)

    const signs = await this.street.signs.build(this.lamps, AMBIENT)
    const sign = new THREE.Mesh(
      signs.geo,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { ...fog, map: { value: signs.map }, uTime: this.time },
        vertexShader: /* glsl */ `
          attribute vec3 color; attribute float sway; uniform float uTime; varying vec2 vUv; varying vec3 vC; varying vec3 vW;
          void main(){ vUv = uv; vC = color; vec4 w = modelMatrix * vec4(position,1.0);
            float a = sin(uTime * 1.3 + w.x * 1.7 + w.z * 2.1) + 0.5 * sin(uTime * 2.7 + w.z * 5.0);
            w.xz += normal.xz * a * sway * 0.045; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D map; varying vec2 vUv; varying vec3 vC; varying vec3 vW; ${FOG}
          void main(){ vec4 t = texture2D(map, vUv); gl_FragColor = vec4(fogged(t.rgb * vC, vW), 1.0); }`,
      }),
    )
    this.scene.add(sign)

    this.makeSky()
    this.makeGround(fog)
    this.makeHalos()
    this.makeSteam()
    this.makeRain()
    this.makeDots()
    this.trash.push(signs.map, this.mirror)
  }

  // 画面大小或画质变了，重新搭一遍后期
  resize(w: number, h: number, quality = this.quality) {
    this.quality = quality
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(quality.pixels / Math.max(1, w * h)))
    const pw = Math.max(2, Math.round(w * ratio))
    const ph = Math.max(2, Math.round(h * ratio))
    this.size = { w: pw, h: ph }
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(pw, ph, false)
    this.camera.aspect = w / h
    // 竖着拿的时候把视角放大一点，两边的店还看得到
    const wide = THREE.MathUtils.degToRad(66)
    this.camera.fov = Math.min(80, Math.max(60, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(wide / 2) / this.camera.aspect))))
    this.camera.updateProjectionMatrix()
    this.mirror.dispose()
    this.mirror.setSize(quality.mirror, quality.mirror)
    this.drops.geometry.instanceCount = quality.rain

    this.dropComposer()
    const target = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, samples: quality.samples })
    const composer = new EffectComposer(this.renderer, target)
    // 场景只画在第二张上，第一张不用抗锯齿，省一半显存
    composer.renderTarget1.samples = 0
    composer.renderTarget1.depthBuffer = false
    composer.addPass(new RenderPass(this.scene, this.camera))
    if (quality.bloom) {
      const bloom = new UnrealBloomPass(new THREE.Vector2(pw / 2, ph / 2), 0.3, 0.7, 1)
      bloom.setSize(pw / 2, ph / 2)
      composer.addPass(bloom)
    }
    const finish = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uPx: { value: new THREE.Vector2(1 / pw, 1 / ph) }, uTime: this.time },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform vec2 uPx; uniform float uTime; varying vec2 vUv; ${NOISE}
        vec3 tone(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
        void main(){
          vec3 col = pow(tone(texture2D(tDiffuse, vUv).rgb * 1.1), vec3(1.0 / 2.2));
          float l = dot(col, vec3(0.299, 0.587, 0.114)); col = mix(vec3(l), col, 1.08);
          vec2 q = vUv - 0.5; col *= 1.0 - dot(q, q) * 0.55;
          col += (hash(vUv / uPx + fract(uTime) * 61.0) - 0.5) * 0.022;
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
    // 最后一步直接画到屏幕，两张图不互换：不然下一帧场景会画进没有深度的那张
    finish.needsSwap = false
    composer.addPass(finish)
    this.composer = composer
    this.frame = 0
  }

  private dropComposer() {
    if (!this.composer) return
    for (const p of this.composer.passes) p.dispose()
    this.composer.renderTarget1.dispose()
    this.composer.renderTarget2.dispose()
    this.composer.dispose()
    this.composer = null
  }

  private makeSky() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(200, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
uniforms: { top: { value: c(SKY_TOP) }, low: { value: c(SKY_LOW) }, uTime: this.time, uRain: this.rain },
        vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec3 top; uniform vec3 low; uniform float uTime; uniform float uRain; varying vec3 vD; ${NOISE}
          void main(){ vec3 d = normalize(vD); float h = clamp(d.y, 0.0, 1.0); float dry = 1.0 - uRain;
            vec3 col = mix(low, top, pow(h, 0.55)) * (1.0 + dry * vec3(0.1, 0.25, 0.75));
            vec2 p = d.xz / (0.25 + h) * 1.6; float cl = smoothstep(0.42 + dry * 0.14, 0.85, fbm(p * 1.3 + uTime * 0.006)) * smoothstep(0.0, 0.25, h);
            col += low * cl * 0.4;
            // 雨停以后才有的星星和月亮
            vec2 g = vec2(atan(d.x, d.z) * 46.0, d.y * 70.0); vec2 id = floor(g); float r = hash(id); vec2 o = fract(g) - 0.5 - (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.6;
            col += vec3(1.0, 0.95, 0.85) * smoothstep(0.16, 0.0, length(o)) * step(0.8, r) * (1.0 - cl) * (0.75 + 0.5 * sin(uTime * 2.0 + r * 80.0)) * dry * smoothstep(0.05, 0.2, h);
            vec3 m = normalize(vec3(0.07, 0.4, -1.0)); float a = distance(d, m);
            col += vec3(1.0, 0.9, 0.66) * (smoothstep(0.056, 0.052, a) * (1.3 - 0.4 * fbm(d.xy * 26.0)) + 0.32 * exp(-a * 7.0)) * dry;
            gl_FragColor = vec4(col, 1.0); }`,
      }),
    )
    this.scene.add(sky)
    // 远处的楼
    {
      const rnd = seeded(7)
      const pos: number[] = []
      const col: number[] = []
      const idx: number[] = []
      const quad = (x: number, y: number, z: number, w: number, h: number, k: THREE.Color) => {
        const o = pos.length / 3
        pos.push(x, y, z, x + w, y, z, x + w, y + h, z, x, y + h, z)
        for (let i = 0; i < 4; i++) col.push(k.r, k.g, k.b)
        idx.push(o, o + 1, o + 2, o, o + 2, o + 3)
      }
      for (let layer = 0; layer < 3; layer++) {
        const z = -110 + layer * 14
        const base = c(SKY_LOW).lerp(c(SKY_TOP), 0.35 + layer * 0.22)
        for (let x = -90; x < 90; ) {
          const w = 5 + rnd() * 9
          const h = 9 + rnd() * (26 - layer * 6)
          quad(x, 0, z, w, h, base)
          for (let a = 0.8; a < w - 1; a += 1.5) for (let b = 2; b < h - 1; b += 1.9) if (rnd() > 0.72) quad(x + a, b, z + 0.1, 0.6, 0.8, c(rnd() > 0.5 ? '#ffcf8a' : '#bcd8ff').multiplyScalar(0.25 + rnd() * 0.4))
          x += w + rnd() * 2
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
      g.setIndex(idx)
      this.scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false })))
    }
  }

  private makeGround(fog: Record<string, THREE.IUniform>) {
    const wide = 30
    const len = 66
    const geo = new THREE.PlaneGeometry(wide, len, wide * 3, len * 3)
    geo.rotateX(-Math.PI / 2)
    geo.translate(0, 0, -26)
    const p = geo.attributes.position
    const col = new Float32Array(p.count * 3)
    const v = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const e = new THREE.Color()
    const near = this.lamps.filter((l) => l.zone === 0)
    for (let i = 0; i < p.count; i++) lightAt(v.fromBufferAttribute(p, i), up, 0, near, AMBIENT, e).toArray(col, i * 3)
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    this.mirror = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...fog, uTime: this.time, tMirror: { value: this.mirror.texture }, uMat: { value: new THREE.Matrix4() }, uRain: this.rain },
      vertexShader: /* glsl */ `
        attribute vec3 color; uniform mat4 uMat; varying vec3 vC; varying vec3 vW; varying vec4 vR;
        void main(){ vC = color; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vR = uMat * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tMirror; uniform float uTime; uniform float uRain; varying vec3 vC; varying vec3 vW; varying vec4 vR; ${NOISE}${FOG}
        vec2 rings(vec2 p){ vec2 n = vec2(0.0);
          for (int k = 0; k < 2; k++) { vec2 q = p * (k == 0 ? 2.6 : 3.7) + float(k) * 9.3; vec2 id = floor(q); float r = hash(id + 1.7); float t = fract(uTime * (0.75 + r * 0.5) + r * 7.0);
            vec2 d = fract(q) - 0.5 - (vec2(hash(id + 5.2), hash(id + 9.1)) - 0.5) * 0.5; float l = length(d); n += d / (l + 0.001) * sin((l - t * 0.42) * 52.0) * smoothstep(0.06, 0.0, abs(l - t * 0.42)) * (1.0 - t); }
          return n; }
        void main(){
          vec2 uv = vW.xz; float n1 = fbm(uv * 0.55), n2 = noise(uv * 42.0), n3 = fbm(uv * 3.1);
          vec3 alb = vec3(0.135, 0.14, 0.155) * (0.74 + 0.36 * n3 + 0.3 * n2);
          float edge = abs(uv.x);
          // 两边的石板和水沟
          if (edge > 1.72 && edge < 2.02) { float q = fract(uv.y / 0.55); alb = vec3(0.19, 0.19, 0.19) * (0.8 + 0.3 * n3) * (1.0 - 0.6 * smoothstep(0.03, 0.0, min(q, 1.0 - q))); alb *= 1.0 - 0.7 * smoothstep(0.03, 0.02, abs(edge - 1.87)) * step(0.3, fract(uv.y / 0.11)); }
          else if (edge >= 2.02) { vec2 q = fract(uv / vec2(0.42, 0.42)); alb = vec3(0.2, 0.19, 0.175) * (0.78 + 0.3 * hash(floor(uv / 0.42))) * (1.0 - 0.45 * smoothstep(0.04, 0.0, min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y)))); }
          // 白线
          float wl = smoothstep(0.05, 0.035, abs(edge - 1.58)) * step(uv.y, 1.0) * step(-40.0, uv.y); alb = mix(alb, vec3(0.52, 0.52, 0.48), wl * (0.55 + 0.45 * smoothstep(0.35, 0.6, n3)));
          // 井盖
          float mh = length(uv - vec2(0.55, -13.2)); if (mh < 0.34) alb = vec3(0.13) * (0.7 + 0.6 * step(0.5, fract(mh * 11.0))) ;
          vec3 col = alb * vC;
          {
            float pud = smoothstep(0.47, 0.6, n1 + 0.1 * smoothstep(1.0, 1.9, edge) - 0.1 * step(2.02, edge));
            vec2 rip = uRain > 0.02 ? rings(uv) * uRain : vec2(0.0);
            vec2 rough = (vec2(noise(uv * 26.0), noise(uv * 26.0 + 31.0)) - 0.5);
            vec2 d = rip * (0.012 + 0.02 * pud) + rough * mix(0.05, 0.003 + 0.002 * uRain, pud);
            vec2 s = vR.xy / vR.w; 
            d.y *= 2.2; 
            vec3 r = textureLod(tMirror, s + d, mix(3.4, 0.6, pud)).rgb * 0.6 + textureLod(tMirror, s + d * 1.6 + vec2(0.0, 0.012), mix(5.0, 2.0, pud)).rgb * 0.4;
            vec3 v = normalize(cameraPosition - vW); float f = 0.05 + 0.95 * pow(1.0 - max(0.0, v.y), 4.0);
            col *= mix(0.72, 0.4, pud); col += min(r, vec3(6.0)) * mix(0.2, 0.62, pud) * mix(0.35, 1.0, f);
          }
          gl_FragColor = vec4(fogged(col, vW), 1.0);
        }`,
    })
    this.ground = new THREE.Mesh(geo, mat)
    this.noMirror.push(this.ground)
    this.scene.add(this.ground)
  }

  private makeHalos() {
    const list = this.street.kit.halos
    const g = new THREE.InstancedBufferGeometry()
    g.index = new THREE.PlaneGeometry(1, 1).index
    g.setAttribute('position', new THREE.PlaneGeometry(1, 1).attributes.position)
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((h) => [h.p.x, h.p.y, h.p.z, h.size])), 4))
    g.setAttribute('tone', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((h) => [h.color.r, h.color.g, h.color.b])), 3))
    g.instanceCount = list.length
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
                vertexShader: 'attribute vec4 spot; attribute vec3 tone; varying vec2 vP; varying vec3 vC; void main(){ vP = position.xy * 2.0; vC = tone; vec4 mv = viewMatrix * vec4(spot.xyz, 1.0); mv.z += 0.35; mv.xy += position.xy * spot.w * 2.6; gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying vec2 vP; varying vec3 vC; void main(){ float d = length(vP); float a = pow(max(0.0, 1.0 - d), 2.2); gl_FragColor = vec4(vC * a * 0.34, 1.0); }',
      }),
    )
    m.frustumCulled = false
    this.scene.add(m)
  }

  private makeSteam() {
    const list: number[] = []
    for (const p of this.street.steam) for (let i = 0; i < 7; i++) list.push(p.x, p.y, p.z, i / 7)
    for (let i = 0; i < 5; i++) list.push(0.55, 0.05, -13.2, i / 5)
    const g = new THREE.InstancedBufferGeometry()
    g.index = new THREE.PlaneGeometry(1, 1).index
    g.setAttribute('position', new THREE.PlaneGeometry(1, 1).attributes.position)
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(list), 4))
    g.instanceCount = list.length / 4
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uTime: this.time },
        vertexShader: 'attribute vec4 spot; uniform float uTime; varying vec2 vP; varying float vA; varying float vS; void main(){ vP = position.xy * 2.0; float t = fract(uTime * 0.14 + spot.w); vS = spot.w; vA = sin(t * 3.1416); vec4 mv = viewMatrix * vec4(spot.xyz + vec3(sin(uTime * 0.6 + spot.w * 9.0) * 0.16 * t, t * 1.7, 0.0), 1.0); vA *= smoothstep(1.2, 4.0, -mv.z); mv.xy += position.xy * (0.5 + t * 1.3); gl_Position = projectionMatrix * mv; }',
        fragmentShader: `varying vec2 vP; varying float vA; varying float vS; uniform float uTime; ${NOISE} void main(){ float d = length(vP); float n = fbm(vP * 1.7 + vec2(vS * 20.0, -uTime * 0.25)); float a = smoothstep(1.0, 0.1, d) * smoothstep(0.25, 0.75, n) * vA * 0.3; gl_FragColor = vec4(vec3(0.85, 0.74, 0.64), a); }`,
      }),
    )
    m.frustumCulled = false
    this.scene.add(m)
  }

  private makeRain() {
    const rnd = seeded(3)
    const n = 2600
    const a = new Float32Array(n * 4)
    for (let i = 0; i < a.length; i++) a[i] = rnd()
    const g = new THREE.InstancedBufferGeometry()
    g.index = new THREE.PlaneGeometry(1, 1).index
    g.setAttribute('position', new THREE.PlaneGeometry(1, 1).attributes.position)
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(a, 4))
    g.instanceCount = n
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTime: this.time, uRain: this.rain },
        vertexShader: /* glsl */ `
          attribute vec4 seed; uniform float uTime; varying float vA; varying vec2 vP;
          void main(){ vec3 box = vec3(16.0, 8.0, 22.0); vec3 p = vec3(seed.x, seed.y - uTime * (1.05 + seed.w * 0.35), seed.z) * box; vec3 o = vec3(cameraPosition.x, 4.0, cameraPosition.z);
            p = mod(p - o + box * 0.5, box) + o - box * 0.5; p.x += (p.y - 4.0) * 0.05;
            vec4 mv = viewMatrix * vec4(p, 1.0); vec3 dir = normalize((viewMatrix * vec4(0.05, 1.0, 0.0, 0.0)).xyz); vec3 side = normalize(cross(dir, normalize(mv.xyz)));
            float d = -mv.z; mv.xyz += dir * position.y * (0.3 + seed.w * 0.25) + side * position.x * (0.006 + d * 0.0009); vA = smoothstep(0.6, 2.5, d) * (1.0 - smoothstep(9.0, 13.0, d)); vP = position.xy; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: 'varying float vA; varying vec2 vP; uniform float uRain; void main(){ float a = uRain * (1.0 - abs(vP.x) * 2.0) * smoothstep(0.5, -0.1, abs(vP.y)); gl_FragColor = vec4(vec3(0.62, 0.74, 0.9) * a * vA * 0.24, 1.0); }',
      }),
    )
    m.frustumCulled = false
    this.drops = m
    this.noMirror.push(m)
    this.scene.add(m)
  }

  // 还没听过的东西上有一个慢慢亮起来的小光点，走近了才看得见
  private makeDots() {
    const spots = this.street.spots
    const plane = new THREE.PlaneGeometry(1, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.index = plane.index
    g.setAttribute('position', plane.attributes.position)
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap((s) => [s.p.x, s.p.y, s.p.z])), 3))
    this.dots = new THREE.InstancedBufferAttribute(new Float32Array(spots.length).fill(1), 1)
    g.setAttribute('fresh', this.dots)
    g.instanceCount = spots.length
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTime: this.time },
        vertexShader: 'attribute vec3 spot; attribute float fresh; uniform float uTime; varying vec2 vP; varying float vA; void main(){ vP = position.xy * 2.0; vec4 mv = viewMatrix * vec4(spot, 1.0); float d = -mv.z; float beat = 0.5 + 0.5 * sin(uTime * 2.2 + spot.z * 2.0 + spot.y); vA = fresh * smoothstep(7.5, 5.0, d) * smoothstep(0.5, 1.2, d) * (0.45 + 0.55 * beat); mv.xyz *= max(0.3, d - 0.55) / d; mv.xy += position.xy * (0.055 + 0.022 * d) * step(0.01, vA); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying vec2 vP; varying float vA; void main(){ float d = length(vP); float a = smoothstep(0.34, 0.22, d) + 0.35 * smoothstep(1.0, 0.2, d); gl_FragColor = vec4(vec3(1.0, 0.9, 0.68) * a * vA * 0.9, 1.0); }',
      }),
    )
    m.frustumCulled = false
    m.renderOrder = 5
    this.noMirror.push(m)
    this.scene.add(m)
  }

  // heard：听过的词，光点就灭了
  markHeard(heard: ReadonlySet<string>) {
    this.street.spots.forEach((s, i) => this.dots.setX(i, heard.has(s.word) ? 0 : 1))
    this.dots.needsUpdate = true
  }

  // 电车从高架桥上开过去，t 从 0 到 1；null 是没有车
  setTrain(t: number | null) {
    this.train.visible = t !== null
    if (t !== null) this.train.position.x = -46 + t * 92
  }

  render(time: number) {
    if (!this.composer) return
    this.time.value = time
    this.camera.updateMatrixWorld()
    if (this.frame++ % this.quality.every === 0) this.drawMirror()
    this.composer.render()
  }

  // 从水面下面往上看，画一张倒影
  private drawMirror() {
    const cam = this.mirrorCam
    const flip = new THREE.Matrix4().makeScale(1, -1, 1)
    cam.projectionMatrix.copy(this.camera.projectionMatrix)
    cam.matrixAutoUpdate = false
    cam.matrixWorldAutoUpdate = false
    cam.matrixWorld.copy(this.camera.matrixWorld).premultiply(flip)
    // 翻了一次手性，再把 x 翻回来，正反面才对
    cam.matrixWorld.multiply(new THREE.Matrix4().makeScale(-1, 1, 1))
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert()
    const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    this.ground.material.uniforms.uMat.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse)
    for (const o of this.noMirror) o.visible = false
    const old = this.renderer.getRenderTarget()
    this.renderer.setRenderTarget(this.mirror)
    this.renderer.clear()
    this.renderer.render(this.scene, cam)
    this.renderer.setRenderTarget(old)
    for (const o of this.noMirror) o.visible = true
  }

  dispose() {
    this.dropComposer()
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      ;(m.material as THREE.Material | undefined)?.dispose?.()
    })
    for (const t of this.trash) t.dispose()
    this.renderer.dispose()
  }
}
