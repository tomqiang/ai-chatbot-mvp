// 烬灯 ASHLIGHT — character refinement pass (Tom: 人物做的更精致一些).
// 布布: eye highlights/blink, expression states, layered blush, nose/mouth stitching, plush seams,
// leather vest/belt/pouch/boots/gloves, segmented cape with ember hem particles, brass lantern with
// glass + teardrop flame, per-weapon models with +1..+3 upgrade visuals, shield emblem wear.
// 一二: bow + hair tuft, skirt/shawl layers, expression eyes, heart particles, float inertia.
// NPC/foes: silhouette props, glowing eyes, elite affix aura, boss phase-2 burning cracks.
// Low quality keeps silhouettes + key pieces, drops particles/halos.
(function () {
  const G = window.G;
  const N = G.next;
  const B = () => window.BABYLON;
  const quality = () => (G.save && G.save.settings && G.save.settings.quality) || 'medium';
  let built = false, refs = {};
  let blinkT = 2.4, blinkPhase = 0, expr = 'normal', exprT = 0, heartT = 0, emberT = 0;

  function mat(scene, name, color, emissiveScale, spec) {
    return G.stdMat(scene, name, {
      diffuse: G.hex(color).scale(0.35),
      emissive: G.hex(color).scale(emissiveScale == null ? 0.62 : emissiveScale),
      specular: spec ? new (B().Color3)(spec, spec, spec) : new (B().Color3)(0, 0, 0),
    });
  }
  function add(P, mesh, material, parent, x, y, z) {
    mesh.material = material; mesh.parent = parent; mesh.position.set(x || 0, y || 0, z || 0);
    mesh.isPickable = false; if (P && P.parts) P.parts.push(mesh);
    return mesh;
  }

  function dressBubu(scene) {
    const P = G.hero, M = B().MeshBuilder;
    if (!P.body || refs.body === P.body) return; // the model is rebuilt on every start: dress each new body once
    refs = { body: P.body, buddy: refs.buddy, skirt: refs.skirt, brows: [], blush: [], capeSegs: [], upgradeGems: [] };
    const neck = P.neck || P.body;
    const headY = P.neck ? 0.48 : 1.32;
    // --- face: eye highlights, brows, layered blush, nose + mouth stitch
    const hiMat = G.glowMat(scene, 'nx_eye_hi', G.hex('#ffffff'), 1.6);
    (P.eyes || []).forEach((eye, i) => {
      const hi = M.CreateSphere('nxEyeHi', { diameter: 0.045, segments: 6 }, scene);
      add(P, hi, hiMat, eye, 0.025 * (i ? 1 : -1), 0.035, 0.055);
      const brow = M.CreateBox('nxBrow', { width: 0.17, height: 0.035, depth: 0.03 }, scene);
      add(P, brow, mat(scene, 'nx_brow', '#4a2a20', 0.85), neck, (i ? 0.27 : -0.27), headY + 0.02, 0.55);
      brow.rotation.z = i ? -0.12 : 0.12;
      refs.brows.push(brow);
      for (let k = 0; k < 2; k++) {
        const bl = M.CreateSphere('nxBlush', { diameter: 0.17 - k * 0.05, segments: 8 }, scene);
        const bm = G.glowMat(scene, 'nx_blush' + k, G.hex(k ? '#ff8fae' : '#ffb3a0'), 0.55 - k * 0.15);
        bm.alpha = 0.5 - k * 0.12;
        add(P, bl, bm, neck, (i ? 0.46 : -0.46), headY - 0.24, 0.47);
        bl.scaling.set(1, 0.62, 0.28);
        refs.blush.push(bl);
      }
    });
    const nose = M.CreateSphere('nxNose', { diameter: 0.09, segments: 8 }, scene);
    add(P, nose, mat(scene, 'nx_nose', '#8a4a3a', 0.8), neck, 0, headY - 0.2, 0.57);
    nose.scaling.set(1.25, 0.8, 0.6);
    // plush stitching: dashed seam down the belly + around one ear
    const stitchMat = mat(scene, 'nx_stitch', '#fff2dd', 0.9);
    for (let i = 0; i < 5; i++) {
      const st = M.CreateBox('nxStitch', { width: 0.09, height: 0.025, depth: 0.02 }, scene);
      add(P, st, stitchMat, P.body, 0, 0.68 - i * 0.13, 0.37 - Math.abs(i - 2) * 0.015);
      st.rotation.z = i % 2 ? 0.5 : -0.5;
    }
    // --- outfit layers: leather vest, belt + pouch, boots, gloves
    const leather = mat(scene, 'nx_leather', '#6e4630', 0.55);
    const leatherDark = mat(scene, 'nx_leather_d', '#4e3222', 0.5);
    const brass = mat(scene, 'nx_brass', '#c9a46a', 0.55, 0.6);
    const vest = M.CreateCylinder('nxVest', { diameterTop: 0.78, diameterBottom: 0.92, height: 0.42, tessellation: 14 }, scene);
    add(P, vest, leather, P.body, 0, 0.56, 0); vest.scaling.z = 0.82;
    const vestTrim = M.CreateTorus('nxVestTrim', { diameter: 0.8, thickness: 0.045, tessellation: 18 }, scene);
    add(P, vestTrim, brass, P.body, 0, 0.76, 0); vestTrim.scaling.set(1, 1, 0.82);
    const belt = M.CreateCylinder('nxBelt', { diameter: 0.94, height: 0.13, tessellation: 14 }, scene);
    add(P, belt, leatherDark, P.body, 0, 0.33, 0); belt.scaling.z = 0.8;
    const buckle = M.CreateBox('nxBuckle', { width: 0.16, height: 0.11, depth: 0.04 }, scene);
    add(P, buckle, brass, P.body, 0, 0.33, 0.38);
    const pouch = M.CreateBox('nxPouch', { width: 0.24, height: 0.26, depth: 0.14 }, scene);
    add(P, pouch, leather, P.body, 0.42, 0.3, 0.12); pouch.rotation.z = -0.1;
    const pouchFlap = M.CreateBox('nxPouchFlap', { width: 0.26, height: 0.1, depth: 0.16 }, scene);
    add(P, pouchFlap, leatherDark, P.body, 0.42, 0.42, 0.12);
    (P.feet || []).forEach((foot) => {
      const boot = M.CreateBox('nxBoot', { width: 0.3, height: 0.13, depth: 0.44 }, scene);
      add(P, boot, leatherDark, foot, 0, -0.045, 0.04);
      const cuff = M.CreateCylinder('nxBootCuff', { diameter: 0.3, height: 0.1, tessellation: 10 }, scene);
      add(P, cuff, leather, foot, 0, 0.06, -0.04);
    });
    for (const arm of [P.lampArm, P.pivot]) {
      if (!arm) continue;
      const glove = M.CreateSphere('nxGlove', { diameter: 0.3, segments: 8 }, scene);
      add(P, glove, leather, arm, 0, 0.01, 0.05); glove.scaling.set(1, 1.15, 1);
    }
    // --- segmented cape over the souls cape: three cloth bands with independent sway
    if (quality() !== 'low') {
      const capeMat = mat(scene, 'nx_cape', '#1e4a4a', 0.6);
      let parent = P.body, y = 0.72;
      for (let i = 0; i < 3; i++) {
        const seg = M.CreateBox('nxCapeSeg' + i, { width: 0.86 - i * 0.07, height: 0.34, depth: 0.045 }, scene);
        add(P, seg, capeMat, parent, 0, i === 0 ? y : -0.3, i === 0 ? -0.36 : -0.03);
        refs.capeSegs.push(seg); parent = seg;
      }
      const hem = M.CreateBox('nxCapeHemGlow', { width: 0.72, height: 0.045, depth: 0.02 }, scene);
      add(P, hem, G.glowMat(scene, 'nx_cape_hem', G.hex('#ff9a3c'), 1.0), parent, 0, -0.16, -0.03);
    }
    // --- lantern upgrade: glass罩 + teardrop flame inside the brass cage
    const cage = (P.parts || []).find((m) => m.name === 'pcage');
    if (cage) {
      const glass = M.CreateCylinder('nxLampGlass', { diameter: 0.17, height: 0.2, tessellation: 10 }, scene);
      const gm = G.glowMat(scene, 'nx_lamp_glass', G.hex('#ffd9a0'), 0.8); gm.alpha = 0.35;
      add(P, glass, gm, cage, 0, 0, 0);
      const flameCore = M.CreateCylinder('nxFlameCore', { diameterTop: 0.01, diameterBottom: 0.09, height: 0.2, tessellation: 8 }, scene);
      add(P, flameCore, G.glowMat(scene, 'nx_flame_core', G.hex('#fff0c0'), 2.2), cage, 0, 0.01, 0);
      refs.flameCore = flameCore; refs.cage = cage;
    }
    // --- weapon upgrade visuals: gems + glowing rune band, count = upgrade level
    if (P.wpn) {
      for (let i = 0; i < 3; i++) {
        const gem = M.CreateSphere('nxUpGem' + i, { diameter: 0.09, segments: 6 }, scene);
        add(P, gem, G.glowMat(scene, 'nx_up_gem', G.hex('#8fd0ff'), 1.8), P.wpn, 0, 0.1, 0.55 + i * 0.5);
        gem.setEnabled(false); refs.upgradeGems.push(gem);
      }
      const rune = M.CreateTorus('nxRuneBand', { diameter: 0.24, thickness: 0.03, tessellation: 14 }, scene);
      add(P, rune, G.glowMat(scene, 'nx_rune', G.hex('#ffb35a'), 1.4), P.wpn, 0, 0, 0.48); rune.rotation.x = Math.PI / 2; // round the blade, which points along z
      rune.setEnabled(false); refs.runeBand = rune;
    }
    // shield emblem: lantern mark ring + wear scratches
    const shield = P.shield;
    if (shield) {
      const ring = M.CreateTorus('nxShieldRing', { diameter: 0.44, thickness: 0.035, tessellation: 20 }, scene);
      add(P, ring, brass, shield, 0, 0, 0.055); ring.rotation.x = Math.PI / 2;
      for (let i = 0; i < 3; i++) {
        const scratch = M.CreateBox('nxShieldScratch', { width: 0.2, height: 0.02, depth: 0.012 }, scene);
        add(P, scratch, mat(scene, 'nx_scratch', '#d8c8b0', 0.7), shield, -0.12 + i * 0.1, 0.18 - i * 0.16, 0.052);
        scratch.rotation.z = 0.6 - i * 0.35;
      }
    }
    syncUpgrade();
  }

  function syncUpgrade() {
    if (!refs.upgradeGems) return;
    const e = N.ext(), lv = (e.upg && e.upg[e.weapon]) || 0;
    refs.upgradeGems.forEach((g, i) => g.setEnabled(lv > i));
    if (refs.runeBand) refs.runeBand.setEnabled(lv >= 2);
  }
  N.syncUpgradeVisual = syncUpgrade;
  const _applyW = N.applyWeapon;
  N.applyWeapon = function () { _applyW(); syncUpgrade(); };

  function dressBuddy(scene) {
    const Bd = G.buddy, M = B().MeshBuilder;
    if (!Bd || !Bd.body || refs.buddy === Bd.body) return;
    refs.buddy = Bd.body; refs.buddyHearts = [];
    const pink = mat(scene, 'nx_y_pink', '#ff8fae', 0.7);
    const cream = mat(scene, 'nx_y_cream', '#fff2dd', 0.75);
    // hair bow + tuft
    for (const s of [-1, 1]) {
      const wing = M.CreateSphere('nxBowWing', { diameter: 0.22, segments: 8 }, scene);
      add(Bd, wing, pink, Bd.body, 0.3 + 0.13 * s, 1.52, 0.18);
      wing.scaling.set(1.2, 0.7, 0.5); wing.rotation.z = 0.5 * s;
    }
    const bowC = M.CreateSphere('nxBowCenter', { diameter: 0.12, segments: 8 }, scene);
    add(Bd, bowC, G.glowMat(scene, 'nx_bow_c', G.hex('#ffd36b'), 0.9), Bd.body, 0.3, 1.52, 0.22);
    const tuft = M.CreateCylinder('nxTuft', { diameterTop: 0.01, diameterBottom: 0.12, height: 0.3, tessellation: 6 }, scene);
    add(Bd, tuft, cream, Bd.body, -0.08, 1.58, 0); tuft.rotation.z = 0.35;
    // skirt + shawl layers
    const skirt = M.CreateCylinder('nxSkirt', { diameterTop: 0.62, diameterBottom: 1.02, height: 0.42, tessellation: 14 }, scene);
    add(Bd, skirt, pink, Bd.body, 0, 0.34, 0); skirt.scaling.z = 0.85;
    const skirtHem = M.CreateTorus('nxSkirtHem', { diameter: 1.0, thickness: 0.05, tessellation: 18 }, scene);
    add(Bd, skirtHem, cream, Bd.body, 0, 0.14, 0); skirtHem.scaling.set(1, 1, 0.85);
    refs.skirt = skirt;
    const shawl = M.CreateCylinder('nxShawl', { diameterTop: 0.5, diameterBottom: 0.84, height: 0.3, tessellation: 14 }, scene);
    add(Bd, shawl, cream, Bd.body, 0, 0.72, 0); shawl.scaling.z = 0.85;
    // blush + eye highlights
    const hiMat = G.glowMat(scene, 'nx_y_hi', G.hex('#ffffff'), 1.6);
    for (const s of [-1, 1]) {
      const bl = M.CreateSphere('nxYBlush', { diameter: 0.15, segments: 8 }, scene);
      const bm = G.glowMat(scene, 'nx_y_blush', G.hex('#ff9fb8'), 0.6); bm.alpha = 0.55;
      add(Bd, bl, bm, Bd.body, 0.36 * s, 1.02, 0.4); bl.scaling.set(1, 0.62, 0.3);
      const hi = M.CreateSphere('nxYEyeHi', { diameter: 0.04, segments: 6 }, scene);
      add(Bd, hi, hiMat, Bd.body, 0.2 * s + 0.02, 1.16, 0.46);
    }
  }

  const _dress = G.heroCtl.dress;
  G.heroCtl.dress = function (scene) {
    _dress(scene);
    if (!G.TEST && B() && B().MeshBuilder) { dressBubu(scene); dressBuddy(scene); built = true; }
  };

  // expression driver
  G.on('playerHurt', () => { expr = 'hurt'; exprT = 0.7; });
  G.on('foeKilled', () => { if (expr === 'normal') { expr = 'happy'; exprT = 1.2; } });
  G.on('roomCleared', () => { expr = 'happy'; exprT = 2; });

  const _tick = N.tick;
  N.tick = function (dt, L) {
    _tick(dt, L);
    if (!built || G.TEST) return;
    const P = G.hero, t = performance.now() / 1000;
    const speed = Math.hypot(P.vx || 0, P.vz || 0);
    // blink
    blinkT -= dt;
    if (blinkT <= 0) { blinkT = 2.2 + Math.random() * 2.4; blinkPhase = 0.16; }
    blinkPhase = Math.max(0, blinkPhase - dt);
    const eyeScaleY = blinkPhase > 0 ? 0.12 : 1;
    exprT = Math.max(0, exprT - dt);
    const lowHp = P.alive && P.maxHp && P.hp / P.maxHp < 0.3;
    const state = !P.alive ? 'dead' : exprT > 0 ? expr : lowHp ? 'low' : P.lock ? 'focus' : 'normal';
    (P.eyes || []).forEach((eye) => {
      eye.scaling.y = eyeScaleY * (state === 'dead' ? 0.15 : state === 'happy' ? 0.45 : state === 'focus' ? 0.8 : 1);
      eye.scaling.x = state === 'hurt' ? 1.25 : 1;
    });
    (refs.brows || []).forEach((brow, i) => {
      const s = i ? 1 : -1;
      brow.rotation.z = state === 'focus' || state === 'hurt' ? -0.45 * s : state === 'low' || state === 'dead' ? 0.4 * s : -0.12 * s;
      brow.position.y += (((state === 'happy' ? 0.06 : 0) + 0.5) - brow.position.y) * Math.min(1, dt * 8) * 0; // keep anchor
    });
    (refs.blush || []).forEach((bl) => { const s = state === 'happy' ? 1.35 : state === 'low' ? 0.6 : 1; bl.scaling.x = s; });
    // cape cloth: walk/run/roll/wind respond differently
    const roll = P.act === 'roll';
    (refs.capeSegs || []).forEach((seg, i) => {
      if (seg.isDisposed()) return;
      seg.rotation.x = (roll ? 1.1 : 0.18 + speed * 0.045) + Math.sin(t * (2.6 + speed * 0.5) - i * 0.85) * (0.1 + speed * 0.012);
      seg.rotation.y = Math.sin(t * 1.9 - i * 0.7) * 0.12;
    });
    // ember particles off the cape hem (not on low)
    emberT -= dt;
    if (quality() !== 'low' && emberT <= 0 && P.alive && G.fx && G.fx.spawn) {
      emberT = 0.22;
      const bx = P.x - Math.sin(P.facing) * 0.45, bz = P.z - Math.cos(P.facing) * 0.45;
      G.fx.spawn(bx, 0.35, bz, (Math.random() - 0.5) * 0.4, 0.7, (Math.random() - 0.5) * 0.4, 0.8, 0.16, 0.1, G.hex('#ff9a3c'), -0.4, 0);
    }
    // lantern flame teardrop flicker + sway with steps
    if (refs.flameCore && !refs.flameCore.isDisposed()) {
      const flick = 1 + Math.sin(t * 11) * 0.14 + Math.sin(t * 23.7) * 0.08;
      refs.flameCore.scaling.set(flick, flick * (lowHp ? 0.75 : 1), flick);
      refs.flameCore.rotation.z = Math.sin(P.walkPhase || t * 3) * (speed > 0.5 ? 0.22 : 0.06);
    }
    // 一二: float inertia, skirt sway, hearts when happy/hugging
    const Bd = G.buddy;
    if (Bd && Bd.body && refs.buddy) {
      if (refs.skirt && !refs.skirt.isDisposed()) {
        refs.skirt.rotation.x = Math.sin(t * 2.4) * 0.07;
        refs.skirt.rotation.z = Math.sin(t * 1.8) * 0.06;
      }
      heartT -= dt;
      const joyful = Bd.state === 'hug' || state === 'happy';
      if (quality() !== 'low' && joyful && heartT <= 0 && G.fx && G.fx.spawn) {
        heartT = 0.5;
        G.fx.spawn(Bd.x + (Math.random() - 0.5) * 0.5, 1.6, Bd.z + (Math.random() - 0.5) * 0.5, 0, 0.8, 0, 1.1, 0.22, 0.12, G.hex('#ff8fae'), -0.3, 0);
      }
    }
  };

  // elite affix aura + boss phase-2 burning look, applied at spawn/update time
  N.decorateFoe = function (f) {
    if (!f || !f.root || G.TEST || !B() || !B().MeshBuilder) return;
    const scene = G.scene, M = B().MeshBuilder;
    if (f.elite && !f._nxAura && quality() !== 'low') {
      const aura = M.CreateTorus('nxEliteAura', { diameter: (f.r || 0.6) * 2.6, thickness: 0.07, tessellation: 22 }, scene);
      const colors = { swift: '#8fd0ff', tough: '#c9a46a', blazing: '#ff7a3a', splitting: '#b48fff', vampiric: '#ff4a6a', thorned: '#7fcf6a' };
      aura.material = G.glowMat(scene, 'nx_aura_' + f.elite, G.hex(colors[f.elite] || '#ffd36b'), 1.2);
      aura.parent = f.root; aura.position.y = 0.12; aura.rotation.x = Math.PI / 2; aura.isPickable = false;
      f._nxAura = aura;
    }
    if ((f.boss || f.kind === 'bellkeeper') && f.phase >= 2 && !f._nxBurning) {
      f._nxBurning = true;
      for (let i = 0; i < 4; i++) {
        const crack = M.CreateBox('nxBossCrack', { width: 0.5, height: 0.06, depth: 0.03 }, scene);
        crack.material = G.glowMat(scene, 'nx_boss_crack', G.hex('#ff7a3a'), 1.8);
        crack.parent = f.root;
        crack.position.set((Math.random() - 0.5) * 0.8, 0.8 + i * 0.45, 0.55);
        crack.rotation.z = (Math.random() - 0.5) * 1.2;
        crack.isPickable = false;
      }
      if (G.fx && G.fx.burst) G.fx.burst(f.x, 1.6, f.z, G.hex('#ff7a3a'), { n: 36, speed: 6, up: 1.4, life: 0.9, size: 0.4 });
    }
  };
})();
