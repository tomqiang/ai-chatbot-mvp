// 烬灯 ASHLIGHT — damage, projectiles, hazards, pickups and relic effects
(function () {
  const G = window.G;
  const V3 = BABYLON.Vector3;
  const C = (G.combat = { shots: [], hazards: [], pickups: [], orbitals: [], judgeT: 0, stats: null });
  let scene;

  C.init = function (sc) {
    scene = sc;
    C.shots = []; C.hazards = []; C.pickups = []; C.orbitals = [];
    C.shotBase = {};
    // projectile meshes: per colour a base sphere, instances drawn from it
    C.emberBase = BABYLON.MeshBuilder.CreatePolyhedron('emberB', { type: 1, size: 0.22 }, scene);
    C.emberBase.material = G.glowMat(scene, 'ember', G.hex('#ffb040'), 1.6);
    C.emberBase.isPickable = false; G.hideBase(C.emberBase);
    C.heartBase = BABYLON.MeshBuilder.CreateSphere('heartB', { diameter: 0.55, segments: 6 }, scene);
    C.heartBase.material = G.glowMat(scene, 'heart', G.hex('#ff4a5a'), 1.4);
    C.heartBase.isPickable = false; G.hideBase(C.heartBase);
    C.fireBase = BABYLON.MeshBuilder.CreateDisc('fireB', { radius: 1, tessellation: 20 }, scene);
    C.fireBase.rotation.x = Math.PI / 2;
    C.fireBase.bakeCurrentTransformIntoVertices();
    const fm = new BABYLON.StandardMaterial('fireM', scene);
    fm.metadata = { glow: true }; fm.disableLighting = true; fm.emissiveColor = G.hex('#ff6a1a'); fm.diffuseColor = BABYLON.Color3.Black();
    fm.opacityTexture = G.radialTexture(scene, 32); fm.opacityTexture.getAlphaFromRGB = true; fm.alphaMode = BABYLON.Engine.ALPHA_ADD; fm.disableDepthWrite = true; fm.zOffset = -1;
    C.fireBase.material = fm; C.fireBase.isPickable = false; G.hideBase(C.fireBase);
    const om = G.glowMat(scene, 'orbital', G.hex('#ffcf6a'), 2);
    C.orbBase = BABYLON.MeshBuilder.CreateSphere('orbB', { diameter: 0.5, segments: 8 }, scene);
    C.orbBase.material = om; C.orbBase.isPickable = false; G.hideBase(C.orbBase);
  };
  function shotBase(hex, size) {
    const key = hex + size;
    if (C.shotBase[key]) return C.shotBase[key];
    const m = BABYLON.MeshBuilder.CreateSphere('shot' + key, { diameter: size, segments: 6 }, scene);
    m.material = G.glowMat(scene, 'shot' + hex, G.hex(hex), 1.8);
    m.isPickable = false; G.hideBase(m);
    C.shotBase[key] = m;
    return m;
  }

  C.clear = function () {
    for (const s of C.shots) s.mesh.dispose();
    for (const h of C.hazards) h.mesh && h.mesh.dispose();
    for (const p of C.pickups) p.mesh.dispose();
    C.shots = []; C.hazards = []; C.pickups = [];
    C.clearOrbitals();
  };
  C.clearOrbitals = function () { for (const o of C.orbitals) o.mesh.dispose(); C.orbitals = []; };
  C.syncOrbitals = function () {
    if (!scene || !G.player.stats) return;
    const want = G.player.stats.orbitals;
    while (C.orbitals.length < want) {
      const m = C.orbBase.createInstance('orb'); m.isPickable = false;
      C.orbitals.push({ mesh: m, hitCd: new Map() });
    }
    while (C.orbitals.length > want) C.orbitals.pop().mesh.dispose();
  };

  // ---------------- player attacks ----------------
  C.playerMelee = function (facing, last) {
    const P = G.player, W = P.weapon, S = P.stats;
    const ci = P.comboIdx;
    const mult = W.combo[ci];
    const range = W.range * (last ? 1.12 : 1);
    const arc = ((last ? W.arc3 : W.arc) * Math.PI) / 180;
    const knock = W.knock[ci] || 4;
    let hits = 0, contact;
    for (const e of G.enemies.list) {
      if (!e.alive || e.spawning) continue;
      const d = G.dist(P.x, P.z, e.x, e.z);
      if (d > range + e.r) continue;
      const a = Math.abs(G.angDiff(facing, G.angTo(P.x, P.z, e.x, e.z)));
      if (a > arc / 2 && d > e.r + 0.6) continue;
      const base = W.dmg * mult;
      const kx = Math.sin(facing), kz = Math.cos(facing);
      C.damageEnemy(e, base, { src: 'melee', kx, kz, knock, finisher: last });
      hits++; contact ||= e;
    }
    if (hits) {
      P.energy = Math.min(S.maxEnergy, P.energy + 6 * Math.min(hits, 3));
      G.fx.impact(contact,facing,last || W.id==='maul' ? 2 : 1);
    }
    if (last && W.quake) {
      const x = P.x + Math.sin(facing) * 2.2, z = P.z + Math.cos(facing) * 2.2;
      C.areaDamage(x, z, 4.2, W.dmg * 0.9, { src: 'quake', knock: 9 });
      G.fx.ring(x, z, 0.5, 4.4, 0.45, G.hex('#ffb27a'), 1);
      G.fx.burst(x, 0.3, z, G.hex('#ffb27a'), { n: 26, speed: 9, up: 0.5, life: 0.5, size: 0.4 });
      G.fx.shake(0.35); G.audio.play('boom', 0.6);
    }
    if (last && S.comboNova) C.nova(P.x, P.z, 4.2, 22, 0.5, true);
  };
  C.playerBolt = function (yaw) {
    const P = G.player, S = P.stats;
    const n = 1 + S.boltExtra;
    for (let k = 0; k < n; k++) {
      const off = n === 1 ? 0 : (k - (n - 1) / 2) * 0.22;
      const a = yaw + off;
      const sp = 26 * S.boltSpeed;
      C.shot({
        x: P.x + Math.sin(a) * 0.9, z: P.z + Math.cos(a) * 0.9, y: 1.1, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp,
        r: 0.35, dmg: 18 * S.boltDmg, owner: 'player', life: 1.1, pierce: S.boltPierce, color: '#ffcf6a', size: 0.5, kind: 'bolt',
      });
    }
    G.audio.play('bolt');
    G.fx.spray(P.x + Math.sin(yaw), 1.1, P.z + Math.cos(yaw), yaw, 0.6, G.hex('#ffcf6a'), { n: 6, speed: 8, life: 0.25, size: 0.3 });
  };
  C.nova = function (x, z, radius, dmg, scale, quiet) {
    const P = G.player;
    C.areaDamage(x, z, radius, dmg * P.stats.dmgMul, { src: 'nova', knock: 14 * (scale || 1), raw: true });
    G.fx.ring(x, z, 0.5, radius, 0.5, G.hex('#ffcf6a'), 1, 0.6);
    G.fx.ring(x, z, 0.3, radius * 0.7, 0.35, G.hex('#ff8a3d'), 0.8, 0.3);
    G.fx.burst(x, 0.8, z, G.hex('#ffcf6a'), { n: quiet ? 14 : 40, speed: radius * 2.2, up: 0.15, life: 0.45, size: 0.45, grav: 0, drag: 2, mix: G.hex('#ff6a2a') });
    // clear enemy bullets caught in the blast
    for (const s of C.shots) if (s.owner === 'enemy' && G.dist(x, z, s.x, s.z) < radius) s.life = 0;
    if (!quiet) { G.audio.play('nova'); G.fx.shake(0.3); G.fx.flashAt(x, z, G.hex('#ffb040'), 3); }
  };
  C.areaDamage = function (x, z, radius, dmg, o) {
    for (const e of G.enemies.list) {
      if (!e.alive || e.spawning) continue;
      const d = G.dist(x, z, e.x, e.z);
      if (d > radius + e.r) continue;
      const a = Math.atan2(e.x - x, e.z - z);
      C.damageEnemy(e, dmg, Object.assign({ kx: Math.sin(a), kz: Math.cos(a) }, o));
    }
  };

  // ---------------- damage to enemies ----------------
  C.damageEnemy = function (e, base, o) {
    if (!e.alive) return 0;
    o = o || {};
    const P = G.player, S = P.stats;
    let dmg = base;
    if (!o.raw && o.src !== 'burn' && o.src !== 'thorns') dmg *= S.dmgMul;
    if (S.rage) dmg *= 1 + S.rage * Math.floor((1 - P.hp / S.maxHp) * 10);
    if (S.execute && e.hp / e.maxHp < 0.3) dmg *= 1 + S.execute;
    let crit = false;
    if ((o.src === 'melee' || o.src === 'bolt') && Math.random() < S.crit) { crit = true; dmg *= S.critDmg; }
    // shield bearers block frontal hits
    if (e.def.ai === 'shield' && !e.boss && e.state !== 'stagger' && o.src !== 'burn') {
      const facingHit = Math.abs(G.angDiff(e.facing, G.angTo(e.x, e.z, P.x, P.z))) < 1.0;
      if (facingHit && (o.src === 'melee' || o.src === 'bolt')) {
        dmg *= 0.15;
        G.fx.spray(e.x, 1.2, e.z, e.facing, 1.2, G.hex('#ffd36b'), { n: 6, speed: 7, life: 0.25, size: 0.25 });
        if (o.src === 'melee' && o.finisher) { e.state = 'stagger'; e.t = 1.2; }
        G.audio.play('deny');
      }
    }
    if (e.armor) dmg *= 1 - e.armor;
    dmg = Math.max(1, Math.round(dmg));
    e.hp -= dmg;
    e.hitFlash = 0.12;
    G.game.runStats.damage += dmg;
    // knockback
    if (o.knock && !e.boss) {
      const k = o.knock / e.def.mass;
      e.kx += (o.kx || 0) * k; e.kz += (o.kz || 0) * k;
    }
    if (o.src === 'melee' || o.src === 'bolt') {
      if (e.state !== 'stagger' && !e.boss && e.poise !== undefined) {
        e.poise -= dmg; if (e.poise <= 0 && e.def.mass < 2.5) { e.state = 'stagger'; e.t = 0.25; e.poise = e.maxPoise; }
      }
    }
    // numbers & fx
    if (o.src !== 'burn' || Math.random() < 0.35)
      G.fx.number(e.x, (e.def.h || 1.5) + 0.6, e.z, String(dmg), crit ? 'crit' : o.src === 'burn' ? 'burn' : o.src === 'chain' ? 'chain' : '');
    if (o.src === 'melee' || o.src === 'bolt' || o.src === 'quake') {
      const col = crit ? G.hex('#fff1b0') : G.hex('#ffb060');
      G.fx.burst(e.x, (e.def.h || 1.4) * 0.6, e.z, col, { n: crit ? 16 : 9, speed: crit ? 9 : 6, up: 0.6, life: 0.35, size: 0.28 });
      G.audio.play(crit ? 'crit' : 'hit', e.boss ? 0.7 : 1);
    }
    if (S.lifesteal && o.src !== 'burn') {
      P.lifeFrac = (P.lifeFrac || 0) + dmg * S.lifesteal;
      if (P.lifeFrac >= 1) { const h = Math.floor(P.lifeFrac); P.lifeFrac -= h; P.heal(h, true); }
    }
    // procs
    if (!o.noProc && (o.src === 'melee' || o.src === 'bolt')) {
      if (S.burn > 0) {
        const dps = (dmg * S.burn / 3) * (S.magma ? 2 : 1);
        e.burnDps = Math.max(e.burnDps || 0, dps); e.burnT = 3;
      }
      if (S.chain > 0 && Math.random() < S.chain) C.chainLightning(e, dmg * 0.5, 3);
    }
    if (e.hp <= 0) G.enemies.kill(e, o);
    G.emit('enemyHit', e, dmg);
    return dmg;
  };
  C.chainLightning = function (from, dmg, jumps) {
    let cur = from; const hit = new Set([from]);
    G.audio.play('zap');
    for (let j = 0; j < jumps; j++) {
      let best = null, bd = 64;
      for (const e of G.enemies.list) {
        if (!e.alive || hit.has(e) || e.spawning) continue;
        const d = G.dist2(cur.x, cur.z, e.x, e.z);
        if (d < bd) { bd = d; best = e; }
      }
      if (!best) break;
      G.fx.lightning(new V3(cur.x, 1.2, cur.z), new V3(best.x, 1.2, best.z), G.hex('#bfe6ff'));
      hit.add(best);
      C.damageEnemy(best, dmg, { src: 'chain', noProc: true, raw: true });
      cur = best;
    }
  };

  // ---------------- projectiles ----------------
  C.shot = function (o) {
    const base = o.base || shotBase(o.color, o.size || 0.45);
    const m = base.createInstance('s'); m.isPickable = false;
    m.position.set(o.x, o.y || 1, o.z);
    const s = Object.assign({ y: 1, life: 2, pierce: 0, hit: null, homing: 0, accel: 0 }, o, { mesh: m });
    s.col = G.hex(o.color);
    if (s.owner === 'player') s.hit = new Set();
    C.shots.push(s);
    return s;
  };
  C.addHazard = function (x, z, r, life, kind, dps, owner) {
    if (C.hazards.length > 90) { const old = C.hazards.shift(); old.mesh && old.mesh.dispose(); }
    const m = C.fireBase.createInstance('h');
    m.position.set(x, 0.06, z); m.scaling.set(r, 1, r); m.isPickable = false;
    C.hazards.push({ x, z, r, life, max: life, kind, dps, owner, mesh: m, tick: 0 });
  };
  C.dropEmbers = function (x, z, n) {
    n = Math.round(n * G.player.stats.emberMul);
    let left = n;
    while (left > 0) {
      const v = left >= 10 ? 5 : 1; left -= v;
      const m = C.emberBase.createInstance('em'); m.isPickable = false;
      const a = Math.random() * 6.28, sp = 2 + Math.random() * 4;
      m.scaling.setAll(v === 5 ? 1.6 : 1);
      C.pickups.push({ kind: 'ember', v, x, z, y: 1, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, vy: 5 + Math.random() * 3, mesh: m, t: 0 });
    }
  };
  C.dropHeart = function (x, z, amount) {
    const m = C.heartBase.createInstance('ht'); m.isPickable = false;
    C.pickups.push({ kind: 'heart', v: amount, x, z, y: 1, vx: 0, vz: 0, vy: 6, mesh: m, t: 0 });
  };

  C.update = function (dt, L) {
    const P = G.player, S = P.stats;
    // shots
    for (const s of C.shots) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.homing && s.owner === 'enemy' && P.alive) {
        const want = G.angTo(s.x, s.z, P.x, P.z), cur = Math.atan2(s.vx, s.vz);
        const na = cur + G.clamp(G.angDiff(cur, want), -s.homing * dt, s.homing * dt);
        const sp = Math.hypot(s.vx, s.vz); s.vx = Math.sin(na) * sp; s.vz = Math.cos(na) * sp;
      } else if (s.homing && s.owner === 'player') {
        let best = null, bd = 400;
        for (const e of G.enemies.list) { if (!e.alive || e.spawning) continue; const d = G.dist2(s.x, s.z, e.x, e.z); if (d < bd) { bd = d; best = e; } }
        if (best) {
          const want = G.angTo(s.x, s.z, best.x, best.z), cur = Math.atan2(s.vx, s.vz);
          const na = cur + G.clamp(G.angDiff(cur, want), -s.homing * dt, s.homing * dt);
          const sp = Math.hypot(s.vx, s.vz); s.vx = Math.sin(na) * sp; s.vz = Math.cos(na) * sp;
        }
      }
      if (s.accel) { const k = 1 + s.accel * dt; s.vx *= k; s.vz *= k; }
      s.x += s.vx * dt; s.z += s.vz * dt;
      s.mesh.position.set(s.x, s.y, s.z);
      if (s.spin) s.mesh.rotation.y += s.spin * dt;
      if (Math.random() < 0.7 * G.fx.quality) G.fx.spawn(s.x, s.y, s.z, 0, 0, 0, 0.22, (s.size || 0.45) * 1.6, 0.05, s.col, 0, 0);
      if (G.world.shotBlocked(L, s.x, s.z)) { s.life = 0; G.fx.burst(s.x, s.y, s.z, s.col, { n: 5, speed: 4, life: 0.25, size: 0.25 }); continue; }
      if (s.owner === 'player') {
        for (const e of G.enemies.list) {
          if (!e.alive || e.spawning || s.hit.has(e)) continue;
          if (G.dist2(s.x, s.z, e.x, e.z) < (s.r + e.r) * (s.r + e.r)) {
            s.hit.add(e);
            const a = Math.atan2(s.vx, s.vz);
            C.damageEnemy(e, s.dmg, { src: s.kind === 'storm' ? 'chain' : s.kind === 'heart' ? 'buddy' : 'bolt', kx: Math.sin(a), kz: Math.cos(a), knock: 3, raw: s.kind === 'storm' || s.kind === 'heart', noProc: s.kind === 'heart' });
            if (s.pierce > 0) s.pierce--; else { s.life = 0; break; }
          }
        }
      } else if (P.alive) {
        if (G.dist2(s.x, s.z, P.x, P.z) < (s.r + P.r) * (s.r + P.r)) {
          if (P.hurt(s.dmg, s.x - s.vx, s.z - s.vz, { knock: 6 })) { s.life = 0; G.fx.burst(s.x, s.y, s.z, s.col, { n: 8, speed: 5, life: 0.3, size: 0.3 }); }
        }
      }
    }
    for (let i = C.shots.length - 1; i >= 0; i--) if (C.shots[i].life <= 0) { C.shots[i].mesh.dispose(); C.shots.splice(i, 1); }

    // hazards (fire patches, boss pools)
    for (const h of C.hazards) {
      h.life -= dt;
      const k = Math.max(0, h.life / h.max);
      h.mesh.scaling.set(h.r * (0.6 + 0.4 * k), 1, h.r * (0.6 + 0.4 * k));
      h.tick -= dt;
      if (h.tick <= 0) {
        h.tick = 0.25;
        if (h.owner === 'player') {
          for (const e of G.enemies.list) if (e.alive && !e.spawning && G.dist(h.x, h.z, e.x, e.z) < h.r + e.r) C.damageEnemy(e, h.dps * 0.25, { src: 'burn', raw: true });
        } else if (P.alive && G.dist(h.x, h.z, P.x, P.z) < h.r + P.r * 0.5) {
          P.hurt(h.dps, null, null, {});
        }
        if (Math.random() < 0.8 * G.fx.quality) G.fx.spawn(h.x + (Math.random() - 0.5) * h.r, 0.2, h.z + (Math.random() - 0.5) * h.r, 0, 2 + Math.random() * 2, 0, 0.5, 0.5, 0.1, G.hex(h.owner === 'player' ? '#ff8a3d' : '#ff4a2a'), 0, -1);
      }
    }
    for (let i = C.hazards.length - 1; i >= 0; i--) if (C.hazards[i].life <= 0) { C.hazards[i].mesh.dispose(); C.hazards.splice(i, 1); }

    // pickups
    const pr = 3.2 * S.pickup * (G.game.roomCleared ? 3 : 1);
    for (const p of C.pickups) {
      p.t += dt;
      if (p.y > 0.6 || p.vy > 0) { p.vy -= 18 * dt; p.y += p.vy * dt; if (p.y < 0.6) { p.y = 0.6; p.vy = 0; } }
      const k = Math.exp(-4 * dt); p.vx *= k; p.vz *= k;
      const d = G.dist(p.x, p.z, P.x, P.z);
      if (P.alive && p.t > 0.45 && (d < pr || p.magnet)) {
        p.magnet = true;
        const a = Math.atan2(P.x - p.x, P.z - p.z), sp = 16 + p.t * 6;
        p.vx = Math.sin(a) * sp; p.vz = Math.cos(a) * sp;
      }
      const ox = p.x, oz = p.z;
      p.x += p.vx * dt; p.z += p.vz * dt;
      if (!p.magnet && G.world.blockedAt(L, p.x, p.z)) { p.x = ox; p.z = oz; p.vx = p.vz = 0; }
      p.mesh.position.set(p.x, p.y + Math.sin(p.t * 4) * 0.12, p.z);
      p.mesh.rotation.y += dt * 3;
      if (P.alive && d < 0.9 && p.t > 0.3) {
        p.dead = true;
        if (p.kind === 'ember') {
          P.embers += p.v; G.game.runStats.embers += p.v;
          const now = G.game.runStats.time; C.chainN = (now - (C.chainT || -9) < 0.7) ? (C.chainN || 0) + 1 : 0; C.chainT = now;
          G.audio.play('pickup', C.chainN);
        }
        else if (p.kind === 'heart') { P.heal(p.v); G.audio.play('heal'); G.fx.burst(P.x, 1, P.z, G.hex('#ff6a7a'), { n: 12, speed: 3, up: 1, life: 0.6, size: 0.35, grav: -2 }); }
      }
    }
    for (let i = C.pickups.length - 1; i >= 0; i--) if (C.pickups[i].dead) { C.pickups[i].mesh.dispose(); C.pickups.splice(i, 1); }

    // orbitals
    if (C.orbitals.length && P.alive) {
      const t = performance.now() / 1000;
      C.orbitals.forEach((o, i) => {
        const a = t * 3.2 + (i / C.orbitals.length) * Math.PI * 2;
        const x = P.x + Math.sin(a) * 2.3, z = P.z + Math.cos(a) * 2.3;
        o.mesh.position.set(x, 1.1, z);
        if (Math.random() < 0.5 * G.fx.quality) G.fx.spawn(x, 1.1, z, 0, 0, 0, 0.25, 0.6, 0.1, G.hex('#ffb040'), 0, 0);
        for (const e of G.enemies.list) {
          if (!e.alive || e.spawning) continue;
          if (G.dist2(x, z, e.x, e.z) < (0.5 + e.r) * (0.5 + e.r)) {
            const last = o.hitCd.get(e) || 0;
            if (t - last > 0.45) { o.hitCd.set(e, t); C.damageEnemy(e, 10, { src: 'orbit', noProc: true, kx: Math.sin(a), kz: Math.cos(a), knock: 2 }); }
          }
        }
      });
    }
    // judgement
    if (S.judgement && G.enemies.list.some((e) => e.alive && !e.spawning)) {
      C.judgeT += dt;
      if (C.judgeT >= 6) {
        C.judgeT = 0;
        const targets = G.enemies.list.filter((e) => e.alive && !e.spawning).sort(() => Math.random() - 0.5).slice(0, 4);
        for (const e of targets) {
          G.fx.lightning(new V3(e.x + 1, 14, e.z - 1), new V3(e.x, 0.5, e.z), G.hex('#fff2a0'));
          G.fx.ring(e.x, e.z, 0.3, 2, 0.3, G.hex('#fff2a0'), 1);
          C.damageEnemy(e, 60, { src: 'chain', noProc: true, raw: true });
        }
        if (targets.length) { G.audio.play('zap'); G.fx.shake(0.15); }
      }
    }
    // burning enemies
    for (const e of G.enemies.list) {
      if (!e.alive || !e.burnT) continue;
      e.burnT -= dt; e.burnTick = (e.burnTick || 0) - dt;
      if (e.burnTick <= 0) { e.burnTick = 0.5; C.damageEnemy(e, e.burnDps * 0.5, { src: 'burn', raw: true }); }
      if (Math.random() < 0.3 * G.fx.quality) G.fx.spawn(e.x + (Math.random() - 0.5), 0.6 + Math.random(), e.z + (Math.random() - 0.5), 0, 2, 0, 0.4, 0.4, 0.05, G.hex('#ff7a2a'), 0, -1);
      if (e.burnT <= 0) { e.burnT = 0; e.burnDps = 0; }
    }
  };

  // called by enemies.kill
  C.onKill = function (e, o) {
    const P = G.player, S = P.stats;
    if (S.killHeal) P.heal(S.killHeal, true);
    if (S.deathBlast && !(o && o.src === 'blast')) {
      G.fx.ring(e.x, e.z, 0.3, 3, 0.3, G.hex('#ff9a4a'), 1);
      for (const t of G.enemies.list) if (t !== e && t.alive && !t.spawning && G.dist(e.x, e.z, t.x, t.z) < 3 + t.r) C.damageEnemy(t, S.deathBlast, { src: 'blast', raw: true, noProc: true });
    }
    if (S.emberStorm) {
      for (let k = 0; k < S.emberStorm * 1; k++) {
        const a = Math.random() * Math.PI * 2;
        C.shot({ x: e.x, z: e.z, y: 1.2, vx: Math.sin(a) * 12, vz: Math.cos(a) * 12, r: 0.35, dmg: 14, owner: 'player', life: 2, pierce: 0, color: '#ffe08a', size: 0.4, kind: 'storm', homing: 7 });
      }
    }
    if (S.magma && e.burnT > 0) {
      for (const t of G.enemies.list) if (t !== e && t.alive && G.dist(e.x, e.z, t.x, t.z) < 4.5) { t.burnDps = Math.max(t.burnDps || 0, e.burnDps); t.burnT = 3; }
      G.fx.burst(e.x, 0.8, e.z, G.hex('#ff6a1a'), { n: 18, speed: 6, up: 0.4, life: 0.5, size: 0.4 });
    }
  };
})();
