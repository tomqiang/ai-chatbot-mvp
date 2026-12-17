// 烬灯 ASHLIGHT — enemy models, AI behaviours and bosses
(function () {
  const G = window.G;
  const V3 = BABYLON.Vector3, MB = BABYLON.MeshBuilder;
  const E = (G.enemies = { list: [], effects: [], boss: null });
  let scene;

  E.init = function (sc) { scene = sc; E.list = []; E.effects = []; E.boss = null; };
  E.clear = function () {
    for (const e of E.list) disposeEnemy(e);
    for (const f of E.effects) f.dispose && f.dispose();
    E.list = []; E.effects = []; E.boss = null;
  };
  function disposeEnemy(e) { if (e.root) { e.root.getChildMeshes().forEach((m) => m.dispose()); e.root.dispose(); e.root = null; } if (e.eliteRing) { e.eliteRing.dispose(); e.eliteRing = null; } }
  E.aliveCount = () => E.list.filter((e) => e.alive).length;

  // ---------------- models ----------------
  function mats(biome, key) {
    const acc = G.hex(biome[key] || biome.accent);
    return {
      body: G.stdMat(scene, 'e_body2_' + biome.id, { diffuse: G.mixColor(G.hex(biome.wall), G.hex('#ffffff'), 0.2).scale(0.5), emissive: G.mixColor(G.hex(biome.wall), G.hex('#ffffff'), 0.2).scale(0.55), specular: new BABYLON.Color3(0.05, 0.05, 0.05) }),
      dark: G.stdMat(scene, 'e_dark2_' + biome.id, { diffuse: G.hex('#3d2f4c').scale(0.5), emissive: G.hex('#3d2f4c').scale(0.5), specular: new BABYLON.Color3(0, 0, 0) }),
      glow: G.glowMat(scene, 'e_glow_' + biome.id + key, acc, 1.6),
      metal: G.stdMat(scene, 'e_metal', { diffuse: G.hex('#6a6470'), specular: new BABYLON.Color3(0.6, 0.6, 0.6), specPower: 48 }),
      acc,
    };
  }
  function part(root, mesh, mat, list) { mesh.parent = root; mesh.material = mat; mesh.isPickable = false; list.push(mesh); return mesh; }
  // a cute face: dark dot eyes with a white shine, optional blush, little mouth and grumpy brows (they are enemies, after all)
  function cuteFace(par, P, o) {
    const eyeM = o.eyeMat || G.stdMat(scene, 'e_eye', { diffuse: G.hex('#20161c').scale(0.3), emissive: G.hex('#20161c').scale(0.8), specular: new BABYLON.Color3(0, 0, 0) });
    const shineM = G.glowMat(scene, 'e_shine', G.hex('#ffffff'), 0.9);
    const out = [];
    for (const s of [-1, 1]) {
      const e = part(par, MB.CreateSphere('fe', { diameter: o.sz, segments: 10 }, scene), eyeM, P);
      e.position.set(s * o.sp, o.y, o.z); e.scaling.set(1, 1.15, 0.5); out.push(e);
      const sh = part(par, MB.CreateSphere('fs', { diameter: o.sz * 0.34, segments: 6 }, scene), shineM, P);
      sh.position.set(s * o.sp + o.sz * 0.16, o.y + o.sz * 0.2, o.z + o.sz * 0.2);
      if (o.blush) {
        const b = part(par, MB.CreateSphere('fb', { diameter: o.sz * 1.1, segments: 8 }, scene), G.stdMat(scene, 'e_blush', { diffuse: G.hex('#ff9fb0').scale(0.3), emissive: G.hex('#ff9fb0').scale(0.8), specular: new BABYLON.Color3(0, 0, 0) }), P);
        b.position.set(s * (o.sp + o.sz * 0.85), o.y - o.sz * 0.75, o.z - o.sz * 0.12); b.scaling.set(1, 0.6, 0.25);
      }
      if (o.angry) {
        const br = part(par, MB.CreateBox('fbr', { width: o.sz * 0.9, height: o.sz * 0.18, depth: o.sz * 0.2 }, scene), eyeM, P);
        br.position.set(s * o.sp, o.y + o.sz * 0.85, o.z - o.sz * 0.05); br.rotation.z = s * 0.42;
      }
    }
    if (o.mouth) {
      const mo = part(par, MB.CreateSphere('fm', { diameter: o.sz * 0.6, segments: 8 }, scene), eyeM, P);
      mo.position.set(0, o.y - o.sz * 0.85, o.z + o.sz * 0.12); mo.scaling.set(o.mouth === 'o' ? 1 : 1.4, o.mouth === 'o' ? 1.1 : 0.45, 0.4);
      out.push(mo);
    }
    return out;
  }
  // ink outline on the bigger parts of a model (hulls are children, so they go when the model goes)
  function inkModel(P) {
    if (G.TEST) return;
    for (const m of P.slice()) {
      if (!m.getBoundingInfo || m.material && m.material.name.indexOf('_glow') >= 0) continue;
      const r = m.getBoundingInfo().boundingSphere.radius * Math.max(Math.abs(m.scaling.x), Math.abs(m.scaling.y), Math.abs(m.scaling.z));
      if (r < 0.2 || m.visibility < 1) continue;
      G.inkHull(m, '#2a1e2a', 0.04, m.getTotalVertices() === 24 ? 'scale' : null);
    }
  }
  const BUILD = {
    mite(root, m, P) {
      const b = part(root, MB.CreateSphere('mb', { diameter: 1, segments: 8 }, scene), m.body, P);
      b.scaling.set(1, 0.55, 1.25); b.position.y = 0.42;
      const legs = [];
      for (let i = 0; i < 6; i++) {
        const s = i < 3 ? 1 : -1, k = (i % 3) - 1;
        const l = part(root, MB.CreateBox('ml', { width: 0.7, height: 0.07, depth: 0.07 }, scene), m.dark, P);
        l.position.set(s * 0.5, 0.25, k * 0.32); l.rotation.z = s * 0.6; legs.push(l);
      }
      for (let i = 0; i < 3; i++) {
        const c = part(root, MB.CreateCylinder('mc', { diameterTop: 0, diameterBottom: 0.18, height: 0.4, tessellation: 4 }, scene), m.glow, P);
        c.position.set((i - 1) * 0.16, 0.75, -0.1 - i * 0.1); c.rotation.x = -0.4;
      }
      cuteFace(root, P, { y: 0.5, z: 0.58, sp: 0.17, sz: 0.17, blush: true, angry: true });
      return (e, dt) => { const t = e.anim; legs.forEach((l, i) => (l.position.y = 0.25 + Math.sin(t * 22 + i * 1.7) * 0.07 * e.moving)); b.position.y = 0.42 + Math.abs(Math.sin(t * 22)) * 0.04 * e.moving; };
    },
    shade(root, m, P) {
      const body = part(root, MB.CreateCylinder('sb', { diameterTop: 0.3, diameterBottom: 0.95, height: 1.5, tessellation: 7 }, scene), m.dark, P);
      body.position.y = 0.95;
      const head = part(root, MB.CreateSphere('sh', { diameter: 0.55, segments: 8 }, scene), m.dark, P);
      head.position.y = 1.85; head.scaling.set(0.9, 1.15, 1);
      const sf = new BABYLON.TransformNode('sface', scene); sf.parent = head;
      cuteFace(sf, P, { y: 0.02, z: 0.24, sp: 0.1, sz: 0.13, eyeMat: m.glow, angry: true });
      const arms = [];
      for (const s of [-1, 1]) {
        const piv = new BABYLON.TransformNode('sap', scene); piv.parent = root; piv.position.set(s * 0.42, 1.35, 0);
        const a = MB.CreateBox('sa', { width: 0.08, height: 0.08, depth: 1.3 }, scene); a.parent = piv; a.material = m.glow; a.position.z = 0.6; a.isPickable = false; P.push(a);
        arms.push({ piv, s });
      }
      return (e, dt) => {
        const t = e.anim;
        body.position.y = 0.95 + Math.sin(t * 3) * 0.06;
        head.position.y = 1.85 + Math.sin(t * 3) * 0.06;
        for (const a of arms) {
          const wind = e.state === 'windup' ? 1 : 0, strike = e.state === 'attack' ? 1 : 0;
          a.piv.rotation.x = G.damp(a.piv.rotation.x, wind ? -1.2 : strike ? 0.6 : 0.3 + Math.sin(t * 4 + a.s) * 0.15, 14, dt);
          a.piv.rotation.y = G.damp(a.piv.rotation.y, a.s * (wind ? 0.9 : strike ? -0.3 : 0.25), 14, dt);
        }
      };
    },
    spitter(root, m, P) {
      const b = part(root, MB.CreateSphere('pb', { diameter: 1.1, segments: 8 }, scene), m.body, P);
      b.position.y = 0.85; b.scaling.set(1, 0.85, 1);
      const neck = part(root, MB.CreateCylinder('pn', { diameterTop: 0.5, diameterBottom: 0.3, height: 0.5, tessellation: 8 }, scene), m.dark, P);
      neck.position.set(0, 1.3, 0.2); neck.rotation.x = 0.6;
      const mouth = part(root, MB.CreateSphere('pm', { diameter: 0.42, segments: 6 }, scene), m.glow, P);
      mouth.position.set(0, 1.45, 0.42);
      cuteFace(root, P, { y: 1.02, z: 0.5, sp: 0.2, sz: 0.17, blush: true, angry: true });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const l = part(root, MB.CreateCylinder('pl', { diameter: 0.12, height: 0.9, tessellation: 5 }, scene), m.dark, P);
        l.position.set(Math.sin(a) * 0.45, 0.35, Math.cos(a) * 0.45); l.rotation.set(Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5);
      }
      return (e) => {
        const t = e.anim, w = e.state === 'windup' ? Math.min(1, e.t0 / 0.5) : 0;
        mouth.scaling.setAll(1 + w * 0.6 + Math.sin(t * 6) * 0.05);
        b.scaling.set(1 + w * 0.15, 0.85 - w * 0.1, 1 + w * 0.15);
      };
    },
    bomber(root, m, P) {
      const bombC = G.mixColor(m.acc, G.hex('#ffffff'), 0.25);
      const b = part(root, MB.CreateSphere('bb', { diameter: 1.4, segments: 16 }, scene), G.stdMat(scene, 'e_bomb_' + bombC.toHexString(), { diffuse: bombC.scale(0.45), emissive: bombC.scale(0.6), specular: new BABYLON.Color3(0, 0, 0) }), P);
      b.position.y = 0.95;
      const fuse = part(b, MB.CreateCylinder('bfz', { diameter: 0.1, height: 0.35, tessellation: 6 }, scene), m.dark, P); fuse.position.set(0, 0.78, 0); fuse.rotation.z = 0.3;
      const spark = part(b, MB.CreateSphere('bsp', { diameter: 0.2, segments: 6 }, scene), m.glow, P); spark.position.set(-0.06, 0.96, 0);
      const core = part(root, MB.CreateSphere('bc', { diameter: 1.2, segments: 8 }, scene), m.glow, P);
      core.position.y = 0.95;
      for (let i = 0; i < 4; i++) {
        const l = part(root, MB.CreateCylinder('bl', { diameter: 0.14, height: 0.5, tessellation: 5 }, scene), m.dark, P);
        const a = (i / 4) * Math.PI * 2 + 0.78; l.position.set(Math.sin(a) * 0.4, 0.2, Math.cos(a) * 0.4);
      }
      cuteFace(b, P, { y: 0.08, z: 0.66, sp: 0.2, sz: 0.2, blush: true, mouth: 'o' });
      return (e) => {
        const fuse = e.state === 'fuse' ? e.t0 : 0;
        const pulse = 1 + Math.sin(e.anim * (fuse ? 30 : 5)) * (fuse ? 0.12 : 0.04);
        b.scaling.setAll(pulse * (1 + fuse * 0.3)); core.scaling.setAll(pulse * 0.95 * (1 + fuse * 0.3));
        b.position.y = core.position.y = 0.95 + Math.abs(Math.sin(e.anim * 10)) * 0.1 * e.moving;
      };
    },
    brute(root, m, P) {
      const torso = part(root, MB.CreateBox('gt', { width: 1.7, height: 1.4, depth: 1.1 }, scene), m.body, P);
      torso.position.y = 1.75; torso.rotation.x = 0.15;
      const hips = part(root, MB.CreateBox('gh', { width: 1.2, height: 0.6, depth: 0.8 }, scene), m.body, P);
      hips.position.y = 0.9;
      const head = part(root, MB.CreateSphere('ghd', { diameter: 0.8, segments: 12 }, scene), m.body, P);
      head.position.set(0, 2.62, 0.3); head.scaling.set(1, 0.85, 0.9);
      cuteFace(root, P, { y: 2.66, z: 0.67, sp: 0.15, sz: 0.15, angry: true, mouth: 'line' });
      const core = part(root, MB.CreateSphere('gc', { diameter: 0.5, segments: 6 }, scene), m.glow, P);
      core.position.set(0, 1.8, 0.56);
      for (const s of [-1, 1]) { const l = part(root, MB.CreateBox('gl', { width: 0.45, height: 0.9, depth: 0.5 }, scene), m.dark, P); l.position.set(s * 0.4, 0.45, 0); }
      const arms = [];
      for (const s of [-1, 1]) {
        const piv = new BABYLON.TransformNode('gap', scene); piv.parent = root; piv.position.set(s * 1.05, 2.2, 0);
        const a = MB.CreateBox('ga', { width: 0.55, height: 1.6, depth: 0.6 }, scene); a.parent = piv; a.position.y = -0.8; a.material = m.body; a.isPickable = false; P.push(a);
        const f = MB.CreateBox('gf', { width: 0.75, height: 0.6, depth: 0.75 }, scene); f.parent = piv; f.position.y = -1.7; f.material = m.dark; f.isPickable = false; P.push(f);
        arms.push(piv);
      }
      return (e, dt) => {
        const lift = e.state === 'windup' ? -2.6 : e.state === 'attack' ? 0.4 : Math.sin(e.anim * 4) * 0.2 * e.moving;
        for (const a of arms) a.rotation.x = G.damp(a.rotation.x, lift, e.state === 'attack' ? 30 : 8, dt);
        core.scaling.setAll(1 + Math.sin(e.anim * 3) * 0.1);
      };
    },
    wisp(root, m, P) {
      const b = part(root, MB.CreatePolyhedron('wb', { type: 1, size: 0.55 }, scene), m.dark, P);
      b.position.y = 1.7; b.scaling.y = 1.5;
      const c = part(root, MB.CreatePolyhedron('wc', { type: 1, size: 0.3 }, scene), m.glow, P);
      c.position.y = 1.7;
      const shards = [];
      for (let i = 0; i < 3; i++) { const s = part(root, MB.CreateCylinder('ws', { diameterTop: 0, diameterBottom: 0.2, height: 0.5, tessellation: 4 }, scene), m.glow, P); shards.push(s); }
      return (e) => {
        const t = e.anim;
        b.position.y = c.position.y = 1.7 + Math.sin(t * 2.5) * 0.2;
        b.rotation.y = t * 1.5; c.rotation.y = -t * 3;
        shards.forEach((s, i) => { const a = t * (e.state === 'windup' ? 7 : 2.2) + (i / 3) * 6.28; s.position.set(Math.sin(a) * 0.95, 1.7 + Math.cos(t * 3 + i) * 0.3, Math.cos(a) * 0.95); });
      };
    },
    shield(root, m, P) {
      const body = part(root, MB.CreateCylinder('kb', { diameterTop: 0.7, diameterBottom: 0.95, height: 1.5, tessellation: 8 }, scene), m.body, P);
      body.position.y = 0.95;
      const head = part(root, MB.CreateCylinder('kh', { diameter: 0.55, height: 0.6, tessellation: 8 }, scene), m.metal, P);
      head.position.y = 2.0;
      const visor = part(root, MB.CreateBox('kv', { width: 0.4, height: 0.06, depth: 0.05 }, scene), m.glow, P);
      visor.position.set(0, 2.05, 0.28);
      const sh = part(root, MB.CreateBox('ks', { width: 1.5, height: 1.8, depth: 0.14 }, scene), m.metal, P);
      sh.position.set(0, 1.1, 0.75);
      const emb = part(root, MB.CreateCylinder('kse', { diameter: 0.5, height: 0.05, tessellation: 6 }, scene), m.glow, P);
      emb.rotation.x = Math.PI / 2; emb.position.set(0, 1.2, 0.84);
      const spear = part(root, MB.CreateBox('kp', { width: 0.08, height: 0.08, depth: 2.4 }, scene), m.metal, P);
      spear.position.set(0.65, 1.3, 0.5);
      return (e, dt) => {
        const thrust = e.state === 'attack' ? 1.1 : e.state === 'windup' ? -0.4 : 0;
        spear.position.z = G.damp(spear.position.z, 0.5 + thrust, 18, dt);
        sh.rotation.y = e.state === 'stagger' ? 0.8 : 0;
        sh.position.x = e.state === 'stagger' ? -0.6 : 0;
      };
    },
  };

  // ---------------- spawning ----------------
  E.spawn = function (type, x, z, o) {
    o = o || {};
    const def = G.ENEMIES[type];
    const L = G.world.level, B = L.biome;
    const floor = G.game.floor || 1;
    const hpMul = (1 + 0.3 * (floor - 1)) * (G.game.difficultyHp || 1);
    const dmgMul = 1 + 0.12 * (floor - 1);
    const e = {
      def, type, x, z, r: def.r, hp: def.hp * hpMul, maxHp: def.hp * hpMul, dmg: def.dmg * dmgMul, speed: def.speed,
      kx: 0, kz: 0, facing: 0, state: 'chase', t: 0, t0: 0, cd: 1 + Math.random(), anim: Math.random() * 10, moving: 0,
      alive: true, spawning: 0.9, hitFlash: 0, elite: null, armor: 0, poise: def.hp * hpMul * 0.35, maxPoise: def.hp * hpMul * 0.35,
      strafe: Math.random() < 0.5 ? 1 : -1, burnT: 0, roomId: o.roomId,
    };
    if (o.elite) {
      const mod = o.elite === true ? G.rng.pick(G.ELITE_MODS) : G.ELITE_MODS.find((q) => q.id === o.elite);
      e.elite = mod;
      e.hp = e.maxHp = e.maxHp * 2.6; e.r *= 1.25; e.dmg *= 1.25;
      if (mod.id === 'swift') e.speed *= 1.45;
      if (mod.id === 'tough') { e.armor = 0.35; e.hp = e.maxHp = e.maxHp * 1.3; }
      e.poise = e.maxPoise = e.maxHp * 0.5;
    }
    const root = new BABYLON.TransformNode('enemy_' + type, scene);
    root.position.set(x, -2, z);
    const P = [];
    e.anim_fn = BUILD[type](root, mats(B, def.glow), P);
    e.root = root; e.parts = P;
    inkModel(P);
    e.baseScale = o.elite ? 1.25 : 1;
    root.scaling.setAll(e.baseScale);
    if (G.renderer && G.renderer.shadow) for (const m of P) G.renderer.shadow.addShadowCaster(m);
    if (e.elite) {
      const ring = MB.CreateTorus('eliteRing', { diameter: e.r * 2.6, thickness: 0.1, tessellation: 32 }, scene);
      ring.material = G.glowMat(scene, 'elite_' + e.elite.id, G.hex(e.elite.color), 1.6);
      ring.isPickable = false; ring.position.set(x, 0.08, z);
      e.eliteRing = ring;
    }
    G.fx.telegraph({ x, z, r: e.r + 0.6, time: 0.9, color: G.hex(e.elite ? e.elite.color : B.accent) });
    E.list.push(e);
    return e;
  };

  // ---------------- death ----------------
  E.kill = function (e, o) {
    if (!e.alive) return;
    e.alive = false; e.hp = 0;
    const B = G.world.level.biome;
    const col = G.hex(B[e.def.glow] || B.accent);
    G.fx.burst(e.x, (e.def.h || 1.4) * 0.5, e.z, col, { n: e.boss ? 120 : 26, speed: e.boss ? 14 : 8, up: 0.8, life: e.boss ? 1.4 : 0.7, size: e.boss ? 0.8 : 0.45 });
    G.fx.burst(e.x, 0.5, e.z, G.hex('#2a2228'), { n: 10, speed: 5, up: 1, life: 0.6, size: 0.4, grav: 14 });
    G.audio.play(e.boss ? 'boom' : 'die', e.boss ? 2 : 1);
    G.game.runStats.kills++;
    G.combat.dropEmbers(e.x, e.z, e.boss ? 80 : (e.def.embers + (e.elite ? 6 : 0)) * (G.rng.chance(0.5) ? 1 : 2));
    if (!e.boss && G.rng.chance(e.elite ? 0.5 : 0.05)) G.combat.dropHeart(e.x, e.z, 12);
    if (e.type === 'bomber') explode(e, true);
    if (e.elite && e.elite.id === 'splitting' && !e.boss) {
      for (let k = 0; k < 3; k++) { const m = E.spawn('mite', e.x + (Math.random() - 0.5) * 2, e.z + (Math.random() - 0.5) * 2, { roomId: e.roomId }); m.spawning = 0.15; }
    }
    if (e.elite && e.elite.id === 'blazing') G.combat.addHazard(e.x, e.z, 2.6, 4, 'fire', 10, 'enemy');
    G.combat.onKill(e, o);
    G.emit('enemyKilled', e);
    if (e.boss) G.emit('bossKilled', e);
    disposeEnemy(e);
  };

  function explode(e, dead) {
    const R = 3.2;
    G.fx.ring(e.x, e.z, 0.4, R, 0.35, G.hex('#ff7a2a'), 1);
    G.fx.burst(e.x, 1, e.z, G.hex('#ffb040'), { n: 40, speed: 11, up: 0.6, life: 0.6, size: 0.6, mix: G.hex('#ff3a1a') });
    G.fx.flashAt(e.x, e.z, G.hex('#ff8a3a'), 3);
    G.fx.shake(0.3); G.audio.play('boom');
    const P = G.player;
    if (P.alive && G.dist(e.x, e.z, P.x, P.z) < R + P.r) P.hurt(e.dmg, e.x, e.z, { knock: 14 });
    for (const t of E.list) if (t !== e && t.alive && !t.spawning && G.dist(e.x, e.z, t.x, t.z) < R + t.r) G.combat.damageEnemy(t, e.dmg * 1.5, { src: 'blast', raw: true, noProc: true, kx: Math.sin(G.angTo(e.x, e.z, t.x, t.z)), kz: Math.cos(G.angTo(e.x, e.z, t.x, t.z)), knock: 10 });
    if (!dead) E.kill(e, { src: 'self' });
  }

  // ---------------- update ----------------
  E.update = function (dt, L) {
    const P = G.player;
    // separation
    const list = E.list;
    for (let i = 0; i < list.length; i++) {
      const a = list[i]; if (!a.alive || a.spawning) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]; if (!b.alive || b.spawning) continue;
        const dx = b.x - a.x, dz = b.z - a.z, rr = a.r + b.r;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-6) {
          const d = Math.sqrt(d2), push = (rr - d) * 0.5;
          const ma = a.boss ? 0 : 1 / a.def.mass, mb = b.boss ? 0 : 1 / b.def.mass, tot = ma + mb || 1;
          a.x -= (dx / d) * push * (ma / tot) * 2; a.z -= (dz / d) * push * (ma / tot) * 2;
          b.x += (dx / d) * push * (mb / tot) * 2; b.z += (dz / d) * push * (mb / tot) * 2;
        }
      }
    }
    for (const e of list) {
      if (!e.alive) continue;
      e.anim += dt;
      if (e.spawning > 0) {
        e.spawning -= dt;
        const k = 1 - Math.max(0, e.spawning) / 0.9;
        e.root.position.set(e.x, -2.4 * (1 - G.easeOut(k)), e.z);
        if (e.spawning <= 0) { e.spawning = 0; G.fx.burst(e.x, 0.3, e.z, G.hex('#8a7a70'), { n: 8, speed: 4, up: 0.8, life: 0.4, size: 0.4 }); }
        continue;
      }
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.moving = 0;
      if (e.boss) BOSS_AI[e.type](e, dt, L, P); else AI[e.def.ai](e, dt, L, P);
      if (!e.alive || !e.root) continue;
      // knockback
      if (Math.abs(e.kx) + Math.abs(e.kz) > 0.05) {
        G.world.move(L, e, e.kx * dt, e.kz * dt);
        const k = Math.exp(-9 * dt); e.kx *= k; e.kz *= k;
      }
      // keep out of walls even after separation pushes
      G.world.move(L, e, 0, 0);
      // model
      const fly = e.def.fly ? 0.4 + Math.sin(e.anim * 2) * 0.15 : 0;
      e.root.position.set(e.x, fly, e.z);
      e.root.rotation.y = e.facing;
      if (e.anim_fn) e.anim_fn(e, dt);
      if (e.baseScale) { // squash when hit, stretch back
        const k = Math.min(1, e.hitFlash / 0.12), bs = e.baseScale;
        e.root.scaling.set(bs * (1 + 0.14 * k), bs * (1 - 0.18 * k), bs * (1 + 0.14 * k));
      }
      const flash = e.hitFlash > 0;
      if (flash !== e._flashing) {
        e._flashing = flash;
        for (const m of e.parts) { m.renderOverlay = flash; m.overlayColor = BABYLON.Color3.White(); m.overlayAlpha = 0.75; }
      }
      if (e.eliteRing) { e.eliteRing.position.set(e.x, 0.08, e.z); e.eliteRing.rotation.y += dt * 2; }
      if (e.elite && e.elite.id === 'blazing' && e.moving) { e.trailT = (e.trailT || 0) - dt; if (e.trailT <= 0) { e.trailT = 0.5; G.combat.addHazard(e.x, e.z, 1.2, 2.5, 'fire', 6, 'enemy'); } }
    }
    for (let i = list.length - 1; i >= 0; i--) if (!list[i].alive && !list[i].root) list.splice(i, 1);
    // effects (shockwaves, beams, black holes...)
    for (const f of E.effects) f.update(dt);
    for (let i = E.effects.length - 1; i >= 0; i--) if (f_dead(E.effects[i])) { E.effects[i].dispose && E.effects[i].dispose(); E.effects.splice(i, 1); }
  };
  const f_dead = (f) => f.dead;

  // movement helpers
  function steer(e, L, P, tx, tz, speed, dt, away) {
    let dx, dz;
    const los = G.world.los(L, e.x, e.z, tx, tz);
    if (away) {
      const a = Math.atan2(e.x - tx, e.z - tz); dx = Math.sin(a); dz = Math.cos(a);
    } else if (los) {
      const d = G.dist(e.x, e.z, tx, tz) || 1; dx = (tx - e.x) / d; dz = (tz - e.z) / d;
    } else {
      const f = G.world.flowDir(L, e.x, e.z);
      if (!f) return;
      dx = f.x; dz = f.z;
    }
    const blocked = G.world.move(L, e, dx * speed * dt, dz * speed * dt);
    if (blocked && away) { e.strafe *= -1; }
    e.moving = 1;
    e.facing += G.angDiff(e.facing, Math.atan2(dx, dz)) * Math.min(1, dt * 10);
  }
  function face(e, x, z, rate, dt) { e.facing += G.clamp(G.angDiff(e.facing, G.angTo(e.x, e.z, x, z)), -rate * dt, rate * dt); }
  const spd = (e) => e.speed * (e.state === 'stagger' ? 0 : 1);
  function meleeHit(e, range, arc, dmg, knock) {
    const P = G.player;
    if (!P.alive) return;
    const d = G.dist(e.x, e.z, P.x, P.z);
    if (d > range + P.r) return;
    if (Math.abs(G.angDiff(e.facing, G.angTo(e.x, e.z, P.x, P.z))) > arc / 2 && d > e.r + P.r + 0.3) return;
    P.hurt(dmg, e.x, e.z, { knock: knock || 8, melee: true, source: e });
  }
  function enemyShot(e, a, speed, o) {
    G.combat.shot(Object.assign({ x: e.x + Math.sin(a) * e.r, z: e.z + Math.cos(a) * e.r, y: 1.3, vx: Math.sin(a) * speed, vz: Math.cos(a) * speed, r: 0.38, dmg: e.dmg, owner: 'enemy', life: 3.5, color: G.world.level.biome.accent2, size: 0.55 }, o || {}));
  }

  const AI = {
    swarm(e, dt, L, P) {
      const d = G.dist(e.x, e.z, P.x, P.z);
      e.t -= dt;
      if (e.state === 'stagger') { if (e.t <= 0) e.state = 'chase'; return; }
      if (e.state === 'chase') {
        const zig = Math.sin(e.anim * 5) * 1.2 * e.strafe;
        const a = G.angTo(e.x, e.z, P.x, P.z) + Math.PI / 2;
        steer(e, L, P, P.x + Math.sin(a) * zig, P.z + Math.cos(a) * zig, spd(e), dt);
        if (d < 1.6 + e.r && P.alive) { e.state = 'windup'; e.t = 0.28; }
      } else if (e.state === 'windup') {
        face(e, P.x, P.z, 10, dt);
        if (e.t <= 0) { e.state = 'attack'; e.t = 0.12; const a = e.facing; e.kx += Math.sin(a) * 9; e.kz += Math.cos(a) * 9; }
      } else if (e.state === 'attack') {
        if (!e.hitDone) { meleeHit(e, 1.5, 1.6, e.dmg, 6); e.hitDone = true; }
        if (e.t <= 0) { e.state = 'recover'; e.t = 0.55; e.hitDone = false; }
      } else if (e.state === 'recover') { if (e.t <= 0) e.state = 'chase'; }
    },
    lunge(e, dt, L, P) {
      const d = G.dist(e.x, e.z, P.x, P.z);
      e.t -= dt; e.cd -= dt;
      if (e.state === 'stagger') { if (e.t <= 0) e.state = 'chase'; return; }
      if (e.state === 'chase') {
        if (d > 4.5 || e.cd > 0) steer(e, L, P, P.x, P.z, spd(e) * (d < 4.5 ? 0.4 : 1), dt);
        else face(e, P.x, P.z, 8, dt);
        if (d < 6 && e.cd <= 0 && P.alive && G.world.los(L, e.x, e.z, P.x, P.z)) {
          e.state = 'windup'; e.t = e.elite && e.elite.id === 'swift' ? 0.4 : 0.6;
          e.tele = G.fx.telegraph({ type: 'line', x: e.x, z: e.z, w: 1.4, len: 8, angle: e.facing, time: e.t, color: G.hex('#ff4a3a') });
        }
      } else if (e.state === 'windup') {
        face(e, P.x, P.z, 4, dt);
        if (e.tele) { e.tele.root.position.set(e.x, 0.04, e.z); e.tele.root.rotation.y = e.facing; }
        if (e.t <= 0) { e.state = 'attack'; e.t = 0.3; e.hitDone = false; G.audio.play('swing', 0.8); }
      } else if (e.state === 'attack') {
        G.world.move(L, e, Math.sin(e.facing) * 22 * dt, Math.cos(e.facing) * 22 * dt);
        if (Math.random() < 0.6) G.fx.spawn(e.x, 1.2, e.z, 0, 0.3, 0, 0.3, 1.1, 0.2, G.hex(G.world.level.biome.accent), 0, 0);
        if (!e.hitDone && d < e.r + P.r + 0.9) { e.hitDone = true; meleeHit(e, 2, 3, e.dmg, 10); }
        if (e.t <= 0) { e.state = 'recover'; e.t = 0.8; e.cd = 1.4 + Math.random(); }
      } else if (e.state === 'recover') { if (e.t <= 0) e.state = 'chase'; }
    },
    ranged(e, dt, L, P) {
      const d = G.dist(e.x, e.z, P.x, P.z);
      e.t -= dt; e.cd -= dt; e.t0 += dt;
      if (e.state === 'stagger') { if (e.t <= 0) e.state = 'chase'; return; }
      if (e.state === 'chase') {
        const los = G.world.los(L, e.x, e.z, P.x, P.z);
        if (d < 5.5) steer(e, L, P, P.x, P.z, spd(e) * 0.9, dt, true);
        else if (d > 11 || !los) steer(e, L, P, P.x, P.z, spd(e), dt);
        else {
          const a = G.angTo(P.x, P.z, e.x, e.z) + e.strafe * 0.6 * dt;
          const tx = P.x + Math.sin(a) * d, tz = P.z + Math.cos(a) * d;
          if (G.world.move(L, e, (tx - e.x) * 1.5 * dt * spd(e), (tz - e.z) * 1.5 * dt * spd(e))) e.strafe *= -1;
          e.moving = 0.5; face(e, P.x, P.z, 8, dt);
        }
        if (e.cd <= 0 && los && d < 14 && P.alive) { e.state = 'windup'; e.t = 0.55; e.t0 = 0; }
      } else if (e.state === 'windup') {
        face(e, P.x, P.z, 10, dt);
        if (e.t <= 0) {
          const a = G.angTo(e.x, e.z, P.x, P.z);
          const n = (G.game.floor >= 4 ? 3 : 1) + (e.elite ? 2 : 0);
          for (let k = 0; k < n; k++) enemyShot(e, a + (k - (n - 1) / 2) * 0.2, 11);
          G.audio.play('enemyShot');
          e.state = 'recover'; e.t = 0.4; e.cd = 2 + Math.random() * 0.8;
        }
      } else if (e.state === 'recover') { if (e.t <= 0) e.state = 'chase'; }
    },
    bomber(e, dt, L, P) {
      const d = G.dist(e.x, e.z, P.x, P.z);
      e.t -= dt;
      if (e.state === 'stagger') { if (e.t <= 0) e.state = 'chase'; return; }
      if (e.state === 'chase') {
        steer(e, L, P, P.x, P.z, spd(e), dt);
        if (d < 2.2 && P.alive) {
          e.state = 'fuse'; e.t = 0.75; e.t0 = 0;
          G.fx.telegraph({ x: e.x, z: e.z, r: 3.2, time: 0.75, color: G.hex('#ff5a2a'), follow: () => e });
          G.audio.play('telegraph');
        }
      } else if (e.state === 'fuse') {
        e.t0 = Math.min(1, e.t0 + dt / 0.75);
        steer(e, L, P, P.x, P.z, spd(e) * 0.35, dt);
        if (e.t <= 0) explode(e, false);
      }
    },
    brute(e, dt, L, P) {
      const d = G.dist(e.x, e.z, P.x, P.z);
      e.t -= dt; e.cd -= dt;
      if (e.state === 'stagger') { if (e.t <= 0) e.state = 'chase'; return; }
      if (e.state === 'chase') {
        steer(e, L, P, P.x, P.z, spd(e), dt);
        if (d < 3.4 && e.cd <= 0 && P.alive) {
          e.state = 'windup'; e.t = 0.95;
          const fx = e.x + Math.sin(e.facing) * 1.6, fz = e.z + Math.cos(e.facing) * 1.6;
          e.slamX = fx; e.slamZ = fz;
          G.fx.telegraph({ x: fx, z: fz, r: 3.2, time: 0.95, color: G.hex('#ff4a2a') });
          G.audio.play('telegraph');
        }
      } else if (e.state === 'windup') {
        if (e.t <= 0) {
          e.state = 'attack'; e.t = 0.3;
          G.fx.ring(e.slamX, e.slamZ, 0.5, 3.6, 0.4, G.hex(G.world.level.biome.accent), 1);
          G.fx.burst(e.slamX, 0.3, e.slamZ, G.hex('#9a8a80'), { n: 24, speed: 8, up: 0.8, life: 0.6, size: 0.45 });
          G.fx.shake(0.35); G.audio.play('boom', 0.5);
          if (P.alive && G.dist(e.slamX, e.slamZ, P.x, P.z) < 3.2 + P.r) P.hurt(e.dmg, e.slamX, e.slamZ, { knock: 14, melee: true, source: e });
        }
      } else if (e.state === 'attack') {
        if (e.t <= 0) { e.state = 'recover'; e.t = 1.1; e.cd = 1.2; }
      } else if (e.state === 'recover') { if (e.t <= 0) e.state = 'chase'; }
    },
    caster(e, dt, L, P) {
      const d = G.dist(e.x, e.z, P.x, P.z);
      e.t -= dt; e.cd -= dt;
      if (e.state === 'stagger') { if (e.t <= 0) e.state = 'chase'; return; }
      if (e.state === 'chase') {
        if (d < 6) steer(e, L, P, P.x, P.z, spd(e), dt, true);
        else if (d > 12) steer(e, L, P, P.x, P.z, spd(e), dt);
        else face(e, P.x, P.z, 6, dt);
        if (e.cd <= 0 && P.alive) {
          if (Math.random() < 0.35 || d < 4) {
            e.state = 'blink'; e.t = 0.35;
            G.fx.burst(e.x, 1.6, e.z, G.hex(G.world.level.biome.accent2), { n: 16, speed: 5, up: 0.3, life: 0.4, size: 0.4, grav: 0 });
          } else { e.state = 'windup'; e.t = 0.75; G.audio.play('telegraph'); }
        }
      } else if (e.state === 'blink') {
        if (e.t <= 0) {
          const room = G.world.level.rooms[e.roomId];
          if (room) { const p = G.world.randomPointInRoom(L, room, G.rng, P.x, P.z, 7); e.x = p.x; e.z = p.z; }
          G.fx.burst(e.x, 1.6, e.z, G.hex(G.world.level.biome.accent2), { n: 16, speed: 5, up: 0.3, life: 0.4, size: 0.4, grav: 0 });
          e.state = 'chase'; e.cd = 0.6;
        }
      } else if (e.state === 'windup') {
        face(e, P.x, P.z, 8, dt);
        if (e.t <= 0) {
          const a = G.angTo(e.x, e.z, P.x, P.z);
          const n = e.elite ? 7 : 5;
          for (let k = 0; k < n; k++) enemyShot(e, a + (k - (n - 1) / 2) * 0.28, 7.5, { homing: 0.6, size: 0.5 });
          G.audio.play('enemyShot');
          e.state = 'chase'; e.cd = 2.6 + Math.random();
        }
      }
    },
    shield(e, dt, L, P) {
      const d = G.dist(e.x, e.z, P.x, P.z);
      e.t -= dt; e.cd -= dt;
      if (e.state === 'stagger') { if (e.t <= 0) e.state = 'chase'; return; }
      if (e.state === 'chase') {
        if (d > 2.4) {
          const los = G.world.los(L, e.x, e.z, P.x, P.z);
          const f = los ? null : G.world.flowDir(L, e.x, e.z);
          const a = f ? Math.atan2(f.x, f.z) : G.angTo(e.x, e.z, P.x, P.z);
          G.world.move(L, e, Math.sin(a) * spd(e) * dt, Math.cos(a) * spd(e) * dt); e.moving = 1;
        }
        face(e, P.x, P.z, 2.2, dt);
        if (d < 3 && e.cd <= 0 && P.alive) { e.state = 'windup'; e.t = 0.5; }
      } else if (e.state === 'windup') {
        face(e, P.x, P.z, 1.5, dt);
        if (e.t <= 0) { e.state = 'attack'; e.t = 0.25; meleeHit(e, 3.2, 0.8, e.dmg, 10); G.audio.play('swing', 0.7); }
      } else if (e.state === 'attack') {
        if (e.t <= 0) { e.state = 'recover'; e.t = 0.8; e.cd = 1.2; }
      } else if (e.state === 'recover') { face(e, P.x, P.z, 1.2, dt); if (e.t <= 0) e.state = 'chase'; }
    },
  };

  // ====================================================================== bosses
  function bossBody(type, root, m, P) {
    if (type === 'colossus') {
      const torso = part(root, MB.CreateBox('ct', { width: 3.2, height: 2.6, depth: 2.2 }, scene), m.body, P); torso.position.y = 3.4; torso.rotation.x = 0.12;
      const crack = part(root, MB.CreateBox('cc', { width: 2.4, height: 0.2, depth: 2.3 }, scene), m.glow, P); crack.position.y = 3.6;
      const core = part(root, MB.CreateSphere('ccore', { diameter: 1.1, segments: 8 }, scene), m.glow, P); core.position.set(0, 3.4, 1.05);
      const head = part(root, MB.CreateBox('ch', { width: 1.1, height: 0.9, depth: 1.0 }, scene), m.dark, P); head.position.set(0, 5.0, 0.6);
      const eye = part(root, MB.CreateBox('ce', { width: 0.8, height: 0.12, depth: 0.05 }, scene), m.glow, P); eye.position.set(0, 5.05, 1.12);
      const hips = part(root, MB.CreateBox('chp', { width: 2.2, height: 1, depth: 1.5 }, scene), m.body, P); hips.position.y = 1.8;
      for (const s of [-1, 1]) { const l = part(root, MB.CreateBox('cl', { width: 0.9, height: 1.6, depth: 1 }, scene), m.dark, P); l.position.set(s * 0.75, 0.8, 0); }
      for (let i = 0; i < 5; i++) { const sp = part(root, MB.CreateCylinder('csp', { diameterTop: 0, diameterBottom: 0.5, height: 1.2, tessellation: 5 }, scene), m.glow, P); sp.position.set((i - 2) * 0.6, 4.9 - Math.abs(i - 2) * 0.25, -0.6); sp.rotation.x = -0.5; }
      const arms = [];
      for (const s of [-1, 1]) {
        const piv = new BABYLON.TransformNode('cap', scene); piv.parent = root; piv.position.set(s * 2.0, 4.2, 0.1);
        const a = MB.CreateBox('ca', { width: 1, height: 2.6, depth: 1.1 }, scene); a.parent = piv; a.position.y = -1.3; a.material = m.body; a.isPickable = false; P.push(a);
        const f = MB.CreateBox('cf', { width: 1.4, height: 1.2, depth: 1.4 }, scene); f.parent = piv; f.position.y = -2.9; f.material = m.dark; f.isPickable = false; P.push(f);
        const g = MB.CreateBox('cg', { width: 1.45, height: 0.15, depth: 1.45 }, scene); g.parent = piv; g.position.y = -2.5; g.material = m.glow; g.isPickable = false; P.push(g);
        arms.push(piv);
      }
      return (e, dt) => {
        const raise = e.state === 'slamWind' ? -2.8 : e.state === 'slam' ? 0.5 : e.state === 'charge' ? -1.2 : e.state === 'rainWind' ? -3.1 : Math.sin(e.anim * 2.4) * 0.25 * e.moving;
        arms.forEach((a, i) => (a.rotation.x = G.damp(a.rotation.x, raise + (e.state === 'rainWind' ? Math.sin(e.anim * 12 + i * 3) * 0.2 : 0), e.state === 'slam' ? 30 : 7, dt)));
        core.scaling.setAll(1 + Math.sin(e.anim * (e.phase > 1 ? 9 : 4)) * 0.12);
        root.position.y = e.state === 'stunned' ? -0.4 : 0;
      };
    }
    if (type === 'matriarch') {
      const body = part(root, MB.CreateSphere('qb', { diameter: 1.6, segments: 10 }, scene), m.dark, P); body.position.y = 2.6; body.scaling.set(0.9, 1.4, 0.9);
      const head = part(root, MB.CreateSphere('qh', { diameter: 0.9, segments: 8 }, scene), m.dark, P); head.position.set(0, 3.9, 0.15);
      const crown = [];
      for (let i = 0; i < 5; i++) { const c = part(root, MB.CreateCylinder('qc', { diameterTop: 0, diameterBottom: 0.18, height: 0.8, tessellation: 4 }, scene), m.glow, P); const a = (i - 2) * 0.35; c.position.set(Math.sin(a) * 0.4, 4.5, Math.cos(a) * 0.1); c.rotation.z = -a; crown.push(c); }
      for (const s of [-1, 1]) { const e2 = part(root, MB.CreateSphere('qe', { diameter: 0.16, segments: 4 }, scene), m.glow, P); e2.position.set(s * 0.2, 3.95, 0.55); }
      const wings = [];
      for (const s of [-1, 1]) for (const lo of [0, 1]) {
        const piv = new BABYLON.TransformNode('qwp', scene); piv.parent = root; piv.position.set(s * 0.4, lo ? 2.2 : 3.0, -0.2);
        const w = MB.CreateDisc('qw', { radius: lo ? 1.6 : 2.4, tessellation: 3 }, scene);
        w.parent = piv; w.position.set(s * (lo ? 1.3 : 2.0), lo ? -0.4 : 0.4, 0); w.rotation.set(Math.PI / 2, 0, s * (lo ? -0.6 : 0.4));
        const wm = G.stdMat(scene, 'q_wing_' + G.world.level.biome.id, { diffuse: G.hex('#cfefff'), emissive: m.acc.scale(0.5), alpha: 0.55, backFace: false });
        w.material = wm; w.isPickable = false; P.push(w);
        const rim = MB.CreateTorus('qwr', { diameter: (lo ? 1.6 : 2.4) * 1.3, thickness: 0.06, tessellation: 3 }, scene);
        rim.parent = piv; rim.position.copyFrom(w.position); rim.rotation.set(0, Math.PI / 6, 0); rim.material = m.glow; rim.isPickable = false; rim.scaling.y = 0.2; P.push(rim);
        wings.push({ piv, s, lo });
      }
      const tail = part(root, MB.CreateCylinder('qt', { diameterTop: 0.7, diameterBottom: 0, height: 1.8, tessellation: 8 }, scene), m.dark, P); tail.position.y = 1.2;
      return (e, dt) => {
        const flap = Math.sin(e.anim * (e.state === 'swoop' ? 22 : 9));
        for (const w of wings) { w.piv.rotation.z = w.s * (0.2 + flap * (w.lo ? 0.25 : 0.4)); w.piv.rotation.y = w.s * -0.3; }
        crown.forEach((c, i) => (c.scaling.y = 1 + Math.sin(e.anim * 5 + i) * 0.2));
        root.position.y = 0.8 + Math.sin(e.anim * 2) * 0.35;
      };
    }
    // eclipse
    const eye = part(root, MB.CreateSphere('xe', { diameter: 3.2, segments: 16 }, scene), m.dark, P); eye.position.y = 4.2;
    const iris = part(root, MB.CreateSphere('xi', { diameter: 1.5, segments: 12 }, scene), m.glow, P); iris.position.set(0, 4.2, 1.05); iris.scaling.z = 0.5;
    const pupil = part(root, MB.CreateSphere('xp', { diameter: 0.6, segments: 8 }, scene), m.dark, P); pupil.position.set(0, 4.2, 1.5); pupil.scaling.z = 0.4;
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const r = part(root, MB.CreateTorus('xr', { diameter: 5 + i * 1.6, thickness: 0.14 + i * 0.03, tessellation: 48 }, scene), i === 1 ? m.glow : m.metal, P);
      r.position.y = 4.2; rings.push(r);
    }
    const halo = part(root, MB.CreateTorus('xh', { diameter: 10, thickness: 0.08, tessellation: 64 }, scene), G.glowMat(scene, 'xhalo', G.hex(G.BIOMES[2].accent2), 1.4), P); halo.position.y = 4.2;
    const spikes = [];
    for (let i = 0; i < 8; i++) { const s = part(root, MB.CreateCylinder('xs', { diameterTop: 0, diameterBottom: 0.4, height: 1.6, tessellation: 4 }, scene), m.dark, P); spikes.push(s); }
    return (e, dt) => {
      const t = e.anim, sp = e.phase || 1;
      rings[0].rotation.set(t * 0.7 * sp, t * 0.3, 0); rings[1].rotation.set(0, t * 0.5, t * 0.6 * sp); rings[2].rotation.set(t * 0.4, 0, t * -0.3 * sp);
      halo.rotation.set(Math.PI / 2, 0, t * 0.2); halo.position.y = 4.2;
      iris.scaling.set(1 + Math.sin(t * 3) * 0.06, 1 + Math.sin(t * 3) * 0.06, 0.5);
      spikes.forEach((s, i) => { const a = (i / 8) * Math.PI * 2 + t * 0.6; s.position.set(Math.sin(a) * 2.2, 4.2 + Math.cos(a) * 2.2, 0); s.rotation.z = -a; });
      root.position.y = Math.sin(t * 1.3) * 0.3;
    };
  }

  E.spawnBoss = function (type, x, z) {
    const def = G.BOSSES[type];
    const B = G.world.level.biome;
    const hpMul = (1 + 0.15 * (G.game.floor / 3 - 1)) * (G.game.difficultyHp || 1);
    const e = {
      def: Object.assign({ embers: 80, h: 5, ai: 'boss', glow: 'accent' }, def), type, boss: true, x, z, r: def.r,
      hp: def.hp * hpMul, maxHp: def.hp * hpMul, dmg: def.dmg * (1 + 0.1 * (G.game.floor - 3) / 3), speed: def.speed,
      kx: 0, kz: 0, facing: Math.PI, state: 'intro', t: 2.2, cd: 1.5, anim: 0, moving: 0, alive: true, spawning: 0, hitFlash: 0,
      phase: 1, armor: 0, poise: undefined, burnT: 0, pattern: 0, roomId: G.world.level.exitRoom,
    };
    const root = new BABYLON.TransformNode('boss', scene);
    root.position.set(x, 0, z);
    const P = [];
    e.anim_fn = bossBody(type, root, mats(B, 'accent'), P);
    e.root = root; e.parts = P;
    inkModel(P);
    if (G.renderer && G.renderer.shadow) for (const m of P) G.renderer.shadow.addShadowCaster(m);
    E.list.push(e); E.boss = e;
    G.audio.play('roar');
    G.fx.shake(0.6);
    return e;
  };

  // shockwave ring that hurts when its edge passes the player
  function shockwave(x, z, maxR, dur, dmg, col) {
    G.fx.ring(x, z, 0.5, maxR, dur, col, 1, 0.3);
    const f = { t: 0, dead: false, hit: false, update(dt) {
      f.t += dt; const r = 0.5 + (maxR - 0.5) * G.easeOut(Math.min(1, f.t / dur));
      const P = G.player;
      if (!f.hit && P.alive) { const d = G.dist(x, z, P.x, P.z); if (Math.abs(d - r) < 0.8) { if (P.hurt(dmg, x, z, { knock: 12 })) f.hit = true; } }
      if (f.t >= dur) f.dead = true;
    } };
    E.effects.push(f);
  }
  function delayed(t, fn) { const f = { t, dead: false, update(dt) { f.t -= dt; if (f.t <= 0) { f.dead = true; fn(); } } }; E.effects.push(f); }

  function bossPhase(e, newPhase, text) {
    if (e.phase >= newPhase) return false;
    e.phase = newPhase;
    e.state = 'roar'; e.t = 1.4;
    G.audio.play('roar'); G.fx.shake(0.7);
    G.fx.ring(e.x, e.z, 1, 14, 1, G.hex(G.world.level.biome.accent), 1);
    G.ui && G.ui.banner(text, '', 1.6);
    for (const s of G.combat.shots) if (s.owner === 'enemy') s.life = 0;
    return true;
  }
  function addsAlive() { return E.list.filter((q) => q.alive && !q.boss).length; }

  const BOSS_AI = {
    colossus(e, dt, L, P) {
      e.t -= dt; e.cd -= dt;
      const d = G.dist(e.x, e.z, P.x, P.z);
      const B = G.world.level.biome, acc = G.hex(B.accent);
      if (e.hp < e.maxHp * 0.5 && bossPhase(e, 2, '巨像暴怒了')) return;
      const fast = e.phase > 1 ? 0.75 : 1;
      switch (e.state) {
        case 'intro': case 'roar': if (e.t <= 0) { e.state = 'chase'; e.cd = 0.8; } break;
        case 'chase':
          steer(e, L, P, P.x, P.z, e.speed * (e.phase > 1 ? 1.3 : 1), dt);
          if (e.cd <= 0) {
            const pick = d < 6.5 ? G.rng.weighted(['slam', 'rain', 'charge'], (q) => ({ slam: 5, rain: 2, charge: 1 }[q])) : G.rng.weighted(['charge', 'rain', 'slam'], (q) => ({ charge: 4, rain: 3, slam: 1 }[q]));
            if (pick === 'slam') {
              e.state = 'slamWind'; e.t = 0.95 * fast;
              e.sx = e.x + Math.sin(e.facing) * 2.6; e.sz = e.z + Math.cos(e.facing) * 2.6;
              G.fx.telegraph({ x: e.sx, z: e.sz, r: 4.2, time: e.t, color: G.hex('#ff3a1a') }); G.audio.play('telegraph');
            } else if (pick === 'charge') {
              e.state = 'chargeWind'; e.t = 0.85 * fast; e.facing = G.angTo(e.x, e.z, P.x, P.z);
              e.tele = G.fx.telegraph({ type: 'line', x: e.x, z: e.z, w: e.r * 2, len: 22, angle: e.facing, time: e.t, color: G.hex('#ff3a1a') });
              G.audio.play('telegraph');
            } else {
              e.state = 'rainWind'; e.t = 0.8;
              const n = e.phase > 1 ? 9 : 6;
              for (let k = 0; k < n; k++) {
                const a = Math.random() * Math.PI * 2, rr = k === 0 ? 0 : 2 + Math.random() * 7;
                const x = P.x + Math.sin(a) * rr + P.vx * 0.3, z = P.z + Math.cos(a) * rr + P.vz * 0.3;
                const delay = 1.0 + k * 0.12;
                G.fx.telegraph({ x, z, r: 2.1, time: delay, color: G.hex('#ff5a1a') });
                delayed(delay, () => {
                  G.fx.burst(x, 0.5, z, acc, { n: 18, speed: 7, up: 1, life: 0.5, size: 0.5 });
                  G.fx.ring(x, z, 0.3, 2.3, 0.3, acc, 1);
                  G.audio.play('boom', 0.5); G.fx.shake(0.12);
                  if (P.alive && G.dist(x, z, P.x, P.z) < 2.1 + P.r) P.hurt(e.dmg * 0.8, x, z, { knock: 8 });
                  G.combat.addHazard(x, z, 1.4, 3, 'fire', 8, 'enemy');
                });
              }
              if (e.phase > 1 && addsAlive() < 5) for (let k = 0; k < 3; k++) { const p = G.world.randomPointInRoom(L, G.world.level.rooms[e.roomId], G.rng, P.x, P.z, 5); E.spawn('mite', p.x, p.z, { roomId: e.roomId }); }
            }
          }
          break;
        case 'slamWind':
          if (e.t <= 0) {
            e.state = 'slam'; e.t = 0.6;
            G.fx.burst(e.sx, 0.3, e.sz, acc, { n: 40, speed: 10, up: 0.9, life: 0.7, size: 0.6 });
            G.fx.shake(0.6); G.audio.play('boom', 1.2); G.fx.flashAt(e.sx, e.sz, acc, 3);
            if (P.alive && G.dist(e.sx, e.sz, P.x, P.z) < 4.2 + P.r) P.hurt(e.dmg * 1.2, e.sx, e.sz, { knock: 16 });
            shockwave(e.sx, e.sz, 14, 1.1, e.dmg * 0.6, acc);
            if (e.phase > 1) delayed(0.45, () => shockwave(e.sx, e.sz, 14, 1.1, e.dmg * 0.6, acc));
          }
          break;
        case 'slam': if (e.t <= 0) { e.state = 'recover'; e.t = 0.8 * fast; } break;
        case 'chargeWind':
          if (e.tele) { e.tele.root.position.set(e.x, 0.04, e.z); }
          if (e.t <= 0) { e.state = 'charge'; e.t = 1.0; e.hitDone = false; G.audio.play('roar'); }
          break;
        case 'charge': {
          const blocked = G.world.move(L, e, Math.sin(e.facing) * 24 * dt, Math.cos(e.facing) * 24 * dt);
          e.moving = 1;
          if (Math.random() < 0.8) G.fx.burst(e.x, 0.3, e.z, G.hex('#8a7a70'), { n: 2, speed: 4, up: 0.6, life: 0.5, size: 0.5 });
          if (!e.hitDone && P.alive && d < e.r + P.r + 0.5) { e.hitDone = true; P.hurt(e.dmg * 1.1, e.x, e.z, { knock: 20 }); }
          if (blocked || e.t <= 0) {
            if (blocked) { e.state = 'stunned'; e.t = 1.6; G.fx.shake(0.5); G.audio.play('boom', 0.8); G.fx.burst(e.x, 2, e.z, acc, { n: 30, speed: 8, life: 0.6, size: 0.5 }); }
            else { e.state = 'recover'; e.t = 0.6; }
          }
          break;
        }
        case 'stunned': if (Math.random() < 0.2) G.fx.spawn(e.x + (Math.random() - 0.5) * 2, 5.5, e.z, 0, 1, 0, 0.6, 0.5, 0.1, G.hex('#fff2a0'), 0, 0); if (e.t <= 0) { e.state = 'recover'; e.t = 0.4; } break;
        case 'rainWind': if (e.t <= 0) { e.state = 'recover'; e.t = 0.6; } break;
        case 'recover': face(e, P.x, P.z, 3, dt); if (e.t <= 0) { e.state = 'chase'; e.cd = (e.phase > 1 ? 0.6 : 1.1) + Math.random() * 0.5; } break;
      }
    },
    matriarch(e, dt, L, P) {
      e.t -= dt; e.cd -= dt;
      const B = G.world.level.biome, room = G.world.level.rooms[e.roomId];
      const cx = G.world.toWorld(room.cx), cz = G.world.toWorld(room.cy);
      if (e.hp < e.maxHp * 0.5 && bossPhase(e, 2, '女皇展开了镜翼')) return;
      const shoot = (a, sp, o) => G.combat.shot(Object.assign({ x: e.x, z: e.z, y: 1.6, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, r: 0.4, dmg: e.dmg * 0.7, owner: 'enemy', life: 5, color: B.accent, size: 0.6 }, o || {}));
      face(e, P.x, P.z, 4, dt);
      switch (e.state) {
        case 'intro': case 'roar': if (e.t <= 0) { e.state = 'drift'; e.cd = 0.8; } break;
        case 'drift': {
          // circle around the arena centre while keeping some distance from the player
          e.orb = (e.orb || 0) + dt * 0.5;
          const tx = cx + Math.sin(e.orb) * 9, tz = cz + Math.cos(e.orb) * 9;
          const dd = G.dist(e.x, e.z, tx, tz) || 1;
          G.world.move(L, e, ((tx - e.x) / dd) * Math.min(dd, e.speed * dt), ((tz - e.z) / dd) * Math.min(dd, e.speed * dt));
          e.moving = 1;
          if (e.cd <= 0) {
            const opts = ['ring', 'spiral', 'swoop', 'summon'];
            const pick = G.rng.weighted(opts, (q) => ({ ring: 4, spiral: 3, swoop: 3, summon: addsAlive() < 3 ? 2 : 0 }[q]));
            e.pattern = pick;
            if (pick === 'ring') { e.state = 'ring'; e.t = 0.5; e.count = e.phase > 1 ? 3 : 2; G.audio.play('telegraph'); }
            else if (pick === 'spiral') { e.state = 'spiral'; e.t = 2.6; e.sp = 0; e.spA = Math.random() * 6; }
            else if (pick === 'swoop') {
              e.state = 'swoopWind'; e.t = 0.8; e.facing = G.angTo(e.x, e.z, P.x, P.z);
              e.tele = G.fx.telegraph({ type: 'line', x: e.x, z: e.z, w: 3, len: G.dist(e.x, e.z, P.x, P.z) + 6, angle: e.facing, time: 0.8, color: G.hex('#3ad0ff') });
            } else { e.state = 'summon'; e.t = 0.9; }
          }
          break;
        }
        case 'ring':
          if (e.t <= 0) {
            const n = e.phase > 1 ? 26 : 20, off = Math.random();
            for (let k = 0; k < n; k++) shoot((k / n) * Math.PI * 2 + off, 8);
            G.audio.play('enemyShot'); G.fx.ring(e.x, e.z, 0.5, 3, 0.3, G.hex(B.accent), 1, 1.5);
            e.count--; e.t = 0.55;
            if (e.count <= 0) { e.state = 'drift'; e.cd = 1.4; }
          }
          break;
        case 'spiral':
          e.sp -= dt;
          if (e.sp <= 0) {
            e.sp = 0.09; e.spA += 0.32;
            const arms = e.phase > 1 ? 3 : 2;
            for (let k = 0; k < arms; k++) shoot(e.spA + (k / arms) * Math.PI * 2, 7.5);
            G.audio.play('enemyShot');
          }
          if (e.phase > 1 && Math.random() < dt * 1.2) shoot(G.angTo(e.x, e.z, P.x, P.z), 6, { homing: 1.4, color: B.accent2, size: 0.7 });
          if (e.t <= 0) { e.state = 'drift'; e.cd = 1.2; }
          break;
        case 'swoopWind':
          if (e.tele) e.tele.root.position.set(e.x, 0.04, e.z);
          if (e.t <= 0) { e.state = 'swoop'; e.t = 0.55; e.hitDone = false; G.audio.play('dash'); }
          break;
        case 'swoop':
          G.world.move(L, e, Math.sin(e.facing) * 30 * dt, Math.cos(e.facing) * 30 * dt);
          if (Math.random() < 0.9) G.fx.spawn(e.x, 2.5, e.z, 0, 0, 0, 0.5, 2, 0.5, G.hex(B.accent), 0, 0);
          if (!e.hitDone && P.alive && G.dist(e.x, e.z, P.x, P.z) < e.r + P.r + 0.6) { e.hitDone = true; P.hurt(e.dmg, e.x, e.z, { knock: 16 }); }
          if (e.t <= 0) {
            if (e.phase > 1) { const n = 12; for (let k = 0; k < n; k++) shoot((k / n) * Math.PI * 2, 6); }
            e.state = 'drift'; e.cd = 1.0;
          }
          break;
        case 'summon':
          if (e.t <= 0) {
            for (let k = 0; k < 2; k++) { const p = G.world.randomPointInRoom(L, room, G.rng, P.x, P.z, 6); E.spawn('wisp', p.x, p.z, { roomId: e.roomId }); }
            e.state = 'drift'; e.cd = 1.2;
          }
          break;
      }
    },
    eclipse(e, dt, L, P) {
      e.t -= dt; e.cd -= dt;
      const B = G.world.level.biome, acc = G.hex(B.accent), room = G.world.level.rooms[e.roomId];
      if (e.hp < e.maxHp * 0.6 && bossPhase(e, 2, '蚀日睁开了第二只眼')) return;
      if (e.hp < e.maxHp * 0.3 && bossPhase(e, 3, '光，正在被吞没')) return;
      face(e, P.x, P.z, 1.2, dt);
      const shoot = (a, sp, o) => G.combat.shot(Object.assign({ x: e.x + Math.sin(a) * 2.5, z: e.z + Math.cos(a) * 2.5, y: 1.8, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, r: 0.45, dmg: e.dmg * 0.65, owner: 'enemy', life: 6, color: B.accent, size: 0.65 }, o || {}));
      switch (e.state) {
        case 'intro': case 'roar': if (e.t <= 0) { e.state = 'idle'; e.cd = 1; } break;
        case 'idle':
          if (e.cd <= 0) {
            const pick = G.rng.weighted(['laser', 'waves', 'hole', 'summon'], (q) => ({ laser: 4, waves: 4, hole: e.phase > 1 ? 3 : 1.5, summon: addsAlive() < 2 && e.phase > 1 ? 2 : 0.4 }[q]));
            if (pick === 'laser') startLaser(e, acc);
            else if (pick === 'waves') { e.state = 'waves'; e.t = 0.4; e.count = 2 + e.phase; }
            else if (pick === 'hole') { blackHole(e, P, acc); e.state = 'idle'; e.cd = 1.8; }
            else {
              e.state = 'idle'; e.cd = 2;
              const types = ['shade', 'spitter', 'wisp', 'brute'];
              for (let k = 0; k < (e.phase > 2 ? 2 : 1) + 1; k++) { const p = G.world.randomPointInRoom(L, room, G.rng, P.x, P.z, 6); E.spawn(G.rng.pick(types), p.x, p.z, { roomId: e.roomId, elite: k === 0 && e.phase > 1 }); }
            }
          } else if (Math.random() < dt * (0.4 + e.phase * 0.3)) shoot(G.angTo(e.x, e.z, P.x, P.z), 7, { homing: 1, color: B.accent2 });
          break;
        case 'waves':
          if (e.t <= 0) {
            const n = 28, gap = Math.floor(Math.random() * n), gw = e.phase > 2 ? 2 : 3;
            for (let k = 0; k < n; k++) { if (Math.abs(k - gap) < gw) continue; shoot((k / n) * Math.PI * 2 + e.count * 0.11, 6.5 + e.phase * 0.5); }
            G.audio.play('enemyShot'); G.fx.ring(e.x, e.z, 1, 4, 0.3, acc, 1, 2);
            e.count--; e.t = 0.75;
            if (e.count <= 0) { e.state = 'idle'; e.cd = 1.2; }
          }
          break;
        case 'laser': break; // driven by the laser effect
      }
    },
  };

  function startLaser(e, acc) {
    e.state = 'laser';
    const P = G.player;
    const beams = e.phase > 1 ? 2 : 1;
    const base = G.angTo(e.x, e.z, P.x, P.z) - 1.1;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const sweep = 2.6 + e.phase * 0.4;
    const meshes = [];
    for (let b = 0; b < beams; b++) {
      const m = MB.CreateBox('laser', { width: 1, height: 1, depth: 1 }, scene);
      m.bakeTransformIntoVertices(BABYLON.Matrix.Translation(0, 0, 0.5));
      m.material = G.glowMat(scene, 'laser', acc, 2.2); m.isPickable = false;
      m.scaling.set(0.15, 0.15, 34); m.position.set(e.x, 1.4, e.z);
      meshes.push(m);
    }
    const tele = [];
    for (let b = 0; b < beams; b++) tele.push(G.fx.telegraph({ type: 'line', x: e.x, z: e.z, w: 1.6, len: 34, angle: base + b * Math.PI, time: 1.0, color: acc }));
    G.audio.play('telegraph');
    const f = { t: 0, dead: false, update(dt) {
      f.t += dt;
      const charging = f.t < 1.0;
      const k = charging ? 0 : Math.min(1, (f.t - 1.0) / 3.0);
      const ang = base + dir * sweep * G.easeInOut(k);
      meshes.forEach((m, b) => {
        const a = ang + b * Math.PI;
        m.rotation.y = a; m.position.set(e.x, 1.4, e.z);
        const w = charging ? 0.12 : 1.3 + Math.sin(f.t * 40) * 0.15;
        m.scaling.set(w, w, 34);
        if (charging) { if (tele[b]) tele[b].root.rotation.y = a; }
        else {
          const P = G.player;
          if (P.alive) {
            const dx = P.x - e.x, dz = P.z - e.z;
            const along = dx * Math.sin(a) + dz * Math.cos(a);
            const perp = Math.abs(dx * Math.cos(a) - dz * Math.sin(a));
            if (along > 0 && along < 34 && perp < 0.9 + P.r) P.hurt(e.dmg * 0.9, e.x, e.z, { knock: 10 });
          }
          if (Math.random() < 0.7) { const r = 3 + Math.random() * 28; G.fx.spawn(e.x + Math.sin(a) * r, 1.4, e.z + Math.cos(a) * r, (Math.random() - 0.5) * 3, 2, (Math.random() - 0.5) * 3, 0.4, 0.8, 0.1, acc, 1, 0); }
        }
      });
      if (!charging && !f.sounded) { f.sounded = true; G.audio.play('laser'); G.fx.shake(0.3); }
      if (f.t > 4.1 || !e.alive) { f.dead = true; if (e.alive) { e.state = 'idle'; e.cd = 1.0; } }
    }, dispose() { meshes.forEach((m) => m.dispose()); } };
    E.effects.push(f);
  }
  function blackHole(e, P, acc) {
    const x = P.x + (Math.random() - 0.5) * 4, z = P.z + (Math.random() - 0.5) * 4;
    G.fx.telegraph({ x, z, r: 2, time: 0.8, color: acc });
    const m = MB.CreateSphere('hole', { diameter: 1.6, segments: 10 }, scene);
    m.material = G.stdMat(scene, 'hole_m', { diffuse: BABYLON.Color3.Black(), specular: BABYLON.Color3.Black() });
    m.position.set(x, 1.2, z); m.scaling.setAll(0.01); m.isPickable = false;
    const ring = MB.CreateTorus('holeR', { diameter: 2.6, thickness: 0.1, tessellation: 32 }, scene);
    ring.material = G.glowMat(scene, 'holeR', acc, 2); ring.position.set(x, 1.2, z); ring.isPickable = false;
    const f = { t: 0, dead: false, tick: 0, update(dt) {
      f.t += dt;
      const live = f.t > 0.8;
      const s = live ? Math.min(1, (f.t - 0.8) * 3) : 0.01;
      m.scaling.setAll(s); ring.scaling.setAll(s * (1 + Math.sin(f.t * 8) * 0.1)); ring.rotation.x = f.t * 2; ring.rotation.z = f.t * 1.3;
      if (live) {
        const P = G.player;
        if (P.alive) {
          const d = G.dist(x, z, P.x, P.z) || 0.01;
          if (d < 12) { const pull = 6.5 * (1 - d / 12) + 1.5; P.kx += ((x - P.x) / d) * pull * dt * 6; P.kz += ((z - P.z) / d) * pull * dt * 6; }
          f.tick -= dt;
          if (d < 1.6 && f.tick <= 0) { f.tick = 0.4; P.hurt(e.dmg * 0.5, null, null, {}); }
        }
        if (Math.random() < 0.8) { const a = Math.random() * 6.28, r = 3 + Math.random() * 4; G.fx.spawn(x + Math.sin(a) * r, 0.5 + Math.random() * 2, z + Math.cos(a) * r, -Math.sin(a) * r * 1.5, 0, -Math.cos(a) * r * 1.5, 0.6, 0.4, 0.05, acc, 0, 0); }
      }
      if (f.t > 4.8 || !e.alive) f.dead = true;
    }, dispose() { m.dispose(); ring.dispose(); } };
    E.effects.push(f);
  }
})();
