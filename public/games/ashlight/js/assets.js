// 烬灯 ASHLIGHT — the pastel kit: low-poly dungeon pieces from KayKit Dungeon Remastered (CC0, Kay Lousberg)
// Each .glb is loaded once and merged into one template mesh; world.js clones a template per level and draws every
// copy with thin instances. The shared palette atlas is recoloured per region in JS (lilac-pink, ice-blue, lavender,
// cream), so one set of models gives four looks. Headless tests (G.TEST) never load it and keep the procedural look.
(function () {
  const G = window.G;
  const K = (G.kit = { ready: false, tmpl: {}, mats: {}, atlas: null, base: 'assets/kaykit/' });

  K.NAMES = [
    'floor_tile_large', 'floor_tile_large_rocks', 'floor_wood_large',
    'wall', 'wall_cracked', 'wall_window_closed', 'wall_arched', 'wall_broken', 'column',
    'torch_mounted', 'torch_lit', 'banner_patternA_red', 'banner_thin_white', 'banner_shield_blue',
    'barrel_large', 'barrel_small_stack', 'keg', 'box_large', 'box_small', 'box_small_decorated', 'crates_stacked',
    'bottle_A_green', 'bottle_B_brown', 'candle_triple', 'candle_lit', 'candle_melted', 'coin_stack_small',
    'table_small_decorated_A', 'stool', 'trunk_medium_A', 'plate_stack', 'rubble_half', 'barrier', 'wall_gated', 'pillar', 'chest',
  ];

  // per-region recolour of the palette atlas: stone greys take the region's pastel tint, colours soften toward white
  const LOOKS = {
    ash: { grey: [1.0, 0.87, 0.96], lift: [0.28, 0.24, 0.26], keep: 0.72, base: 0.42, span: 0.7 },
    frost: { grey: [0.86, 0.95, 1.03], lift: [0.24, 0.28, 0.31], keep: 0.7, base: 0.42, span: 0.7 },
    void: { grey: [0.9, 0.84, 1.03], lift: [0.24, 0.2, 0.28], keep: 0.76, base: 0.38, span: 0.72 },
    camp: { grey: [1.0, 0.93, 0.84], lift: [0.26, 0.24, 0.2], keep: 0.76, base: 0.36, span: 0.74 },
    // paving is a shade warmer than the walls so the floor and walls read apart
    ash_floor: { grey: [1.0, 0.84, 0.9], lift: [0.28, 0.24, 0.26], keep: 0.72, base: 0.6, span: 0.42 },
    frost_floor: { grey: [0.86, 0.94, 1.0], lift: [0.24, 0.28, 0.31], keep: 0.7, base: 0.62, span: 0.4 },
    void_floor: { grey: [0.9, 0.82, 1.0], lift: [0.24, 0.2, 0.28], keep: 0.76, base: 0.58, span: 0.42 },
    camp_floor: { grey: [1.0, 0.94, 0.86], lift: [0.26, 0.24, 0.2], keep: 0.76, base: 0.4, span: 0.7 },
  };
  K.recolour = function (src, lookId) {
    const L = LOOKS[lookId] || LOOKS.ash, d = new Uint8Array(src.length);
    for (let i = 0; i < src.length; i += 4) {
      let r = src[i] / 255, g = src[i + 1] / 255, b = src[i + 2] / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx - mn, l = (mx + mn) / 2;
      if (sat < 0.12) { const t = L.base + l * L.span; r = t * L.grey[0]; g = t * L.grey[1]; b = t * L.grey[2]; }
      else { r = r * L.keep + L.lift[0]; g = g * L.keep + L.lift[1]; b = b * L.keep + L.lift[2]; }
      d[i] = Math.min(255, r * 255); d[i + 1] = Math.min(255, g * 255); d[i + 2] = Math.min(255, b * 255); d[i + 3] = 255;
    }
    return d;
  };

  K.material = function (scene, lookId) {
    if (K.mats[lookId]) return K.mats[lookId];
    const A = K.atlas;
    const tex = BABYLON.RawTexture.CreateRGBATexture(K.recolour(A.data, lookId), A.w, A.h, scene, false, false, BABYLON.Texture.BILINEAR_SAMPLINGMODE);
    tex.wrapU = tex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
    const m = new BABYLON.StandardMaterial('kit_' + lookId, scene);
    m.diffuseTexture = tex; m.emissiveTexture = tex;
    m.specularColor = new BABYLON.Color3(0.07, 0.07, 0.07); m.specularPower = 24;
    m.emissiveColor = new BABYLON.Color3(0.27, 0.27, 0.27); m.diffuseColor = new BABYLON.Color3(0.88, 0.88, 0.88);
    return (K.mats[lookId] = m);
  };

  // read(name) -> Promise<Uint8Array> of the .glb; atlas -> Promise<{w,h,data}>
  K.load = async function (scene, io) {
    if (G.TEST || !BABYLON.ImportMeshAsync) return false;
    K.atlas = await io.atlas();
    const one = async (name) => {
      const bytes = await io.read(name);
      const res = await BABYLON.ImportMeshAsync(bytes, scene, { pluginExtension: '.glb', pluginOptions: { gltf: { skipMaterials: true } } });
      const parts = res.meshes.filter((m) => m.getTotalVertices && m.getTotalVertices() > 0);
      for (const m of parts) m.computeWorldMatrix(true);
      // glTF is right-handed: the loader mirrors the root, and baking a mirror into the vertices reverses the winding
      const mirrored = parts.length && parts[0].getWorldMatrix().determinant() < 0;
      const merged = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, false);
      if (!merged) throw new Error('kit ' + name + ' has no geometry');
      if (mirrored) merged.flipFaces(false);
      for (const m of res.meshes) if (!m.isDisposed()) m.dispose();
      for (const t of res.transformNodes || []) t.dispose();
      merged.name = 'kk_' + name; merged.isPickable = false; merged.setEnabled(false);
      merged.refreshBoundingInfo();
      K.tmpl[name] = merged;
    };
    // a few at a time so a slow connection still shows progress
    const queue = K.NAMES.slice();
    let done = 0;
    const missing = [];
    // a missing/corrupt model is skipped, never fatal: the rest of the kit still loads
    const worker = async () => {
      while (queue.length) {
        const name = queue.shift();
        try { await one(name); } catch (e) { missing.push(name); console.warn('kit model skipped:', name, e); }
        done++; if (io.progress) io.progress(done / K.NAMES.length);
      }
    };
    try {
      await Promise.allSettled([worker(), worker(), worker(), worker()]);
    } finally {
      K._pack = null; // release the base64 pack; templates are built, nothing needs it resident
    }
    K.ready = Object.keys(K.tmpl).length > 0;
    if (missing.length) console.warn('kit loaded without:', missing.join(', '));
    return K.ready;
  };

  // browser loader: files sit next to index.html
  K.fromB64 = function (b64) {
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  };

  K.browserIO = function (onProgress) {
    return {
      progress: onProgress,
      // every model sits base64-encoded in one models.json (the artifact cannot serve .glb files)
      read: async (name) => {
        if (!K._pack) K._pack = fetch(K.base + 'models.json').then((r) => { if (!r.ok) throw new Error('kit pack ' + r.status); return r.json(); });
        const b64 = (await K._pack)[name];
        if (!b64) throw new Error('kit ' + name + ' missing');
        return K.fromB64(b64);
      },
      atlas: () => new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
          const x = c.getContext('2d'); x.drawImage(img, 0, 0);
          resolve({ w: img.width, h: img.height, data: new Uint8Array(x.getImageData(0, 0, img.width, img.height).data.buffer) });
        };
        img.onerror = () => reject(new Error('kit atlas'));
        img.src = K.base + 'dungeon_texture.png';
      }),
    };
  };

  // a fresh copy of a template for one level (shares geometry); world.js disposes it with the level
  K.clone = function (name, mat) {
    const t = K.tmpl[name]; if (!t) return null;
    const m = t.clone('kki_' + name); m.setEnabled(true); m.material = mat; m.isPickable = false; m.receiveShadows = true;
    m.alwaysSelectAsActiveMesh = false; m.doNotSyncBoundingInfo = true;
    return m;
  };

  // the region's pastel palette over its usual colours (only while the kit is in use)
  G.lookBiome = function (B) {
    return K.ready && B && B.kit ? Object.assign({}, B, B.kit) : B;
  };
})();
