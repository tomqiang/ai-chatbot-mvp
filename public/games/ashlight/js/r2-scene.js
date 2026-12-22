// 烬灯 ASHLIGHT round 2 stage 3 — scene art unification.
// Halloween Bits / Forest Nature / Modular Cave (all CC0) converted gltf->glb with images
// stripped; one pastel-graded shared atlas per pack applied at runtime (scene.json,
// scripts/ashlight-scene-pack.mjs). Deterministic scatter in the forest/graveyard rooms,
// lantern glow orbs, and per-area lighting grades (warm bonfire / cold forest / dark boss).
(function () {
  const G = window.G;
  const N = G.next;
  const R2 = (G.r2 = G.r2 || {});
  const S = (R2.scene = { ready: false, spawned: false, roots: [], mats: {} });

  function fromB64(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  S.load = async function () {
    if (G.TEST || S.ready || !window.BABYLON || !G.scene) return false;
    S.ready = true;
    try {
      const r = await fetch('assets/next/scene.json');
      if (!r.ok) return false;
      S.pack = await r.json();
      for (const name in S.pack.atlases) {
        const tex = new BABYLON.Texture('data:image/png;base64,' + S.pack.atlases[name],
          G.scene, false, false, BABYLON.Texture.NEAREST_SAMPLINGMODE);
        const mat = new BABYLON.StandardMaterial('r2atlas_' + name, G.scene);
        mat.diffuseTexture = tex; mat.emissiveTexture = tex;
        mat.emissiveColor = new BABYLON.Color3(0.42, 0.42, 0.45);
        mat.diffuseColor = new BABYLON.Color3(0.95, 0.95, 0.98);
        mat.specularColor = new BABYLON.Color3(0, 0, 0);
        S.mats[name] = mat;
      }
      return true;
    } catch (e) { console.warn('scene pack skipped', e); return false; }
  };

  S.spawn = async function (key, x, z, scale, rotY, y) {
    const item = S.pack && S.pack.models[key];
    if (!item || !BABYLON.ImportMeshAsync) return null;
    try {
      const res = await BABYLON.ImportMeshAsync(fromB64(item.glb), G.scene, { pluginExtension: '.glb' });
      const root = new BABYLON.TransformNode('r2_' + key, G.scene);
      root.position.set(x, y || 0, z);
      root.rotation.y = (rotY || 0) + Math.PI; // loader z-mirror correction, as in next-assets
      root.scaling.setAll(scale || 1);
      for (const m of res.meshes) {
        if (!m.parent) m.parent = root;
        m.isPickable = false;
        if (m.getTotalVertices && m.getTotalVertices() > 0) {
          m.material = S.mats[item.atlas];
          m.receiveShadows = true;
          if (G.renderer && G.renderer.shadow) G.renderer.shadow.addShadowCaster(m);
        }
      }
      root.computeWorldMatrix(true);
      for (const m of res.meshes) if (m.freezeWorldMatrix) m.freezeWorldMatrix();
      const entry = { key, root, x, z };
      S.roots.push(entry);
      return entry;
    } catch (e) { return null; }
  };

  S.dispose = function () {
    for (const e of S.roots) { try { e.root.dispose(false, false); } catch (err) {} }
    S.roots = []; S.spawned = false;
  };

  // deterministic scatter: same layout every visit, kept clear of room centres/doors
  const SCATTER = [
    // [room, key, count, scaleMin, scaleMax]
    [12, 'fo_Tree_Bare_2_A', 3, 1.0, 1.3], [12, 'fo_Grass_2_A', 6, 2.4, 3.4], [12, 'fo_Bush_3_A', 3, 1.4, 2],
    [13, 'hw_tree_dead_large', 2, 0.95, 1.1], [13, 'hw_tree_dead_medium', 2, 1, 1.15],
    [13, 'fo_Rock_3_A', 3, 1.6, 2.4], [13, 'fo_Grass_1_A', 6, 3, 4],
    [14, 'hw_post_lantern', 2, 0.95, 1.05], [14, 'fo_Tree_Bare_1_A', 3, 1.1, 1.4],
    [14, 'fo_Bush_2_A', 4, 2.2, 3], [14, 'fo_Grass_2_A', 5, 2.4, 3.2],
    [15, 'hw_gravestone', 4, 0.95, 1.1], [15, 'hw_grave_A', 2, 1, 1.05],
    [15, 'hw_gravemarker_A', 4, 1, 1.2], [15, 'hw_gravemarker_B', 3, 1, 1.15],
    [15, 'hw_tree_dead_small', 2, 1, 1.2], [15, 'hw_fence', 2, 1, 1],
    [16, 'hw_arch_gate', 1, 1, 1], [16, 'hw_pillar', 2, 1, 1], [16, 'hw_bench_decorated', 1, 1, 1],
    [16, 'hw_lantern_standing', 2, 1.5, 1.7],
    [17, 'hw_pillar', 4, 1.1, 1.25], [17, 'hw_shrine_candles', 2, 1.2, 1.4],
    [18, 'hw_tree_dead_medium', 2, 1, 1.15], [18, 'fo_Rock_1_A', 4, 1.8, 2.6], [18, 'fo_Grass_1_A', 5, 3, 4],
    [19, 'fo_Tree_1_A', 2, 0.9, 1.1], [19, 'fo_Bush_3_A', 3, 1.4, 2],
    [20, 'hw_fence_gate', 1, 1, 1], [20, 'hw_lantern_standing', 2, 1.5, 1.7],
    [1, 'hw_gravemarker_A', 3, 1, 1.15], [1, 'hw_tree_dead_small', 1, 1.05, 1.05],
    [2, 'hw_gravestone', 2, 1, 1.05], [2, 'hw_fence_broken', 1, 1, 1],
    [6, 'hw_pillar', 2, 1, 1.1], [0, 'hw_bench_decorated', 1, 1, 1], [0, 'hw_lantern_standing', 2, 1.5, 1.6],
  ];
  S.SCATTER = SCATTER;

  S.place = function () {
    if (S.spawned || !S.pack || !G.world.level || !G.souls.active) return;
    S.spawned = true;
    const L = G.world.level, tw = (t) => G.world.toWorld(t);
    const rng = G.makeRng(20261222);
    const jobs = [];
    for (const [room, key, count, sMin, sMax] of SCATTER) {
      const r = L.rooms[room];
      if (!r) continue;
      for (let i = 0; i < count; i++) {
        const dx = rng.range(-r.w / 2 + 1.2, r.w / 2 - 1.2);
        const dy = rng.range(-r.h / 2 + 1.2, r.h / 2 - 1.2);
        if (Math.hypot(dx, dy) < 3.2) continue; // keep fight/bonfire centre clear
        const x = tw(r.cx + dx), z = tw(r.cy + dy);
        const tile = L.tiles[Math.floor(z / 2) * L.W + Math.floor(x / 2)];
        if (tile !== G.world.FLOOR) continue;
        jobs.push([key, x, z, rng.range(sMin, sMax), rng.range(0, Math.PI * 2),
          key.startsWith('hw_tree_dead') ? 0.3 : key === 'fo_Rock_3_A' ? 0.8 : 0]);
      }
    }
    let i = 0;
    const step = () => {
      for (let n = 0; n < 4 && i < jobs.length; n++, i++) S.spawn(...jobs[i]);
      if (i < jobs.length) setTimeout(step, 40);
      else S.lanternGlows();
    };
    step();
  };

  // warm glow orbs at lantern heads (single-material atlas can't emissive just the flame)
  S.lanternGlows = function () {
    if (!window.BABYLON || G.TEST) return;
    for (const e of S.roots) {
      if (e.key !== 'hw_lantern_standing' && e.key !== 'hw_post_lantern') continue;
      const h = e.key === 'hw_post_lantern' ? 3.1 : 1.35;
      const orb = BABYLON.MeshBuilder.CreateSphere('r2glow', { diameter: 0.34, segments: 8 }, G.scene);
      orb.position.set(e.x, h, e.z);
      orb.material = G.glowMat(G.scene, 'r2_lantern_glow', G.hex('#ffd9a0'), 1.8);
      orb.isPickable = false;
      e.glow = orb;
    }
  };

  // ---------------------------------------------------------------- lighting grades
  // [fogColor, fogDensity, hemiIntensity, sunIntensity] per area kind
  S.GRADES = {
    bonfire: ['#f3d9c8', 0.016, 0.78, 1.05],
    camp: ['#e8d8f0', 0.018, 0.72, 0.95],
    graveyard: ['#d9c8e8', 0.022, 0.62, 0.88],
    forest: ['#b8cce0', 0.03, 0.55, 0.78],
    dark: ['#8fa8c8', 0.045, 0.42, 0.6],
    boss: ['#6a5a9a', 0.026, 0.45, 0.66],
  };
  S.gradeFor = function (roomId) {
    if (roomId === 8 || roomId === 17) return 'boss';
    if ([0, 4, 11, 12, 16].includes(roomId)) return roomId === 0 ? 'camp' : 'bonfire';
    if (N.DARK_ROOMS && N.DARK_ROOMS.includes(roomId)) return 'dark';
    if (roomId >= 12) return 'forest';
    return 'graveyard';
  };
  let gradeT = 0;
  S.gradeTick = function (dt, L) {
    if (G.TEST || !G.scene || !L || L.astral) return;
    gradeT -= dt;
    if (gradeT > 0) return;
    gradeT = 0.4;
    const rid = G.world.roomAt(L, G.hero.x, G.hero.z);
    const [fog, density, hemiI, sunI] = S.GRADES[S.gradeFor(rid)];
    const sc = G.scene;
    if (sc.fogColor) {
      const target = BABYLON.Color3.FromHexString(fog);
      sc.fogColor = BABYLON.Color3.Lerp(sc.fogColor, target, 0.18);
    }
    // darkness rooms keep the stronger fog next.js sets; only ease toward grade elsewhere
    if (S.gradeFor(rid) !== 'dark') sc.fogDensity = G.damp(sc.fogDensity, density, 1.6, 0.4);
    const g = G.game && G.game._;
    if (g && g.hemi) g.hemi.intensity = G.damp(g.hemi.intensity, hemiI, 1.6, 0.4);
    if (g && g.sun) g.sun.intensity = G.damp(g.sun.intensity, sunI, 1.6, 0.4);
  };

  const _tick = N.tick;
  N.tick = function (dt, L) { _tick(dt, L); S.place(); S.gradeTick(dt, L); };
  const _start = G.souls.start;
  G.souls.start = function (newGame, trialPhase, owl) {
    S.dispose();
    _start(newGame, trialPhase, owl);
    S.load();
  };
})();
