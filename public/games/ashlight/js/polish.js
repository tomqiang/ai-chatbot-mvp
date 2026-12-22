// 烬灯 ASHLIGHT — finish: cel shading with rim light, one even ink outline for the whole scene,
// soft contact shadows, a ribbon trail on the weapon, dust / petals / sparks, squash and stretch,
// and grass that sways in the wind and bends away from Bubu and Yier.
(function () {
  const G = window.G;
  const PL = (G.polish = { t: 0, styleId: 'B' });

  // ---------------------------------------------------------------- looks
  // ramp: [t1, t2, dark, mid, lit, softness]; rim: [r, g, b, strength]; ink: outline width in pixels
  G.STYLES = {
    flat: { name: '旧版平涂', ramp: null, rim: null, ink: 0 },
    A: { name: '柔和三阶', ramp: [0.3, 0.62, 0.74, 0.88, 1.0, 0.07], rim: [1.0, 0.94, 0.86, 0.22], ink: 2.2 },
    B: { name: '清晰三阶', ramp: [0.34, 0.66, 0.61, 0.84, 1.0, 0.085], rim: [1.0, 0.82, 0.56, 0.33], ink: 1.65 },
    C: { name: '两阶硬朗', ramp: [0.48, 9.0, 0.68, 1.0, 1.0, 0.012], rim: [1.0, 1.0, 1.0, 0.55], ink: 4.0 },
  };
  PL.style = () => G.STYLES[PL.styleId] || G.STYLES.B;
  PL.setStyle = function (id) {
    PL.styleId = G.STYLES[id] ? id : 'B';
    PL.restyleAll();
    if (G.game && G.game.applyQuality) G.game.applyQuality();
  };
  PL.lightRef = 1.4;

  // ---------------------------------------------------------------- cel shading plugin (StandardMaterial)
  let ToonPlugin = null, WindPlugin = null;
  function definePlugins() {
    if (ToonPlugin || !BABYLON.MaterialPluginBase) return;
    ToonPlugin = class extends BABYLON.MaterialPluginBase {
      constructor(material) {
        super(material, 'Toon', 210, { TOON: false, PLUSH: false, PORTRAIT: false, SCENERY: false, PAVING: false, KEYED: false, ABBEY: false });
        this._isEnabled = false; this.rim = 1;
        this.plush = /^(p_fur|y_fur|y_ink|p_ear)$/.test(material.name);
        this.abbey = material.name === 'ruinStone';
        this.keyed = this.plush || /^(p_steel|p_steelEdge|p_shield_rim|bf_iron|bf_brass|bf_stone)$/.test(material.name);
        if (this.keyed) material.maxSimultaneousLights = 5;
        this.face = /^(p_fur|y_fur|p_cheek|y_cheek)$/.test(material.name);
        this.ground = /^(floorM|bridgeM|kit_.*_floor)$/.test(material.name);
        this.scenery = /^(kit_|floorM|wallM|rockM|capM|leafM|decoM|bridgeM|ruin|tuft|flower|mush)/.test(material.name);
      }
      get isEnabled() { return this._isEnabled; }
      set isEnabled(v) { if (this._isEnabled === v) return; this._isEnabled = v; this.markAllDefinesAsDirty(); this._enable(v); }
      prepareDefines(defines) {
        defines.TOON=this._isEnabled;
        defines.PLUSH=this.plush;
        defines.PORTRAIT=this.face;
        defines.SCENERY=this.scenery;
        defines.PAVING=this.ground;
        defines.KEYED=this.keyed;
        defines.ABBEY=this.abbey;
      }
      getClassName() { return 'ToonPlugin'; }
      getUniforms() {
        return {
          ubo: [{ name: 'hearthPos', size: 4, type: 'vec4' }, { name: 'lantern', size: 4, type: 'vec4' }, { name: 'toonA', size: 4, type: 'vec4' }, { name: 'toonB', size: 4, type: 'vec4' }, { name: 'toonRim', size: 4, type: 'vec4' }],
          fragment: '#ifdef TOON\nuniform vec4 hearthPos;\nuniform vec4 lantern;\nuniform vec4 toonA;\nuniform vec4 toonB;\nuniform vec4 toonRim;\n#endif\n',
        };
      }
      bindForSubMesh(ubo) {
        if (!this._isEnabled) return;
        const S = PL.style(), r = S.ramp || [0.3, 0.6, 1, 1, 1, 0.1], rim = S.rim || [0, 0, 0, 0];
        const p = G.player, level = G.world.level;
        const hearth = PL.hearth;
        ubo.updateFloat4('hearthPos', hearth?.x || 0, hearth?.z || 0, hearth ? G.souls.fireKey.intensity * .68 : 0, level?.astral ? 0 : 1);
        ubo.updateFloat4('lantern', p.x || 0, p.z || 0, level && level.souls ? 1 : 0, level && level.camp ? 1 : 0);
        ubo.updateFloat4('toonA', r[0], r[1], r[5], PL.lightRef);
        ubo.updateFloat4('toonB', r[2], r[3], r[4], 0);
        ubo.updateFloat4('toonRim', rim[0], rim[1], rim[2], rim[3] * this.rim);
      }
      getCustomCode(type) {
        if (type==='vertex') return {
          CUSTOM_VERTEX_DEFINITIONS: this.plush ? 'varying vec3 napPosition;' : '',
          CUSTOM_VERTEX_MAIN_BEGIN: this.plush ? 'napPosition = position;' : '',
        };
        if (type !== 'fragment') return null;
        return {
          CUSTOM_FRAGMENT_DEFINITIONS: this.plush ? `
varying vec3 napPosition;
float napHash(vec3 p) {
  p=fract(p*.1031);
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
// Object space grain sticks to the mesh, including during a roll.
float nap(vec3 p) {
  vec3 cell=floor(p), u=fract(p);
  u=u*u*(3.-2.*u);
  vec3 x=vec3(1.,0.,0.), y=x.yxz, z=x.yzx;
  return mix(mix(mix(napHash(cell),napHash(cell+x),u.x),
                 mix(napHash(cell+y),napHash(cell+x+y),u.x),u.y),
             mix(mix(napHash(cell+z),napHash(cell+x+z),u.x),
                 mix(napHash(cell+y+z),napHash(cell+1.),u.x),u.y),u.z);
}` : '',
          CUSTOM_FRAGMENT_BEFORE_FOG: `
#ifdef TOON
{
  float tl = dot(diffuseBase, vec3(0.299, 0.587, 0.114)) / max(toonA.w, 0.01);
  float b1 = smoothstep(toonA.x - toonA.z, toonA.x + toonA.z, tl);
  float b2 = smoothstep(toonA.y - toonA.z, toonA.y + toonA.z, tl);
  float tq = mix(mix(toonB.x, toonB.y, b1), toonB.z, b2);
  vec3 thue = mix(vec3(1.0), diffuseBase / max(dot(diffuseBase, vec3(0.3333)), 0.001), 0.3);
  vec3 talb = clamp(diffuseColor + emissiveColor, 0.0, 1.0) * baseColor.rgb;
  float trim = pow(1.0 - clamp(dot(normalW, viewDirectionW), 0.0, 1.0), 3.0) * toonRim.w * (0.35 + 0.65 * b1);
  float softLight = mix(tq, 0.52 + 0.5 * clamp(tl, 0.0, 1.0), 0.48);
  color.rgb = talb * softLight * thue + toonRim.rgb * trim + finalSpecular * 0.35;
  ${this.face ? `
  // A soft front fill keeps the faces readable against the cold skyline.
  color.rgb = mix(color.rgb,talb,0.24+0.17*lantern.w);
  color.rgb += vec3(0.12,0.065,0.018)*max(0.,normalW.y)*lantern.w;
  ` : ''}
  ${this.plush ? `
  vec3 fleece = napPosition;
  float lod = 1.-smoothstep(.007,.022,length(fwidth(fleece)));
  float velvet=0.;
  if (lod>.01) {
    fleece.x+=.13*fleece.y;
    velvet=lod*((nap(fleece*vec3(219.,142.,207.))-.5)*.116+(nap(fleece*54.)-.5)*.036);
  }
  float grazing=1.-max(0.,dot(normalW,viewDirectionW));
  float fuzz=grazing*grazing*(.205+velvet*.65);
  float top=smoothstep(-.64,.77,normalW.y);
  vec3 warm=vec3(1.,.72,.43);
  color.rgb*=vec3(.86,.816,.841)+vec3(.22,.257,.248)*top+velvet;
  color.rgb+=fuzz*mix(vec3(.36,.31,.47),warm,top);
  color.rgb+=vec3(.064,.029,.012)*max(0.,-normalW.x)*lantern.w;
  ` : ''}
  ${this.keyed ? `
  if (lantern.z*hearthPos.w > .5) {
    // Cool edge from the moon and a tight orange fringe on grazing fibres.
    float silhouette = 1.-clamp(dot(normalW,viewDirectionW),0.,1.);
    float back = max(0.,dot(normalW,vec3(.42,.78,.46))+.14);
    color.rgb += vec3(.24,.43,.74)*silhouette*silhouette*back;
    vec3 rayFire = vec3(hearthPos.x,1.32,hearthPos.y)-vPositionW;
    float distFire = dot(rayFire,rayFire);
    float towards = max(0.,dot(normalW,rayFire*inversesqrt(.001+distFire)));
    float fireGain = hearthPos.z*towards/(1.+.109*distFire);
    float wrap = max(0.,dot(normalW,rayFire*inversesqrt(.001+distFire))+.5);
    float amber = hearthPos.z*wrap/(1.+.076*distFire);
    color.rgb *= vec3(1.,.95,.98)-vec3(0.,.24,.46)*amber;
    color.rgb += vec3(1.,.38,.045)*fireGain*(.19+1.42*silhouette*silhouette);
    color.rgb += vec3(.61,.142,.006)*amber*silhouette;
    color.rgb *= .83+.17*smoothstep(.015,.26,vPositionW.y);
  }
  ` : ''}
  ${this.scenery ? `
  vec2 rel = vPositionW.xz - lantern.xy;
  float flame = exp(-0.15 * dot(rel, rel));
  // Pool light on the paving beneath the active brazier.
  float hearth = 0.;
  if (lantern.z > 0.5) {
    vec2 delta = vPositionW.xz - hearthPos.xy;
    hearth = hearthPos.z * exp(-0.215 * dot(delta, delta));
  }
  vec3 moonlit = mix(talb, vec3(dot(talb, vec3(0.30,0.55,0.15))), 0.78);
  moonlit *= vec3(0.43, 0.55, 0.76) * (0.36 + 0.62 * clamp(tl,0.0,1.25));
  moonlit += vec3(1.0,0.49,0.112)*(0.29*flame+0.92*hearth) * (0.4 + 0.6*talb);
  color.rgb = mix(color.rgb, moonlit, lantern.z);
  color.rgb *= mix(vec3(1.), vec3(0.54,0.74,0.84) + flame * vec3(0.45,0.22,0.06), lantern.w);
  ` : ''}
  ${this.abbey ? `
  if (lantern.z*hearthPos.w > .5) {
    // Coursed stone with recessed joints and a silvery moon-facing lip.
    vec2 blockUV=vec2(abs(normalW.x)>.5 ? vPositionW.z : vPositionW.x,vPositionW.y)*vec2(.72,1.44);
    blockUV.x += mod(floor(blockUV.y),2.)*.5;
    float shade = fract(sin(dot(floor(blockUV),vec2(26.1,75.8)))*2913.);
    vec2 lip = abs(fract(blockUV)-.5);
    float course = max(lip.x,lip.y);
    float brick = 1.-smoothstep(.43,.5,course);
    color.rgb *= .67+.37*brick+.25*shade;
    float side = max(0., dot(normalW,vec3(.55,.71,.44)));
    float silver = pow(1.-min(1.,abs(dot(normalW,viewDirectionW))),2.);
    color.rgb += vec3(.134,.19,.31)*(.24+side+silver*.53+.27*step(.44,fract(blockUV.y))*brick);
    float valley = 1.-smoothstep(-4.,5.,vPositionW.y);
    float haze = smoothstep(8.,57.,distance(vEyePosition.xyz,vPositionW));
    color.rgb = mix(color.rgb,vec3(.39,.42,.63),haze*(.29+.6*valley));
  }
  ` : ''}
  ${this.ground ? `
  // World-space flagstone joints, bevels and a broken band of moonlight.
  vec2 p = vPositionW.xz;
  float cloud = sin(p.x*0.64 + sin(p.y*0.4))*cos(p.y*0.86 + p.x*0.35);
  float fleck = sin(p.y*22.0 + sin(p.x*9.0+cos(p.y*7.3))*2.8) * sin(p.x*28.0 + p.y*13.0 + sin(12.0*p.x));
  vec2 tile = p * vec2(0.68,1.21);
  tile.x += 0.5 * mod(floor(tile.y),2.0);
  vec2 seam = min(fract(tile),1.0-fract(tile)) * vec2(1.47,0.83);
  float joint = min(seam.x,seam.y);
  float aa = max(0.007, fwidth(joint));
  float slab = fract(sin(dot(floor(tile),vec2(12.9,43.5))) * 1382.4);
  float mortar = smoothstep(0.0,0.017+aa,joint+fleck*0.004);
  float edge = smoothstep(0.01,0.035+aa,joint) - smoothstep(0.035,0.065+aa,joint);
  float stone = (0.8+0.22*slab) * (0.54+0.46*mortar) + edge*0.13;
  color.rgb *= (1.0 + cloud * 0.105 + 0.018 * fleck) * mix(1.0,stone,lantern.z);
  float wet = smoothstep(0.04,0.88,cloud+fleck*0.14+slab*0.22);
  // The reflected fire is stretched toward the viewer on wet patches.
  if (lantern.z*hearthPos.w > .5) {
    vec2 v = hearthPos.xy-p;
    float d2 = dot(v,v);
    float dampStone = wet*.65 + .22*slab + .12;
    vec3 bump = normalize(vec3(.068*fleck+.043*cloud,1.,.049*sin(p.x*31.+p.y*19.)+.044*edge));
    vec3 halfWay = normalize(viewDirectionW + normalize(vec3(v.x,1.28,v.y)));
    float reflection = pow(max(0.,dot(halfWay,bump)),mix(25.,105.,dampStone));
    float hearthWet = hearthPos.z*mortar*dampStone*reflection*exp(-.052*d2);
    // Local occlusion from Bubu stretches away from the point light.
    vec2 axis=lantern.xy-hearthPos.xy;
    float len=max(length(axis),.001);
    axis/=len;
    float behind=dot(axis,rel);
    float width=.31+max(0.,behind)*.145;
    float feather=.12+abs(behind)*.27;
    float penumbra=(1.-smoothstep(width,width+feather,abs(dot(rel,vec2(axis.y,-axis.x)))))*
      smoothstep(-.19,.16,behind)*(1.-smoothstep(.26,2.68,behind))*hearthPos.z;
    color.rgb *= 1.-penumbra*vec3(.56,.46,.32);
    color.rgb += vec3(1.,.53,.164)*hearthWet*1.07*(1.-penumbra);
    color.rgb *= .79+.21*smoothstep(.0,.044+aa,joint);
    color.rgb *= 1.-.72*hearthPos.z*(1.-smoothstep(.85,1.18,sqrt(d2)));
  }
  color.rgb += vec3(0.10,0.16,0.22)*wet*mortar*lantern.z*pow(1.-clamp(viewDirectionW.y,0.,1.),2.);
  ` : ''}
}
#endif
`,
        };
      }
    };
    // grass and flowers: a breeze, and a push away from whoever walks through
    WindPlugin = class extends BABYLON.MaterialPluginBase {
      constructor(material) { super(material, 'Wind', 200, { GWIND: false }); this._isEnabled = false; }
      get isEnabled() { return this._isEnabled; }
      set isEnabled(v) { if (this._isEnabled === v) return; this._isEnabled = v; this.markAllDefinesAsDirty(); this._enable(v); }
      prepareDefines(defines) { defines.GWIND = this._isEnabled; }
      getClassName() { return 'WindPlugin'; }
      getUniforms() {
        return {
          ubo: [{ name: 'gwA', size: 4, type: 'vec4' }, { name: 'gwB', size: 4, type: 'vec4' }],
          vertex: '#ifdef GWIND\nuniform vec4 gwA;\nuniform vec4 gwB;\n#endif\n',
        };
      }
      bindForSubMesh(ubo) {
        if (!this._isEnabled) return;
        ubo.updateFloat4('gwA', PL.t, PL.windAmp, PL.pushers[0], PL.pushers[1]);
        ubo.updateFloat4('gwB', PL.pushers[2], PL.pushers[3], 0, 0);
      }
      getCustomCode(type) {
        if (type !== 'vertex') return null;
        return {
          CUSTOM_VERTEX_UPDATE_WORLDPOS: `
#ifdef GWIND
{
  float gh = clamp(positionUpdated.y * 2.4, 0.0, 1.0); gh *= gh;
  vec2 gp = worldPos.xz;
  float gw = sin(gwA.x * 1.6 + gp.x * 0.55 + gp.y * 0.35) * 0.65 + sin(gwA.x * 2.7 + gp.x * 1.3 - gp.y * 0.9) * 0.35;
  worldPos.xz += vec2(gw, gw * 0.45) * gwA.y * gh;
  vec2 d1 = gp - gwA.zw; float l1 = length(d1); float p1 = 1.0 - smoothstep(0.25, 1.25, l1);
  vec2 d2 = gp - gwB.xy; float l2 = length(d2); float p2 = 1.0 - smoothstep(0.2, 1.0, l2);
  worldPos.xz += (d1 / (l1 + 0.001) * p1 * 0.34 + d2 / (l2 + 0.001) * p2 * 0.26) * gh;
  worldPos.y -= (p1 + p2) * 0.12 * gh;
}
#endif
`,
        };
      }
    };
  }
  PL.windAmp = 0.07;
  PL.pushers = [1e4, 1e4, 1e4, 1e4];

  const NO_TOON = /(_glow$|^ink_|^fx|^ring|^tlm|^bolt|^parc|^blob|^soft|^trail|^sky|^barrier|^rune|^portal|^fire|^flash|^hole)/;
  const NO_RIM = /(eye|mouth|tongue|cheek|blush|ink|floor|wall|cap|patch|rock|bridge|tuft|deco|leaf|stem|flower|kit_)/i;
  function toonable(m) {
    return m && m.getClassName && m.getClassName() === 'StandardMaterial' && !m.disableLighting && !NO_TOON.test(m.name || '')
      && !(m.metadata && m.metadata.glow) && m.alpha >= 1 && m.alphaMode !== BABYLON.Engine.ALPHA_ADD;
  }
  PL.toonify = function (m) {
    if (G.TEST || !ToonPlugin || !toonable(m)) return;
    if (!m.toonPlugin) m.toonPlugin = new ToonPlugin(m);
    m.toonPlugin.rim = NO_RIM.test(m.name || '') ? 0 : 1;
    m.toonPlugin.isEnabled = !!PL.style().ramp;
  };
  PL.windify = function (m) {
    if (G.TEST || !WindPlugin || !m) return;
    if (!m.windPlugin) m.windPlugin = new WindPlugin(m);
    m.windPlugin.isEnabled = true;
  };
  PL.restyleAll = function () {
    if (!PL.scene) return;
    for (const m of PL.scene.materials) PL.toonify(m);
    PL.applyInkHulls();
  };
  const pending = [];

  // ---------------------------------------------------------------- one even ink line for everything
  PL.screenInk = false;
  PL.applyInkHulls = function () {
    if (!PL.scene) return;
    for (const m of PL.scene.meshes) if (/_ink$/.test(m.name)) m.isVisible = !PL.screenInk;
  };
  PL.setupPost = function (scene, camera, quality) {
    if (PL.inkPP) { PL.inkPP.dispose(); PL.inkPP = null; }
    PL.screenInk = false;
    if (PL.depth && (quality === 'low' || !PL.style().ink)) {
      scene.disableDepthRenderer(camera);
      PL.depth = null;
    }
    const S = PL.style();
    if (G.TEST || quality === 'low' || !S.ink) { PL.applyInkHulls(); return; }
    const caps = scene.getEngine().getCaps();
    if (!caps.textureFloatRender) { PL.applyInkHulls(); return; }
    try {
      if (!PL.depth) {
        PL.depth = scene.enableDepthRenderer(camera, false, true, BABYLON.Texture.NEAREST_SAMPLINGMODE, true);
        PL.depth.getDepthMap().renderList = null;
      }
      if (!BABYLON.Effect.ShadersStore.inkEdgeFragmentShader) BABYLON.Effect.ShadersStore.inkEdgeFragmentShader = INK_FRAG;
      const pp = new BABYLON.PostProcess('inkEdge', 'inkEdge', ['texel', 'inkCol', 'edgeP'], ['depthSampler'], 1.0, camera,
        BABYLON.Texture.BILINEAR_SAMPLINGMODE, scene.getEngine(), false);
      pp.onApply = (fx) => {
        const st = PL.style(), w = st.ink * (scene.getEngine().getHardwareScalingLevel() < 0.75 ? 1.5 : 1);
        fx.setTexture('depthSampler', PL.depth.getDepthMap());
        fx.setFloat2('texel', w / pp.width, w / pp.height);
        fx.setFloat4('inkCol', 0.18, 0.105, 0.13, 0.8);
        fx.setFloat3('edgeP', 0.028, 14, 35);
      };
      PL.inkPP = pp; PL.screenInk = true;
    } catch (e) { console.warn('ink pass off', e); PL.inkPP = null; PL.screenInk = false; }
    PL.applyInkHulls();
  };
  const INK_FRAG = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D depthSampler;
uniform vec2 texel;
uniform vec4 inkCol;
uniform vec3 edgeP;
float zAt(vec2 uv) { float z = texture2D(depthSampler, uv).r; return z > 0.01 ? z : 1e5; }
void main(void) {
  vec4 c = texture2D(textureSampler, vUV);
  float zc = zAt(vUV), ic = 1.0 / zc;
  vec2 dx = vec2(texel.x, 0.0), dy = vec2(0.0, texel.y);
  float l1 = 1.0 / zAt(vUV + dx) + 1.0 / zAt(vUV - dx) - 2.0 * ic;
  float l2 = 1.0 / zAt(vUV + dy) + 1.0 / zAt(vUV - dy) - 2.0 * ic;
  float l3 = 1.0 / zAt(vUV + dx + dy) + 1.0 / zAt(vUV - dx - dy) - 2.0 * ic;
  float l4 = 1.0 / zAt(vUV + dx - dy) + 1.0 / zAt(vUV - dx + dy) - 2.0 * ic;
  float lap = max(max(l1, l2), max(l3, l4) * 0.7071);
  float e = smoothstep(edgeP.x, edgeP.x * 2.2, lap * min(zc, 400.0));
  e *= 1.0 - smoothstep(edgeP.y, edgeP.z, min(zc, 1e4));
  gl_FragColor = vec4(mix(c.rgb, inkCol.rgb * (0.55 + 0.45 * c.rgb), e * inkCol.a), c.a);
}`;

  // ---------------------------------------------------------------- init
  PL.init = function (scene) {
    PL.scene = scene;
    definePlugins();
    if (G.TEST) return;
    scene.onNewMaterialAddedObservable.add((m) => pending.push(m));
    // contact shadow disc material
    const bm = new BABYLON.StandardMaterial('blobShadowM', scene);
    bm.disableLighting = true; bm.diffuseColor = BABYLON.Color3.Black(); bm.emissiveColor = new BABYLON.Color3(0.16, 0.08, 0.16);
    bm.specularColor = BABYLON.Color3.Black();
    bm.opacityTexture = blobTexture(scene); bm.alpha = 0.74; bm.disableDepthWrite = true; bm.zOffset = -3; bm.backFaceCulling = false;
    bm.fogEnabled = true;
    PL.blobMat = bm;
    const disc = BABYLON.MeshBuilder.CreateGround('blobDyn', { width: 1, height: 1 }, scene);
    disc.material = bm; disc.isPickable = false; disc.hasVertexAlpha = true; disc.alwaysSelectAsActiveMesh = true;
    PL.dynBlob = disc; PL.dynBuf = new Float32Array(16 * 96); PL.dynCol = new Float32Array(4 * 96);
    disc.thinInstanceSetBuffer('matrix', PL.dynBuf, 16, false);
    disc.thinInstanceSetBuffer('color', PL.dynCol, 4, false);
    disc.thinInstanceCount = 0;
    initSoft(scene);
  };
  // soft-edged disc that is darker in the middle, a little warm
  function blobTexture(scene) {
    const n = 64, data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n * 2 - 1, dy = (y + 0.5) / n * 2 - 1, d = Math.sqrt(dx * dx + dy * dy);
      const v = Math.max(0, Math.min(1, (1 - d) / 0.55));
      const a = Math.round(255 * v * v * (3 - 2 * v));
      const i = (y * n + x) * 4; data[i] = data[i + 1] = data[i + 2] = a; data[i + 3] = a;
    }
    const t = BABYLON.RawTexture.CreateRGBATexture(data, n, n, scene, false, false, BABYLON.Texture.BILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE; t.getAlphaFromRGB = false;
    return t;
  }

  // static contact shadows for one level (trees, props, lamps): [x, y, z, r, a]
  PL.staticBlobs = function (scene, list, mk) {
    if (G.TEST || !PL.blobMat || !list.length) return null;
    const m = BABYLON.MeshBuilder.CreateGround('blobStatic', { width: 1, height: 1 }, scene);
    m.material = PL.blobMat; m.isPickable = false; m.hasVertexAlpha = true;
    const M = new Float32Array(list.length * 16), C = new Float32Array(list.length * 4), mat = new BABYLON.Matrix();
    list.forEach(([x, y, z, r, a], i) => {
      BABYLON.Matrix.ComposeToRef(new BABYLON.Vector3(r * 2, 1, r * 2 * 0.86), BABYLON.Quaternion.Identity(), new BABYLON.Vector3(x, y, z), mat);
      mat.copyToArray(M, i * 16);
      C.set([1, 1, 1, a == null ? 0.42 : a], i * 4);
    });
    m.thinInstanceSetBuffer('matrix', M, 16, true);
    m.thinInstanceSetBuffer('color', C, 4, true);
    return mk ? mk(m) : m;
  };
  const tmpM = new BABYLON.Matrix(), tmpS = new BABYLON.Vector3(), tmpP = new BABYLON.Vector3(), Q0 = BABYLON.Quaternion.Identity();
  function updateDynBlobs() {
    const d = PL.dynBlob; if (!d) return;
    let n = 0;
    const put = (x, z, r, a, y) => {
      if (n >= 96) return;
      tmpS.set(r * 2, 1, r * 2 * 0.86); tmpP.set(x, (y || 0) + 0.032, z);
      BABYLON.Matrix.ComposeToRef(tmpS, Q0, tmpP, tmpM); tmpM.copyToArray(PL.dynBuf, n * 16);
      PL.dynCol[n * 4] = PL.dynCol[n * 4 + 1] = PL.dynCol[n * 4 + 2] = 1; PL.dynCol[n * 4 + 3] = a; n++;
    };
    const soles = (feet, radius) => {
      for (const foot of feet || []) {
        const p = foot.getAbsolutePosition();
        const weight = G.clamp((.24-p.y)*7,0,1);
        if (weight>.03) put(p.x,p.z,radius,.92*weight);
      }
    };
    const P = G.player, gs = G.game.state;
    if (P.root && P.root.isEnabled() && gs !== 'end') {
      const h = (P.body ? P.body.position.y : 0) + (P.dashT > 0 ? 0.15 : 0);
      const grounded=1-G.clamp(h,0,.55)*1.7;
      put(P.root.position.x,P.root.position.z,.86,.21*grounded);
      put(P.root.position.x,P.root.position.z,.48,.37*grounded);
      if (P.dashT<=0) soles(P.feet,.237);
    }
    const B = G.buddy;
    if (B && B.root && B.root.isEnabled()) {
      const h = B.root.position.y;
      put(B.root.position.x,B.root.position.z,.73,.21*(1-h));
      put(B.root.position.x,B.root.position.z,.42,.38*(1-h*2.1));
      soles(B.feet,.205);
    }
    for (const e of G.enemies.list) {
      if (!e.alive || !e.root) continue;
      const h = Math.max(0, e.root.position.y);
      const r = (e.r || 0.6) * (e.boss ? 1.05 : 1.15) * (1 - Math.min(0.5, h * 0.35));
      put(e.x, e.z, r, 0.44 * (1 - Math.min(0.6, h * 0.4)));
    }
    if (G.souls.active) for (const foe of G.foes.list) {
      if (foe.alive && foe.state !== 'buried') put(foe.x,foe.z,foe.r*1.45,0.54 / (1+Math.max(0,foe.inst.root.position.y)));
    }
    for (const it of G.game.interact) if (it.shadowR && it.x != null) put(it.x, it.z, it.shadowR*(it.kind==='bonfire'?1.27:1), it.kind==='bonfire' ? .92 : .36);
    d.thinInstanceCount = n;
    d.thinInstanceBufferUpdated('matrix'); d.thinInstanceBufferUpdated('color');
  }

  // ---------------------------------------------------------------- soft particles (dust, petals): normal blending, not additive
  const MAXS = 320;
  function initSoft(scene) {
    const sps = new BABYLON.SolidParticleSystem('softsps', scene, { isPickable: false, updatable: true });
    const q = BABYLON.MeshBuilder.CreatePlane('softq', { size: 1 }, scene);
    sps.addShape(q, MAXS); q.dispose();
    const mesh = sps.buildMesh();
    sps.billboard = true; sps.computeParticleTexture = false; sps.computeBoundingBox = false;
    mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false; mesh.hasVertexAlpha = true;
    const m = new BABYLON.StandardMaterial('softm', scene);
    m.disableLighting = true; m.diffuseColor = BABYLON.Color3.Black(); m.emissiveColor = BABYLON.Color3.White(); m.specularColor = BABYLON.Color3.Black();
    m.opacityTexture = blobTexture(scene); m.alpha = 0.999; m.disableDepthWrite = true; m.backFaceCulling = false; m.fogEnabled = false;
    mesh.material = m; mesh.renderingGroupId = 0;
    PL.soft = { sps, mesh, p: [], cur: 0 };
    for (let i = 0; i < MAXS; i++) { PL.soft.p.push({ alive: false }); sps.particles[i].isVisible = false; }
    sps.setParticles();
  }
  PL.puff = function (x, y, z, vx, vy, vz, life, s0, s1, col, a, drag, grav, flutter, aspect) {
    const S = PL.soft; if (!S) return;
    const p = S.p[S.cur]; S.cur = (S.cur + 1) % MAXS;
    Object.assign(p, { alive: true, x, y, z, vx, vy, vz, life, max: life, s0, s1, r: col.r, g: col.g, b: col.b, a, drag: drag || 0, grav: grav || 0, fl: flutter || 0, aspect: aspect || 1, ph: Math.random() * 6 });
  };
  function updateSoft(dt) {
    const S = PL.soft; if (!S) return;
    const ps = S.sps.particles;
    let count = 0;
    for (let i = 0; i < MAXS; i++) {
      const p = S.p[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      const q = ps[count++];
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.grav * dt;
      p.ph += dt * 7;
      p.x += (p.vx + Math.sin(p.ph) * p.fl) * dt; p.y += p.vy * dt; p.z += (p.vz + Math.cos(p.ph * 0.8) * p.fl) * dt;
      if (p.y < 0.06) { p.y = 0.06; p.vy = 0; p.vx *= 0.8; p.vz *= 0.8; }
      const t = p.life / p.max, s = p.s1 + (p.s0 - p.s1) * t;
      q.isVisible = true; q.position.set(p.x, p.y, p.z);
      q.scaling.set(s, s * p.aspect * (p.fl ? 0.62 : 1), s);
      q.color.set(p.r, p.g, p.b, p.a * Math.min(1, t * 2.2) * Math.min(1, (1 - t) * 8 + 0.2));
    }
    const previous = S.visibleCount || 0;
    for (let i=count; i<previous; i++) ps[i].isVisible = false;
    if (count || previous) S.sps.setParticles(0, Math.max(count,previous)-1);
    S.mesh.isVisible = count > 0;
    S.visibleCount = count;
  }
  function dustCol() {
    const L = G.world.level, B = L && G.lookBiome ? G.lookBiome(L.biome) : null;
    const c = G.hex((B && (L.camp ? B.floor : B.wallTop)) || '#e8dccc');
    return G.mixColor(c, G.hex('#fff4e6'), 0.55);
  }
  PL.dust = function (x, z, n, power) {
    const c = dustCol(), m = Math.max(1, Math.round(n * (G.fx.quality || 1)));
    for (let i = 0; i < m; i++) {
      const a = Math.random() * 6.283, s = (0.6 + Math.random()) * (power || 1);
      PL.puff(x + Math.sin(a) * 0.2, 0.12, z + Math.cos(a) * 0.2, Math.sin(a) * s, 0.5 + Math.random() * 0.6, Math.cos(a) * s,
        0.45 + Math.random() * 0.25, 0.22 + Math.random() * 0.12, 0.55 + Math.random() * 0.3, c, 0.55, 3.5, -0.2, 0);
    }
  };
  PL.petals = function (x, z, col, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283;
      PL.puff(x + Math.sin(a) * 0.25, 0.35 + Math.random() * 0.2, z + Math.cos(a) * 0.25, Math.sin(a) * 1.3, 1.4 + Math.random() * 1.2, Math.cos(a) * 1.3,
        0.9 + Math.random() * 0.6, 0.15, 0.1, G.mixColor(col, G.hex('#ffffff'), 0.15), 0.95, 1.6, 2.2, 0.9);
    }
  };

  // ---------------------------------------------------------------- weapon ribbon
  const RN = 16;
  function ensureRibbon() {
    const P = G.player;
    if (!P.root || G.TEST) return null;
    if (PL.rib && PL.rib.owner === P.root && !PL.rib.mesh.isDisposed()) return PL.rib;
    if (PL.rib) { PL.rib.mesh.dispose(); }
    const scene = PL.scene, W = P.weapon || G.WEAPONS.blade;
    const pos = new Float32Array(RN * 2 * 3), col = new Float32Array(RN * 2 * 4), ind = [];
    for (let i = 0; i < RN - 1; i++) { const b = i * 2; ind.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    const m = new BABYLON.Mesh('trailRibbon', scene);
    const vd = new BABYLON.VertexData(); vd.positions = pos; vd.indices = ind; vd.colors = col; vd.applyToMesh(m, true);
    const mat = new BABYLON.StandardMaterial('trailM', scene);
    mat.disableLighting = true; mat.emissiveColor = BABYLON.Color3.White(); mat.diffuseColor = BABYLON.Color3.Black();
    mat.alphaMode = BABYLON.Engine.ALPHA_ADD; mat.alpha = 0.999; mat.backFaceCulling = false; mat.disableDepthWrite = true; mat.fogEnabled = false;
    m.material = mat; m.isPickable = false; m.renderingGroupId = 0; m.alphaIndex = 1000; m.alwaysSelectAsActiveMesh = true; m.hasVertexAlpha = true; // group 0: the body hides the part of the swing behind it
    const len = W.id === 'maul' ? 0.35 + W.len : 0.42 + W.len;
    PL.rib = { mesh: m, owner: P.root, pos, col, samples: [], c: G.hex(W.color), tip: new BABYLON.Vector3(0, 0, len), base: new BABYLON.Vector3(0, 0, Math.max(0.4, len * 0.45)) };
    return PL.rib;
  }
  const wT = new BABYLON.Vector3(), wB = new BABYLON.Vector3();
  function updateRibbon(dt) {
    const R = ensureRibbon(); if (!R) return;
    const P = G.player;
    for (const s of R.samples) s.age += dt;
    while (R.samples.length && R.samples[0].age > 0.13) R.samples.shift();
    const swinging = P.alive && P.swingT >= 0 && P.wpn;
    if (swinging) {
      for (const n of [P.root, P.body, P.pivot, P.wpn]) n.computeWorldMatrix(true);
      const M = P.wpn.getWorldMatrix();
      BABYLON.Vector3.TransformCoordinatesToRef(R.tip, M, wT); BABYLON.Vector3.TransformCoordinatesToRef(R.base, M, wB);
      R.samples.push({ t: wT.clone(), b: wB.clone(), age: 0 });
      if (R.samples.length > RN) R.samples.shift();
      if (Math.random() < 0.55) G.fx.spawn(wT.x, wT.y, wT.z, (Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2, 0.25, 0.2, 0, G.mixColor(R.c, G.hex('#ffffff'), 0.5), 2, 4);
    }
    const n = R.samples.length;
    R.mesh.setEnabled(n > 1);
    if (n < 2) return;
    for (let i = 0; i < RN; i++) {
      const s = R.samples[Math.min(n - 1, Math.max(0, n - RN + i))];
      const k = Math.min(n - 1, i) / (RN - 1), fade = Math.max(0, 1 - s.age / 0.13) * (n >= RN ? k : Math.min(1, i / (n - 1)));
      R.pos.set([s.t.x, s.t.y, s.t.z, s.b.x, s.b.y, s.b.z], i * 6);
      const f = fade * fade;
      R.col.set([Math.min(1, R.c.r * 0.6 + 0.5) * f, Math.min(1, R.c.g * 0.6 + 0.5) * f, Math.min(1, R.c.b * 0.6 + 0.5) * f, f,
        R.c.r * f * 0.25, R.c.g * f * 0.25, R.c.b * f * 0.25, f * 0.2], i * 8);
    }
    R.mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind, R.pos, false, false);
    R.mesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind, R.col, false, false);
    R.mesh.refreshBoundingInfo();
  }

  // ---------------------------------------------------------------- squash and stretch (a damped spring on Bubu's body)
  const SQ = { s: 0, v: 0, moving: false, stepT: 0, petalT: 0 };
  PL.kick = function (amt) { SQ.v = G.clamp(SQ.v + amt,-5,5); };
  PL.land = function (x,z,strength) {
    if (G.TEST) return;
    PL.kick(2.6*strength);
    PL.dust(x,z,Math.round(6*strength),1.05*strength);
    G.fx.shake(.115*strength);
  };
  // Exponential velocity response in inverse seconds. Brake quickly when
  // the stick is released, and catch deliberate reversals even sooner.
  PL.response = function (actor,x,z) {
    if (!x && !z) return 29;
    return actor.vx*x+actor.vz*z < 0 ? 34 : 22;
  };
  function updateSquash(dt) {
    const P = G.player;
    if (!P.body) return;
    const sp = Math.hypot(P.vx || 0, P.vz || 0);
    const moving = P.alive && sp > 1.6;
    if (moving !== SQ.moving) {
      SQ.moving = moving;
      if (moving) { PL.kick(-2.6); PL.dust(P.x, P.z, 4, 0.7); }
      else { PL.kick(1.65); PL.dust(P.x, P.z, 3, 0.5); }
    }
    // Exact damped spring, independent of the rendering frame rate.
    const decay = Math.exp(-9*dt), cos = Math.cos(17*dt), sin = Math.sin(17*dt)/17;
    const next = decay*(SQ.s*cos+(SQ.v+9*SQ.s)*sin);
    SQ.v = decay*(SQ.v*cos-(370*SQ.s+9*SQ.v)*sin);
    SQ.s = G.clamp(next,-.17,.17);
    const stride = moving ? Math.sin(P.walkPhase || 0) : 0;
    const follow = 1-Math.exp(-13*dt);
    if (P.satchel) P.satchel.rotation.z += (-.17 + .16*stride + SQ.s - P.satchel.rotation.z)*follow;
    if (P.neck && G.game.state !== 'title') {
      P.neck.rotation.z += (.043*stride - P.neck.rotation.z)*follow;
      P.neck.rotation.y *= 1-follow;
    }
    const s = SQ.s;
    P.body.scaling.set(1 + s * 0.6, 1 - s, 1 + s * 0.6);
    // footstep dust and petals kicked from flower patches
    if (moving && P.dashT <= 0) {
      SQ.stepT -= dt;
      if (SQ.stepT <= 0) { SQ.stepT = 0.17; PL.dust(P.x - Math.sin(P.facing) * 0.3, P.z - Math.cos(P.facing) * 0.3, 1, 0.35); }
      SQ.petalT -= dt;
      const fl = G.world.flowerAt ? G.world.flowerAt(P.x, P.z) : null;
      if (fl && SQ.petalT <= 0) { SQ.petalT = 0.12; PL.petals(P.x, P.z, fl, 2); }
    }
  }

  // ---------------------------------------------------------------- per frame
  PL.walkFeet = function (feet, phase, walk, rest) {
    if (!feet) return;
    feet.forEach((foot,i) => {
      const stride = walk ? (i ? 1 : -1) : 0;
      foot.position.z = rest + 0.15 * stride * Math.cos(phase);
      foot.position.y = .112 + .078 * stride * Math.sin(phase);
      foot.rotation.x = -0.34 * stride * Math.cos(phase);
    });
  };
  function blink(eyes, cycle, offset) {
    if (!eyes) return;
    const t = (PL.t + offset) % cycle;
    const scale = Math.min(1,0.09 + Math.abs(t-0.088) * 11);
    for (const eye of eyes) eye.scaling.y = scale;
  }

  PL.update = function (dt) {
    PL.t += dt;
    if (G.TEST) return;
    while (pending.length) PL.toonify(pending.shift());
    const P = G.player, B = G.buddy;
    blink(P.eyes,4.65,0.65); blink(B.eyes,3.8,1.83);
    const running = P.alive && Math.hypot(P.vx,P.vz) > 0.8 && !(G.souls.active && P.act !== 'free');
    PL.walkFeet(P.feet, P.walkPhase, running, 0.07);
    PL.hearth = null;
    if (G.world.level?.souls && G.souls.fireKey) {
      const lit = G.souls.data().lit;
      let nearest = 13;
      for (const bf of G.souls.bonfires) {
        if (!bf.it || !lit.includes(bf.room)) continue;
        const distance = G.dist(bf.x,bf.z,P.x,P.z);
        if (distance >= nearest) continue;
        nearest = distance;
        PL.hearth = bf;
        bf.fade = G.clamp((13-distance)*.25,0,1);
      }
      if (!PL.hearth) G.souls.fireKey.intensity=0;
    }
    PL.pushers[0] = P.root ? P.root.position.x : 1e4; PL.pushers[1] = P.root ? P.root.position.z : 1e4;
    PL.pushers[2] = B && B.root ? B.root.position.x : 1e4; PL.pushers[3] = B && B.root ? B.root.position.z : 1e4;
    PL.windAmp = 0.07 + 0.03 * Math.sin(PL.t * 0.37);
    G.world.level?.sky?.setFloat('skyTime',PL.t);
    updateSquash(dt);
    updateRibbon(dt);
    updateDynBlobs();
    updateSoft(dt);
    // the camera leans a little toward the swing
    const tx = P.swingT >= 0 ? Math.sin(P.facing) * 0.9 : 0, tz = P.swingT >= 0 ? Math.cos(P.facing) * 0.9 : 0;
    const k = 1 - Math.exp(-(P.swingT >= 0 ? 7 : 2.5) * dt);
    PL.lookX += (tx - PL.lookX) * k; PL.lookZ += (tz - PL.lookZ) * k;
  };
  PL.lookX = 0; PL.lookZ = 0;
  PL.resetLevel = function () {
    PL.hearth = null;
    if (PL.soft) for (const particle of PL.soft.p) particle.alive = false;
    if (PL.rib) PL.rib.samples.length = 0;
    SQ.s = SQ.v = SQ.stepT = SQ.petalT = 0;
    SQ.moving = false;
  };

  // game events
  if (G.on) {
    G.on('enemyHit', (e) => {
      if (G.TEST || !e) return;
      const P = G.player;
      const a = G.angTo(P.x, P.z, e.x, e.z);
      G.fx.spray(e.x, 0.9, e.z, a, 1.6, G.hex('#fff3c4'), { n: 7, speed: 9, up: 0.9, life: 0.28, size: 0.22 });
      G.fx.spawn(e.x, 1.0, e.z, 0, 0, 0, 0.12, 1.3, 0.2, G.hex('#ffffff'), 0, 0);
    });
    G.on('dash', () => { if (!G.TEST) { PL.kick(-3.6); PL.dust(G.player.x, G.player.z, 6, 1.2); } });
    G.on('playerHurt', () => PL.kick(3.2));
  }
})();
