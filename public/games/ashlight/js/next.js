// 烬灯 ASHLIGHT — expansion integration: 雾林钟塔 region, new foes, NPCs, stone lamps, bell,
// darkness, weather, ghost/messages/bloodstains, achievements, NG+/boss-rush hooks.
// Hooks existing systems by wrapping; shared files keep only script tags.
(function () {
  const G = window.G;
  const N = G.next;
  const tw = (t) => G.world.toWorld(t);
  const D = () => G.souls.data();
  const ext = () => N.ensureExt(D());
  const save = () => { if (!G.souls.trial) G.save.write(); };
  N.save = save; N.ext = ext;
  N.achieve = function (id) {
    const e = ext(); if (e.achievements.includes(id)) return;
    e.achievements.push(id); save();
    const a = N.ACHIEVEMENTS.find((x) => x.id === id);
    if (a) G.ui.toast('成就解锁：' + a.name, 'good');
    G.audio.play('relic', 0.8);
  };

  // ---------------------------------------------------------------- region 2 map expansion
  function expandLevel(L) {
    if (L._region2) return L;
    const W = L.W, newH = 150;
    const grow = (arr, Ctor, fill) => {
      const n = new Ctor(W * newH); if (fill != null) n.fill(fill);
      n.set(arr.subarray(0, W * Math.min(L.H, newH))); return n;
    };
    L.tiles = grow(L.tiles, Uint8Array); L.roomId = grow(L.roomId, Int16Array, -1);
    L.locked = grow(L.locked, Uint8Array); L.crystal = grow(L.crystal, Uint8Array);
    L.wallH = grow(L.wallH, Float32Array); L.flow = grow(L.flow, Int16Array);
    L.H = newH;
    const idx = (x, y) => y * W + x;
    const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < L.H;
    const rng = G.makeRng(777);
    for (const [id, cx, cy, w, h, shape, name, kind] of N.REGION2_ROOMS) {
      const r = { id, cx, cy, w, h, shape, name, type: kind === 'boss' ? 'boss' : kind === 'bonfire' ? 'bonfire' : 'souls',
        links: [], cleared: true, visited: false, seen: false, cell: { x: id, y: 0 }, doors: [], tiles: [] };
      const x0 = cx - Math.floor(w / 2), y0 = cy - Math.floor(h / 2);
      r.x0 = x0; r.y0 = y0; r.x1 = x0 + w - 1; r.y1 = y0 + h - 1;
      const rx = w / 2, ry = h / 2, cut = Math.floor(Math.min(w, h) * 0.28);
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        if (!inb(x, y)) continue;
        const lx = x - x0, ly = y - y0; let ok = true;
        if (shape === 'oct') ok = Math.min(lx, w - 1 - lx) + Math.min(ly, h - 1 - ly) >= cut;
        else if (shape === 'round') { const nx = (lx + 0.5 - rx) / rx, ny = (ly + 0.5 - ry) / ry; ok = nx * nx + ny * ny <= 1.02; }
        else if (shape === 'cross') { const bx = Math.floor(w * 0.28), by = Math.floor(h * 0.28); ok = !((lx < bx || lx >= w - bx) && (ly < by || ly >= h - by)); }
        if (ok) { const i = idx(x, y); L.tiles[i] = G.world.FLOOR; L.roomId[i] = id; r.tiles.push(i); }
      }
      L.rooms[id] = r;
    }
    L.bridges = L.bridges || {};
    const carveBridge = (ax, ay, bx, by, horiz) => {
      const added = [];
      const put = (x, y) => {
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const xx = x + ox, yy = y + oy; if (!inb(xx, yy)) continue;
          const i = idx(xx, yy);
          if (L.tiles[i] === G.world.VOID) { L.tiles[i] = G.world.BRIDGE; added.push(i); }
        }
      };
      const line = (x0, y0, x1, y1) => {
        const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0); let x = x0, y = y0; put(x, y);
        while (x !== x1 || y !== y1) { if (x !== x1) x += dx; else y += dy; put(x, y); }
      };
      if (horiz) { const mx = Math.round((ax + bx) / 2); line(ax, ay, mx, ay); line(mx, ay, mx, by); line(mx, by, bx, by); }
      else { const my = Math.round((ay + by) / 2); line(ax, ay, ax, my); line(ax, my, bx, my); line(bx, my, bx, by); }
      return added;
    };
    for (const [a, b, hz, gate] of N.REGION2_LINKS) {
      const A = L.rooms[a], B = L.rooms[b];
      A.links.push(b); B.links.push(a); L.edges.push([a, b]);
      L.bridges[a + '-' + b] = carveBridge(A.cx, A.cy, B.cx, B.cy, !!hz);
      if (gate) (L._gates = L._gates || []).push({ a, b, gate, tiles: L.bridges[a + '-' + b] });
    }
    // doors for new rooms
    for (const r of L.rooms) {
      if (!r || r.id < 12) continue;
      const set = new Set();
      for (const i of r.tiles) {
        const x = i % W, y = (i / W) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = x + dx, yy = y + dy; if (!inb(xx, yy)) continue;
          const j = idx(xx, yy);
          if (L.tiles[j] === G.world.BRIDGE) set.add(j);
        }
      }
      r.doors = [...set].map((i) => ({ i, dir: 0 }));
    }
    // decor: dead trees (lantern props), rubble, grave stones as wall pillars, bell tower landmark
    for (const [id] of N.REGION2_ROOMS) {
      const r = L.rooms[id];
      for (let k = 0; k < 14; k++) {
        const x = tw(r.cx + rng.range(-r.w / 2 + 1, r.w / 2 - 1)), z = tw(r.cy + rng.range(-r.h / 2 + 1, r.h / 2 - 1));
        if (Math.hypot(x - tw(r.cx), z - tw(r.cy)) < 4) continue;
        const kind = ['lantern', 'barrel', 'crate', 'pot'][k % 4];
        L.decor.push({ type: 'prop', kind, x, z, r: rng.range(0, 6.28), s: rng.range(0.9, 1.5) });
      }
      // obstacle pillars (grave stones / dead trunks) away from centre
      for (let k = 0; k < 5; k++) {
        const x = r.cx + Math.round(rng.range(-r.w / 2 + 2, r.w / 2 - 2)), y = r.cy + Math.round(rng.range(-r.h / 2 + 2, r.h / 2 - 2));
        if (Math.hypot(x - r.cx, y - r.cy) < 3.5 || !inb(x, y)) continue;
        const i = idx(x, y);
        if (L.tiles[i] === G.world.FLOOR && L.roomId[i] === id) { L.tiles[i] = G.world.WALL; L.wallH[i] = rng.range(1.6, 4.2); }
      }
    }
    // bell tower: tall pillar ring in room 15 rim + room 14 landmark
    const C = L.rooms[17];
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const x = Math.round(C.cx + Math.cos(a) * 7.2), y = Math.round(C.cy + Math.sin(a) * 7.2);
      if (!inb(x, y)) continue; const i = idx(x, y);
      if (L.tiles[i] === G.world.FLOOR) { L.tiles[i] = G.world.WALL; L.wallH[i] = rng.range(5, 9); }
    }
    L._region2 = true;
    return L;
  }
  const _genSouls = G.world.generateSouls;
  G.world.generateSouls = function () { return expandLevel(_genSouls()); };
  N.expandLevel = expandLevel;

  // ---------------------------------------------------------------- new foe spawning / update
  const NEW_TYPES = Object.keys(N.NEW_FOES);
  N.isNewFoe = (f) => NEW_TYPES.includes(f.type);
  function spawnNew(type, x, z, room, affix) {
    let def = Object.assign({}, N.NEW_FOES[type]);
    if (affix) def = N.affixApply(def, affix);
    const ng = N.ngPlusScale(ext().ng);
    def.hp = Math.round(def.hp * ng.hp * (G.game.difficultyHp || 1));
    def.souls = Math.round(def.souls * ng.souls);
    const inst = N.foes.makeBody(G.scene, type, def.scale) || {
      root: { position: { set() {} }, rotation: { y: 0 }, setEnabled() {}, dispose() {} },
      meshes: [], nodes: new Map(), play() {}, speed() {}, update() {}, flash() {}, dispose() {},
    };
    const f = { type, def, inst, x, z, r: def.r, facing: 0, homeX: x, homeZ: z, room,
      hp: def.hp, maxHp: def.hp, poise: def.poise, poiseT: 0, alive: true, state: 'idle', t: 0, aggro: false,
      kx: 0, kz: 0, atk: null, cd: 0, summonT: 5, bellT: 7, phase: 1, summoned: false, deadT: 0, blockT: 0, glint: false, spawnT: 0, _next: true };
    if (inst.root.position) inst.root.position.set(x, 0, z);
    G.foes.list.push(f);
    if (def.boss) G.foes.boss = f;
    const e = ext(); if (!e.bestiarySeen.includes(type)) { e.bestiarySeen.push(type); save(); }
    return f;
  }
  N.spawnNew = spawnNew;

  const REGION1_SPAWNS = [
    [1, 'minion', 0, 1, 1], [1, 'minion', 4, -3, 0], [2, 'warrior', 1, 0, 0], [2, 'minion', -4, 4, 0], [2, 'minion', 4, -4, 1],
    [3, 'rogue', 4, 3, 0], [3, 'rogue', -4, 3, 0], [3, 'minion', 0, -1, 1], [5, 'mage', 0, 3, 0], [5, 'minion', -3, -1, 1], [5, 'minion', 3, -1, 1],
    [6, 'warrior', 0, 3, 0], [6, 'warrior', -4, -3, 0], [6, 'mage', 2, -6, 0], [6, 'minion', -5, 5, 1], [6, 'minion', 5, -2, 1],
    [7, 'warrior', 0, 0, 0], [9, 'rogue', 0, 2, 0],
    [10, 'exploder', -3, 3, 1], [10, 'assassin', 4, -2, 0], [10, 'minion', -1, -4, 0], [10, 'mage', 5, 3, 0],
    [11, 'brute', 3, 0, 0], [11, 'assassin', -3, 3, 1], [11, 'exploder', -4, -3, 0],
  ];
  function spawnRegion2() {
    const L = G.souls.level;
    if (!L || !L._region2 || G.souls.trial) return;
    for (const [rid, type, dx, dy, ambush, affix] of N.REGION2_SPAWNS) {
      const r = L.rooms[rid]; if (!r) continue;
      const sp = G.world.freeSpot(L, tw(r.cx + dx), tw(r.cy + dy), rid);
      if (NEW_TYPES.includes(type)) spawnNew(type, sp.x, sp.z, rid, affix);
      else {
        const f = G.foes.spawn({ type, x: sp.x, z: sp.z, room: rid, ambush: !!ambush, facing: Math.PI });
        if (affix) applyAffix(f, affix);
      }
    }
    // darkness shadow ghosts in unlit dark rooms
    const e = ext();
    for (const rid of N.DARK_ROOMS) {
      const lamp = N.STONE_LAMPS.find((l) => l.room === rid);
      if (lamp && !e.lamps.includes(lamp.id)) {
        const r = L.rooms[rid];
        const sp = G.world.freeSpot(L, tw(r.cx - 3), tw(r.cy + 3), rid);
        const g = spawnNew('ghost', sp.x, sp.z, rid, null); g._shadow = true;
      }
    }
  }
  function applyAffix(f, affix) {
    const a = N.AFFIXES[affix]; if (!a) return;
    f.def = N.affixApply(f.def, affix);
    f.hp = f.maxHp = f.def.hp; f.poise = f.def.poise;
    if (f.inst.root && G.fx) { /* elite tint handled by nameplate colour in UI */ }
  }
  N.applyAffix = applyAffix;

  const _clear = G.foes.clear;
  G.foes.clear = function () {
    _clear();
    if (G.souls.active && G.souls.level && G.souls.level._region2 && !G.souls.trial) {
      spawnRegion2();
      if (N._resting) { // resting at a region2 bonfire also refreshes region 1
        const L = G.souls.level;
        for (const [rid, type, dx, dy, ambush] of REGION1_SPAWNS) {
          const r = L.rooms[rid]; if (!r) continue;
          const sp = G.world.freeSpot(L, tw(r.cx + dx), tw(r.cy + dy), rid);
          G.foes.spawn({ type, x: sp.x, z: sp.z, room: rid, ambush: !!ambush, facing: Math.PI });
        }
      }
    }
  };

  // elite affixes + NG scaling for classic foes spawned with o.affix
  const _spawn = G.foes.spawn;
  G.foes.spawn = function (o) {
    const f = _spawn(o);
    const e = ext(); if (!e.bestiarySeen.includes(o.type)) { e.bestiarySeen.push(o.type); save(); }
    if (o.affix) applyAffix(f, o.affix);
    const ng = N.ngPlusScale(e.ng);
    if (e.ng > 0) { f.hp = f.maxHp = Math.round(f.maxHp * ng.hp); f.def = Object.assign({}, f.def, { souls: Math.round(f.def.souls * ng.souls) }); }
    return f;
  };

  // ---------------------------------------------------------------- new foe runtime
  const shots = [];
  function shoot(f, kind) {
    const H = G.hero, B = window.BABYLON;
    const y = kind === 'spit' ? 2.3 : 1.8;
    let mesh = null;
    if (B && B.MeshBuilder && !G.TEST) {
      mesh = B.MeshBuilder.CreateSphere('nfShot', { diameter: kind === 'spit' ? 0.5 : 0.42, segments: 8 }, G.scene);
      mesh.material = G.glowMat(G.scene, 'nf_shot_' + kind, G.hex(kind === 'spit' ? '#9ad870' : '#ffd36b'), 1.5);
      mesh.isPickable = false; mesh.position.set(f.x, y, f.z);
    }
    const d = Math.hypot(H.x - f.x, H.z - f.z), sp = kind === 'spit' ? f.def.spit.speed : f.def.bolt.speed;
    const t = d / sp;
    shots.push({ mesh, x: f.x, y, z: f.z, vx: (H.x - f.x) / t, vz: (H.z - f.z) / t,
      vy: kind === 'spit' ? 0.5 * 9.8 * t - (y - 1) / t : 0, life: t + 1.2,
      dmg: kind === 'spit' ? f.def.spit.dmg : f.def.bolt.dmg, poison: kind === 'spit' ? f.def.spit.poison : 0, src: f });
    G.audio.play('enemyShot', 0.6);
  }
  function updateShots(dt, L) {
    const H = G.hero;
    for (const s of shots) {
      s.life -= dt; s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt; s.vy -= 9.8 * dt;
      if (s.mesh) s.mesh.position.set(s.x, Math.max(0.25, s.y), s.z);
      if (G.world.shotBlocked(L, s.x, s.z) || s.y < 0.15) s.life = 0;
      else if (H.alive && Math.hypot(H.x - s.x, H.z - s.z) < 0.75 && Math.abs(s.y - 1) < 1.3) {
        const r = H.takeHit({ dmg: s.dmg, x: s.x - s.vx * 0.1, z: s.z - s.vz * 0.1, proj: true, knock: 5, src: s.src });
        if (r !== 'dodged') { s.life = 0; if (s.poison) { N.poisonT = 6; N.poisonDps = s.poison; G.ui.toast('中毒了！用解毒丸', 'warn'); } }
      }
      if (s.life <= 0 && s.mesh) s.mesh.dispose();
    }
    for (let i = shots.length - 1; i >= 0; i--) if (shots[i].life <= 0) shots.splice(i, 1);
  }

  // a hit that lands a moment after its swing: check range and facing again when it lands
  function hitHeroNow(f, dmg, reach, arc, knock) {
    const H = G.hero;
    if (!H.alive) return;
    const dist = Math.hypot(H.x - f.x, H.z - f.z), ang = G.angTo(f.x, f.z, H.x, H.z);
    if (dist < reach && Math.abs(G.angDiff(f.facing, ang)) < arc)
      H.takeHit({ dmg: Math.round(dmg * N.ngPlusScale(ext().ng).dmg), x: f.x, z: f.z, knock: knock || 8, src: f });
  }
  N.hitHeroNow = hitHeroNow;

  function updateNewFoe(f, dt, L) {
    const H = G.hero;
    f.inst.update(dt);
    if (!f.alive) {
      f.deadT += dt;
      if (f.inst.root.position) f.inst.root.position.y = -Math.max(0, f.deadT - 2.2) * 0.8;
      if (f.deadT > 4.4) { f.inst.dispose(); f.gone = true; }
      return;
    }
    f.poiseT += dt; if (f.poiseT > 4) f.poise = Math.min(f.def.poise, f.poise + f.def.poise * dt * 0.5);
    const dist = Math.hypot(H.x - f.x, H.z - f.z);
    const ang = G.angTo(f.x, f.z, H.x, H.z);
    const aheadX = f.x + Math.sin(f.chargeDir || f.facing) * (f.r + 0.7), aheadZ = f.z + Math.cos(f.chargeDir || f.facing) * (f.r + 0.7);
    const out = N.foes.step(f, { dist, los: dist < 4 || G.world.los(L, f.x, f.z, H.x, H.z),
      safe: G.souls.safeAt(H.x, H.z), wallAhead: G.world.blockedAt(L, aheadX, aheadZ), dt, ang, rand: Math.random(),
      summonedAlive: G.foes.list.filter((q) => q.alive && q.summoned).length });
    if (out.telegraph && !f._glinted) {
      f._glinted = true;
      // the watcher's sweep and slam: a ground circle that fills over the windup shows the reach
      if (f.type === 'bellkeeper' && (f.pending === 'sweep' || f.pending === 'slam') && G.fx.telegraph) {
        const cue = G.fx.telegraph({ x: f.x, z: f.z, r: f.pending === 'slam' ? 4.2 : 4.6, time: f.windup, color: G.hex(f.pending === 'slam' ? '#ff712d' : '#ffb35a') });
        if (cue && cue.root) cue.root.position.y = 0.09;
      }
      G.fx.spawn(f.x, 2.0 * f.def.scale, f.z, 0, 0, 0, 0.25, 0.5, 1.4, G.hex('#fff3c4'), 0, 0);
      G.audio.play('telegraph', f.def.boss ? 0.7 : 0.4);
    }
    if (!out.telegraph) f._glinted = false;
    if (out.crashed) { G.fx.shake(0.35); G.audio.play('boom', 0.5); G.ui.toast(f.def.name + ' 撞墙眩晕了！', 'good'); }
    // facing + movement
    if (f.state === 'windup' || f.state === 'chase') {
      const d = G.angDiff(f.facing, ang);
      f.facing += G.clamp(d, -3.2 * dt, 3.2 * dt);
    }
    let vx = 0, vz = 0;
    if (out.move === 'chase') { vx = Math.sin(f.facing) * out.speed; vz = Math.cos(f.facing) * out.speed; }
    else if (out.move === 'strafe') { const a = f.facing + Math.PI / 2 * (f._strafeDir || 1); vx = Math.sin(a) * out.speed * 0.7; vz = Math.cos(a) * out.speed * 0.7; }
    else if (out.move === 'charge' || out.move === 'dive') { vx = Math.sin(f.chargeDir) * out.speed; vz = Math.cos(f.chargeDir) * out.speed; }
    if (vx || vz || f.kx || f.kz) G.world.move(L, f, (vx + f.kx) * dt, (vz + f.kz) * dt);
    f.kx = G.damp(f.kx, 0, 8, dt); f.kz = G.damp(f.kz, 0, 8, dt);
    const bobY = f.def.fly ? 0.55 + Math.sin(performance.now() / 420 + f.homeX) * 0.18 : 0;
    if (f.inst.root.position) f.inst.root.position.set(f.x, bobY, f.z);
    if (f.inst.root.rotation) f.inst.root.rotation.y = f.facing;
    // the leap in flight: lerp to the mark with an arc; land with a shockwave
    if (f.leap) {
      const lp = f.leap; lp.t += dt;
      const k = Math.min(1, lp.t / lp.dur), e = k * k * (3 - 2 * k);
      G.world.move(L, f, G.lerp(lp.fx, lp.tx, e) - f.x, G.lerp(lp.fz, lp.tz, e) - f.z);
      if (f.inst.root.position) f.inst.root.position.set(f.x, Math.sin(Math.PI * k) * 3.2, f.z);
      if (k >= 1) {
        f.leap = null;
        if (f.leapCue) { f.leapCue.alive = false; if (f.leapCue.root) f.leapCue.root.setEnabled(false); f.leapCue = null; }
        G.fx.ring(lp.tx, lp.tz, 0.3, 4.6, 0.55, G.hex('#ffb35a'), 1); G.fx.shake(0.5); G.audio.play('boom', 0.9);
        G.fx.burst(lp.tx, 0.3, lp.tz, G.hex('#d9c8b0'), { n: 30, speed: 9, up: 0.6, life: 0.6, size: 0.4, grav: 14 });
        if (H.alive && Math.hypot(H.x - lp.tx, H.z - lp.tz) < 4.6) H.takeHit({ dmg: 40, x: lp.tx, z: lp.tz, knock: 16, parryable: false, src: f });
        if (f.inst.root.position) f.inst.root.position.y = 0;
      }
    }
    // attacks landing
    const hitHero = (dmg, reach, arc, knock) => {
      if (H.alive && dist < reach && Math.abs(G.angDiff(f.facing, ang)) < arc) {
        H.takeHit({ dmg: Math.round(dmg * N.ngPlusScale(ext().ng).dmg), x: f.x, z: f.z, knock: knock || 8, src: f });
      }
    };
    switch (out.attack) {
      case 'bite': hitHero(f.def.bite.dmg, f.def.bite.reach + 0.6, 1.0); G.audio.play('swing', 0.5); break;
      case 'charge': G.audio.play('roar', 0.5); break;
      case 'dive': G.audio.play('swing', 0.6); N.later(0.26, () => { if (f.alive) hitHeroNow(f, f.def.dive.dmg, 2.4, 1.4, 10); }); break;
      case 'spit': case 'bolt': shoot(f, out.attack); break;
      case 'summon': {
        G.audio.play('portal', 0.7);
        for (let i = 0; i < f.def.summon.n; i++) {
          const sp = G.world.freeSpot(L, f.x + (i ? 2.4 : -2.4), f.z + 1.5, f.room);
          const m = G.foes.spawn({ type: 'minion', x: sp.x, z: sp.z, room: f.room, facing: ang });
          m.summoned = true; m.aggro = true; m.state = 'rise'; m.t = 0;
        }
        break;
      }
      case 'bell': {
        G.audio.play('portal', 1.2); G.fx.shake(0.5);
        G.fx.ring(f.x, f.z, 0.5, 9, 0.9, G.hex('#ffc552'), 1);
        G.ui.toast('雾钟敲响了！', 'warn');
        if (H.alive && dist < 9) H.takeHit({ dmg: 12, x: f.x, z: f.z, knock: 16, parryable: false, src: f });
        for (let i = 0; i < (f.phase === 2 ? 2 : 1); i++) {
          const sp = G.world.freeSpot(L, f.x + (i ? 4 : -4), f.z - 3, f.room);
          const g = spawnNew('ghost', sp.x, sp.z, f.room, null); g.summoned = true; g.aggro = true;
        }
        break;
      }
      // the windup already showed the tell (glint, sound and a ground circle), so these land now
      case 'sweep': {
        G.audio.play('swing', 0.9); G.fx.shake(0.2);
        for (let i = -9; i <= 9; i++) { const a = f.facing + i * 0.2; G.fx.spawn(f.x + Math.sin(a) * 4.2, 1.2, f.z + Math.cos(a) * 4.2, Math.sin(a) * 3, 0.6, Math.cos(a) * 3, 0.3, 0.4, 0, G.hex('#ffc976'), 0, 0); }
        hitHero(34, 4.6, 1.8, 14);
        break;
      }
      case 'slam':
        G.audio.play('swing', 0.9);
        G.fx.ring(f.x, f.z, 0.3, 4.2, 0.5, G.hex('#ffb35a'), 1); G.fx.shake(0.4); G.audio.play('boom', 0.8);
        if (H.alive && dist < 4.2) H.takeHit({ dmg: 38, x: f.x, z: f.z, knock: 14, parryable: false, src: f });
        break;
      case 'leap': {
        // a real jump: it rises, flies to where Bubu stood when it left the ground, and lands on a marked circle
        const tx = H.x, tz = H.z, dur = 0.95;
        f.leap = { fx: f.x, fz: f.z, tx, tz, t: 0, dur };
        f.leapCue = G.fx.telegraph ? G.fx.telegraph({ x: tx, z: tz, r: 4.6, time: dur, color: G.hex('#ff712d') }) : null;
        G.audio.play('roar', 0.7); G.audio.play('telegraph', 0.7);
        break;
      }
    }
    // contact damage while charging/diving
    if ((f.state === 'charge' || f.state === 'dive') && H.alive && dist < f.r + H.r + 0.25 && !f._contactHit) {
      f._contactHit = true;
      H.takeHit({ dmg: f.state === 'charge' ? f.def.charge.dmg : f.def.dive.dmg, x: f.x, z: f.z, knock: 13, src: f });
    }
    if (f.state !== 'charge' && f.state !== 'dive') f._contactHit = false;
  }

  // Delayed hits run on game time: they wait while the game is paused, and a hitstop stretches them like everything else.
  const later = [];
  N.later = function (sec, fn) { later.push({ t: sec, fn }); };
  N.clearLater = function () { later.length = 0; };
  function runLater(dt) {
    for (let i = 0; i < later.length; i++) later[i].t -= dt;
    for (let i = 0; i < later.length; i++) {
      if (later[i].t > 0) continue;
      const fn = later[i].fn; later.splice(i--, 1);
      try { fn(); } catch (err) { if (G.TEST) throw err; }
    }
  }

  const _foesUpdate = G.foes.update;
  G.foes.update = function (dt, L) {
    runLater(dt);
    const mine = G.foes.list.filter((f) => f._next);
    if (mine.length) G.foes.list = G.foes.list.filter((f) => !f._next);
    _foesUpdate(dt, L);
    if (mine.length) {
      for (const f of mine) updateNewFoe(f, dt, L);
      G.foes.list.push(...mine.filter((f) => !f.gone));
    }
    updateShots(dt, L);
    N.tick(dt, L);
  };

  // ---------------------------------------------------------------- interactable builders
  function meshAt(kind, x, z, hex, s, rotY) {
    const B = window.BABYLON;
    if (!B || !B.MeshBuilder || G.TEST) return [];
    const M = B.MeshBuilder, sc = G.scene, out = [];
    const mat = (h, glow) => glow ? G.glowMat(sc, 'nx_' + h, G.hex(h), 1.2)
      : G.stdMat(sc, 'nx_' + h, { diffuse: G.hex(h).scale(0.55), emissive: G.hex(h).scale(0.36), specular: new B.Color3(0.08, 0.08, 0.08) });
    const add = (m, h, dx, y, dz, glow) => { m.material = mat(h, glow); m.position.set(x + dx, y, z + dz); m.isPickable = false; out.push(m); return m; };
    s = s || 1;
    if (kind === 'bonfire') {
      add(M.CreateCylinder('nxbf', { diameterTop: 1.1 * s, diameterBottom: 1.6 * s, height: 0.7, tessellation: 9 }, sc), '#8a7a72', 0, 0.35, 0);
      add(M.CreateSphere('nxflame', { diameter: 0.75 * s, segments: 8 }, sc), '#ffb35a', 0, 1.05, 0, true).scaling.y = 1.5;
      add(M.CreateCylinder('nxsword', { height: 1.5, diameterTop: 0.03, diameterBottom: 0.12, tessellation: 4 }, sc), '#c9d4e8', 0.15, 1.15, 0).rotation.z = 0.35;
    } else if (kind === 'lamp') {
      add(M.CreateCylinder('nxlampPost', { height: 1.7, diameterTop: 0.32, diameterBottom: 0.5, tessellation: 7 }, sc), '#9a8a9a', 0, 0.85, 0);
      add(M.CreateBox('nxlampBox', { width: 0.62, height: 0.62, depth: 0.62 }, sc), hex || '#5a4a6a', 0, 1.95, 0, !!hex);
      add(M.CreateCylinder('nxlampRoof', { height: 0.4, diameterTop: 0.08, diameterBottom: 0.85, tessellation: 4 }, sc), '#6a5a7a', 0, 2.45, 0);
    } else if (kind === 'npc') {
      add(M.CreateCylinder('nxnpc', { height: 1.55, diameterTop: 0.55, diameterBottom: 0.95, tessellation: 9 }, sc), hex || '#b8a6d9', 0, 0.78, 0);
      add(M.CreateSphere('nxnpcHead', { diameter: 0.66, segments: 10 }, sc), '#f2e2d0', 0, 1.85, 0);
      add(M.CreateCylinder('nxnpcHat', { height: 0.55, diameterTop: 0.1, diameterBottom: 0.8, tessellation: 9 }, sc), hex || '#b8a6d9', 0, 2.3, 0);
      add(M.CreateSphere('nxnpcLamp', { diameter: 0.34, segments: 8 }, sc), '#ffd36b', 0.55, 1.25, 0.2, true);
    } else if (kind === 'chest') {
      add(M.CreateBox('nxchest', { width: 1.15, height: 0.65, depth: 0.8 }, sc), '#8a5a3a', 0, 0.33, 0);
      add(M.CreateBox('nxchestLid', { width: 1.2, height: 0.28, depth: 0.85 }, sc), '#a8744a', 0, 0.78, 0);
      add(M.CreateSphere('nxchestGlow', { diameter: 0.3, segments: 8 }, sc), '#ffd36b', 0, 1.15, 0, true);
    } else if (kind === 'stone') {
      add(M.CreateBox('nxstone', { width: 0.95, height: 1.7, depth: 0.32 }, sc), '#a89ab8', 0, 0.85, 0).rotation.z = 0.06;
      add(M.CreateSphere('nxstoneGlow', { diameter: 0.2, segments: 6 }, sc), '#8fd0ff', 0, 1.35, 0.2, true);
    } else if (kind === 'bell') {
      add(M.CreateCylinder('nxbellPost', { height: 3.4, diameter: 0.28, tessellation: 7 }, sc), '#7a4a30', -1.1, 1.7, 0);
      add(M.CreateCylinder('nxbellPost2', { height: 3.4, diameter: 0.28, tessellation: 7 }, sc), '#7a4a30', 1.1, 1.7, 0);
      add(M.CreateBox('nxbellBeam', { width: 2.9, height: 0.32, depth: 0.4 }, sc), '#8a5a3a', 0, 3.5, 0);
      add(M.CreateCylinder('nxbell', { height: 1.5, diameterTop: 0.65, diameterBottom: 1.35, tessellation: 14 }, sc), '#ffc552', 0, 2.55, 0);
    } else if (kind === 'gate') {
      // barred gate: frame + vertical bars, rotated to block the bridge (rotY from caller)
      const rot = rotY || 0, cos = Math.cos(rot), sin = Math.sin(rot);
      const gadd = (m, h, dx, y, dz) => { const r = add(m, h, dx * cos + dz * sin, y, -dx * sin + dz * cos); r.rotation.y = rot; return r; };
      const frame = hex || '#5a4a6a';
      gadd(M.CreateBox('nxgateTop', { width: 3.6, height: 0.4, depth: 0.4 }, sc), frame, 0, 3.3, 0);
      gadd(M.CreateBox('nxgateMid', { width: 3.6, height: 0.25, depth: 0.3 }, sc), frame, 0, 1.7, 0);
      for (const sx of [-1.7, 1.7]) gadd(M.CreateBox('nxgatePost', { width: 0.4, height: 3.5, depth: 0.45 }, sc), frame, sx, 1.75, 0);
      for (let i = -3; i <= 3; i++) gadd(M.CreateCylinder('nxgateBar', { height: 3.2, diameter: 0.13, tessellation: 6 }, sc), '#8a7a9a', i * 0.48, 1.6, 0);
      gadd(M.CreateSphere('nxgateLock', { diameter: 0.42, segments: 8 }, sc), '#ffd36b', 0, 1.7, 0.3);
    } else if (kind === 'orb') {
      add(M.CreateSphere('nxorb', { diameter: 0.45, segments: 8 }, sc), hex || '#ffd36b', 0, 0.85, 0, true);
    }
    return out;
  }
  const addIt = (o) => G.game._.addInteract(Object.assign({ persistent: true, meshes: [] }, o));

  function restAt(bf) {
    const e = ext(), P = G.hero;
    const first = !D().lit.includes(bf.room);
    if (first) D().lit.push(bf.room);
    D().bonfire = bf.room;
    P.hp = P.maxHp; P.st = P.maxSt; P.flasks = P.flasksMax = D().flasksMax;
    N.poisonT = 0;
    N._resting = true; G.foes.clear(); N._resting = false;
    if (bf.room === 12) { e.region2 = true; N.achieve('forest'); }
    if (bf.room === 16) e.npc.knightStage = Math.max(e.npc.knightStage, 2);
    save();
    G.audio.play('heal', 0.9);
    if (first) { G.souls.bigText && G.souls.bigText('灯火已点燃', 'lit'); N.achieve('first_bonfire'); }
    G.souls.openBonfire(bf);
  }
  N.restAt = restAt;

  function buildRegion2Interactables(L) {
    const e = ext();
    // bonfires (also register into souls list so respawn/travel work)
    for (const b of N.REGION2_BONFIRES) {
      const r = L.rooms[b.room];
      const bf = { room: b.room, name: b.name, x: tw(r.cx), z: tw(r.cy) + (b.afterBoss ? 6 : 0), afterBoss: b.afterBoss };
      if (!G.souls.bonfires.some((q) => q.room === b.room)) G.souls.bonfires.push(bf);
      bf.it = addIt({ kind: 'bonfire2', x: bf.x, z: bf.z, r: 2.7, h: 2.6,
        label: D().lit.includes(b.room) ? '在篝火旁休息' : '点燃篝火',
        meshes: meshAt('bonfire', bf.x, bf.z),
        update(o) { o.noUse = b.afterBoss && !e.bellDead; o.label = D().lit.includes(b.room) ? '在篝火旁休息' : '点燃篝火'; },
        use() { restAt(bf); } });
    }
    // stone lamps
    for (const lamp of N.STONE_LAMPS) {
      const r = L.rooms[lamp.room], x = tw(r.cx + lamp.dx), z = tw(r.cy + lamp.dy);
      const lit = e.lamps.includes(lamp.id);
      addIt({ kind: 'stonelamp', x, z, r: 2.4, h: 2.8, label: lit ? lamp.name + '（已点亮）' : '点亮' + lamp.name,
        meshes: meshAt('lamp', x, z, lit ? '#ffd36b' : null),
        use(o) {
          if (e.lamps.includes(lamp.id)) { G.ui.toast('石灯静静亮着，雾退开了一些'); return; }
          e.lamps.push(lamp.id); save(); G.audio.play('relic');
          G.fx.burst(x, 2, z, G.hex('#ffd36b'), { n: 36, speed: 5, up: 2, life: 1, size: 0.35, grav: -1 });
          G.ui.toast(lamp.name + ' 点亮了（' + e.lamps.length + '/5）', 'good');
          o.label = lamp.name + '（已点亮）';
          if (e.lamps.length >= 5) N.achieve('all_lamps');
          checkHiddenEnding();
        } });
    }
    // lore tablets
    for (const lore of N.LORE) {
      const r = L.rooms[lore.room], x = tw(r.cx + lore.dx), z = tw(r.cy + lore.dy);
      addIt({ kind: 'lore', x, z, r: 2.2, h: 2.2, label: '读' + lore.name, meshes: meshAt('stone', x, z),
        use() {
          G.ui.toast(lore.text, 'relic');
          if (!e.loreRead.includes(lore.id)) { e.loreRead.push(lore.id); save(); if (e.loreRead.length >= N.LORE.length) N.achieve('lore_all'); }
        } });
    }
    // items / chests
    for (const it of N.REGION2_ITEMS) {
      if (D().items.includes('nx_' + it.id)) continue;
      const r = L.rooms[it.room], x = tw(r.cx + it.dx), z = tw(r.cy + it.dy);
      addIt({ kind: 'nxitem', x, z, r: 2.2, h: 2, label: '拾取' + it.name,
        meshes: meshAt(it.chest ? 'chest' : 'orb', x, z),
        use(o) {
          D().items.push('nx_' + it.id);
          if (it.id === 'spear' || it.id === 'daggers') { if (!e.weaponsOwned.includes(it.id)) e.weaponsOwned.push(it.id); }
          else if (it.id.startsWith('charm_')) { if (!e.charmsOwned.includes(it.id)) e.charmsOwned.push(it.id); }
          else if (it.id.startsWith('mat')) e.mats += 1;
          else if (it.id === 'firepot1') e.consumables.firepot += 2;
          save(); G.audio.play('relic'); G.ui.toast(it.text, 'good');
          G.fx.burst(x, 1.2, z, G.hex('#ffd36b'), { n: 30, speed: 5, up: 2, life: 0.9, size: 0.3, grav: -1 });
          G.game._.disposeInteract(o); o.noUse = true; o.r = 0;
        } });
    }
    // gates: shortcut / hidden wall / fog
    for (const gDef of L._gates || []) {
      const tiles = gDef.tiles;
      const mid = tiles[Math.floor(tiles.length / 2)];
      const x = tw(mid % L.W), z = tw((mid / L.W) | 0);
      const opened = gDef.gate === 'hidden' ? e.hiddenWall : gDef.gate === 'shortcut' ? e['gate_' + gDef.a + '_' + gDef.b] : e.bellDead;
      if (!opened && gDef.gate !== 'fog') for (const i of tiles) L.locked[i] = 1;
      if (gDef.gate === 'fog') {
        addIt({ kind: 'fog2', x, z, r: 3, h: 3, label: '穿过雾门', meshes: [],
          update(o) { o.noUse = e.bellDead || N.inBoss2; },
          use() { enterBoss2(x, z); } });
      } else {
        addIt({ kind: 'gate2', x, z, r: 3, h: 3.4,
          label: gDef.gate === 'hidden' ? '可疑的墙壁' : '打开捷径铁门',
          meshes: meshAt('gate', x, z, gDef.gate === 'hidden' ? '#6a5a7a' : '#4a3a5a', 1,
            Math.atan2(L.rooms[gDef.b].cx - L.rooms[gDef.a].cx, L.rooms[gDef.b].cy - L.rooms[gDef.a].cy)),
          update(o) { o.noUse = gDef.gate === 'hidden' ? e.hiddenWall : !!e['gate_' + gDef.a + '_' + gDef.b]; },
          use(o) {
            if (gDef.gate === 'hidden') { e.hiddenWall = true; G.ui.toast('隐藏墙打开了！', 'good'); }
            else { e['gate_' + gDef.a + '_' + gDef.b] = true; G.ui.toast('捷径打开了', 'good'); }
            for (const i of tiles) L.locked[i] = 0;
            L.flowFrom = -1; save(); G.audio.play('door'); G.fx.shake(0.3);
            G.game._.disposeInteract(o); o.noUse = true; o.r = 0;
          } });
      }
    }
    // the great bell (tactical point in 钟塔前庭)
    {
      const r = L.rooms[16], x = tw(r.cx + 4), z = tw(r.cy - 4);
      addIt({ kind: 'bell', x, z, r: 3, h: 3.8, label: '敲响雾钟', meshes: meshAt('bell', x, z),
        use() { ringBell(x, z, 16); } });
    }
    // NPCs
    buildNPCs(L);
    // messages & bloodstains from previous runs
    for (const m of e.messages.slice(-12)) {
      addIt({ kind: 'message', x: m.x, z: m.z, r: 2, h: 1.4, label: '读留言', meshes: meshAt('orb', m.x, m.z, '#b7a2ff'),
        use() { G.ui.toast('「' + m.text + '」', 'relic'); } });
    }
    for (const b of e.bloodstains.slice(-6)) {
      addIt({ kind: 'blood', x: b.x, z: b.z, r: 2, h: 1.2, label: '触摸血迹', meshes: meshAt('orb', b.x, b.z, '#ff7a90'),
        use() { G.ui.toast('布布曾在这里倒下……' + (b.cause || ''), 'warn'); G.audio.play('boop', 0.5); } });
    }
  }

  function ringBell(x, z, radius) {
    G.audio.play('portal', 1.1); G.fx.shake(0.45);
    G.fx.ring(x, z, 0.5, radius, 1.1, G.hex('#ffc552'), 1);
    let n = 0;
    for (const f of G.foes.list) {
      if (!f.alive || f.def.boss) continue;
      if (Math.hypot(f.x - x, f.z - z) < radius) {
        f.aggro = true;
        if (f._next) { f.state = 'stagger'; f.t = 0; f.stunDur = 2.2; }
        else if (G.foes.parried) G.foes.parried(f);
        n++;
      }
    }
    const boss = G.foes.list.find((f) => f.alive && f.type === 'bellkeeper');
    if (boss && Math.hypot(boss.x - x, boss.z - z) < radius + 8) {
      boss.state = 'stagger'; boss.t = 0; boss.stunDur = 2.6;
      G.ui.toast('钟声打断了守望者！靠近处决', 'good');
    } else G.ui.toast(n ? '钟声震晕了 ' + n + ' 个敌人' : '钟声在雾里传得很远');
  }
  N.ringBell = ringBell;

  function buildNPCs(L) {
    const e = ext();
    const spots = { smith: [0, -4.5, -3.5, '#e8a87a'], merchant: [12, 4.5, -3, '#9ad8c8'] };
    for (const npc of N.NPCS) {
      let room, dx, dy, hex;
      if (npc.id === 'knight') {
        const stop = N.KNIGHT_STOPS[Math.min(e.npc.knightStage, N.KNIGHT_STOPS.length - 1)];
        room = stop.room; dx = 3.5; dy = -3; hex = '#a8c8e8';
      } else { [room, dx, dy, hex] = spots[npc.id]; }
      const r = L.rooms[room]; if (!r) continue;
      const x = tw(r.cx + dx), z = tw(r.cy + dy);
      addIt({ kind: 'npc_' + npc.id, x, z, r: 2.8, h: 2.6, label: '和' + npc.name + '说话',
        meshes: meshAt('npc', x, z, hex),
        use() {
          if (npc.id === 'smith') N.ui && N.ui.smith();
          else if (npc.id === 'merchant') N.ui && N.ui.merchant();
          else knightTalk();
        } });
    }
  }
  function knightTalk() {
    const e = ext();
    const stage = Math.min(e.npc.knightStage, N.KNIGHT_STOPS.length - 1);
    const stop = N.KNIGHT_STOPS[stage];
    G.ui.toast('流浪骑士：「' + stop.line + '」', 'relic');
    G.audio.play('ui');
    if (stop.reward && !e.charmsOwned.includes(stop.reward)) {
      e.charmsOwned.push(stop.reward);
      G.ui.toast('获得护符：小钟护符', 'good');
      if (e.charmsOwned.length >= N.CHARMS.length) N.achieve('collector');
    }
    save();
  }

  function enterBoss2(fx, fz) {
    const L = G.souls.level, r = L.rooms[17], P = G.hero;
    if (N.inBoss2) return;
    N.inBoss2 = true;
    const a = G.angTo(fx, fz, tw(r.cx), tw(r.cy));
    P.x = fx + Math.sin(a) * 4.5; P.z = fz + Math.cos(a) * 4.5; P.facing = a; P.vx = P.vz = P.kx = P.kz = 0;
    G.souls.cam.yaw = a; G.souls.cam.snap = true;
    const bx = tw(r.cx) + Math.sin(a) * 5, bz = tw(r.cy) + Math.cos(a) * 5;
    const b = spawnNew('bellkeeper', bx, bz, 17, null);
    b.aggro = true; b.facing = a + Math.PI;
    G.ui.setBoss(b);
    if (G.audio.ready) G.audio.setMusic(L.biome, 'boss');
    G.audio.play('roar', 1.3); G.fx.shake(0.6);
    G.ui.banner('雾钟守望者', '钟里的影子', 2.2);
  }
  N.enterBoss2 = enterBoss2;

  function checkHiddenEnding() {
    const e = ext();
    if (N.hiddenEndingReady(e) && !e.hiddenEnd) {
      e.hiddenEnd = true; save();
      N.achieve('hidden_end');
      G.souls.bigText && G.souls.bigText('雾散之夜', 'win');
      G.ui.toast('五盏石灯全亮，雾散了。一二：「布布，我们把光找回来了！」', 'good');
    }
  }

  // ---------------------------------------------------------------- weapons / build application
  const BASE_MOVES = {};
  N.applyWeapon = function () {
    const e = ext(), S = G.heroCtl;
    if (!S || !S.MOVES) return;
    if (!BASE_MOVES.l1) for (const k in S.MOVES) BASE_MOVES[k] = Object.assign({}, S.MOVES[k]);
    const w = N.WEAPONS2[e.weapon] || N.WEAPONS2.blade;
    const mul = N.weaponDmgMul(e.weaponLv[e.weapon] || 0);
    for (const k of ['l1', 'l2', 'l3', 'heavy', 'run', 'roll']) {
      const src = (w.moves && w.moves[k]) || BASE_MOVES[k];
      Object.assign(S.MOVES[k], src, { dmg: Math.round(src.dmg * mul) });
    }
    if (BASE_MOVES.riposte) {
      S.MOVES.riposte.dmg = Math.round(BASE_MOVES.riposte.dmg * mul * (w.riposteMul || 1));
    }
    N.currentWeapon = w;
  };

  // a11y + charm damage-taken scaling, poison handled in tick
  const _takeHit = G.hero.takeHit;
  if (_takeHit) {
    G.hero.takeHit = function (o) {
      const e = ext(), fx = N.charmFx(e.charmsEq);
      const scaled = Object.assign({}, o, { dmg: Math.max(1, Math.round(o.dmg * (e.a11y.dmgTaken || 1) * (fx.dmgTakenMul || 1))) });
      return _takeHit.call(G.hero, scaled);
    };
  }

  N.useConsumable = function (id) {
    const e = ext(), P = G.hero;
    if (!e.consumables[id]) { G.ui.toast('没有这个道具了'); G.audio.play('deny'); return false; }
    const c = N.CONSUMABLES.find((x) => x.id === id);
    e.consumables[id]--; save();
    if (id === 'firepot') {
      const tx = P.x + Math.sin(P.facing) * 5, tz = P.z + Math.cos(P.facing) * 5;
      N.later(0.38, () => {
        G.fx.ring(tx, tz, 0.3, c.r, 0.5, G.hex('#ff9a3a'), 1);
        G.fx.burst(tx, 0.6, tz, G.hex('#ff9a3a'), { n: 42, speed: 8, up: 2, life: 0.8, size: 0.35, grav: 8 });
        G.audio.play('boom', 0.8); G.fx.shake(0.3);
        for (const f of G.foes.list) if (f.alive && Math.hypot(f.x - tx, f.z - tz) < c.r + f.r) G.foes.damage(f, c.dmg, { poise: 20, knock: 8 });
      });
      G.audio.play('swing', 0.6);
    } else if (id === 'knife') {
      G.audio.play('swing', 0.7);
      const t = G.foes.nearest(P.x, P.z, 13, (q) => q.state !== 'buried');
      if (t && Math.abs(G.angDiff(P.facing, G.angTo(P.x, P.z, t.x, t.z))) < 0.9) {
        N.later(0.22, () => { if (t.alive) G.foes.damage(t, c.dmg, { poise: 8, knock: 3 }); });
      } else G.ui.toast('飞刀落空了');
    } else if (id === 'antidote') {
      N.poisonT = 0; P.hp = Math.min(P.maxHp, P.hp + c.heal);
      G.fx.number(P.x, 2.3, P.z, '+' + c.heal, 'heal'); G.audio.play('heal');
    } else if (id === 'oil') {
      N.oilT = c.dur; G.ui.toast('提灯大亮，影子退开了', 'good'); G.audio.play('relic', 0.7);
    }
    return true;
  };

  // ---------------------------------------------------------------- events
  G.on('foeKilled', (f) => {
    if (!G.souls.active || G.souls.trial) return;
    const e = ext();
    if (f.def.elite || f.def.affix) {
      e.mats += 1; G.ui.toast('精英掉落：余烬钢 ×1', 'good');
      const a = N.AFFIXES[f.def.affix];
      if (a && a.explode) {
        G.fx.ring(f.x, f.z, 0.3, a.explode.r, 0.5, G.hex('#ff5a3a'), 1); G.audio.play('boom', 0.8);
        const P = G.hero;
        if (P.alive && Math.hypot(P.x - f.x, P.z - f.z) < a.explode.r) P.takeHit({ dmg: a.explode.dmg, x: f.x, z: f.z, knock: 12, parryable: false, src: f });
      }
      if (a && a.split) for (let i = 0; i < a.split; i++) {
        const sp = G.world.freeSpot(G.souls.level, f.x + (i ? 1.8 : -1.8), f.z + 1, f.room);
        const m = G.foes.spawn({ type: 'minion', x: sp.x, z: sp.z, room: f.room, facing: 0 });
        m.summoned = true; m.aggro = true;
      }
    }
    if (f.type === 'boss') N.achieve('keeper');
    if (f.type === 'bellkeeper') {
      e.bellDead = true; N.inBoss2 = false; save();
      N.achieve('bell');
      e.npc.knightStage = Math.max(e.npc.knightStage, 3);
      G.ui.setBoss(null);
      G.souls.bigText && G.souls.bigText('雾钟停歇', 'win');
      if (!D().lit.includes(17)) { /* bonfire interactable already built; rest to light it */ }
      if (G.audio.ready) G.audio.setMusic(G.souls.level.biome, 'explore');
      checkHiddenEnding();
    }
    if (N.bossRush && f.def.boss) N.bossRushNext();
    save();
  });
  G.on('parry', () => {
    if (!G.souls.active || G.souls.trial) return;
    const e = ext(); e.parries++; if (e.parries >= 10) N.achieve('parry10'); save();
  });
  G.on('heroDeath', () => {
    if (!G.souls.active || G.souls.trial) return;
    const e = ext(), P = G.hero;
    e.bloodstains.push({ x: P.x, z: P.z, cause: '余烬散落在此' });
    if (e.bloodstains.length > 8) e.bloodstains.shift();
    if (N.ghostRec && N.ghostRec.length > 10) e.ghost = N.ghostRec.slice(-600);
    N.inBoss2 = false;
    save();
  });

  // boss rush: keeper -> owl -> bellkeeper in the astral arena / boss rooms (simplified: sequential spawns)
  N.startBossRush = function () {
    N.bossRush = { stage: 0, t0: performance.now() };
    G.ui.toast('Boss Rush 开始：守灯人 → 雾钟守望者', 'good');
    const L = G.souls.level, r = L.rooms[8];
    const b = G.foes.spawn({ type: 'boss', x: tw(r.cx), z: tw(r.cy), room: 8, facing: Math.PI });
    b.aggro = true; G.ui.setBoss(b);
    G.hero.x = tw(r.cx); G.hero.z = tw(r.cy) - 10;
  };
  N.bossRushNext = function () {
    const br = N.bossRush; if (!br) return;
    br.stage++;
    if (br.stage === 1) {
      const L = G.souls.level, r = L.rooms[17];
      G.hero.x = tw(r.cx); G.hero.z = tw(r.cy) - 9;
      const b = spawnNew('bellkeeper', tw(r.cx), tw(r.cy) + 4, 17, null);
      b.aggro = true; G.ui.setBoss(b); N.inBoss2 = true;
      G.ui.toast('Boss Rush 第二战：雾钟守望者', 'warn');
    } else {
      const secs = Math.round((performance.now() - br.t0) / 1000);
      const e = ext();
      if (!e.bossRushBest || secs < e.bossRushBest) e.bossRushBest = secs;
      N.bossRush = null; N.achieve('bossrush'); save();
      G.ui.toast('Boss Rush 通关！用时 ' + secs + ' 秒', 'good');
      G.souls.bigText && G.souls.bigText('连战连捷', 'win');
    }
  };

  // ---------------------------------------------------------------- per-frame tick (called from foes.update wrapper)
  N.tick = function (dt, L) {
    if (!G.souls.active || !L || L.astral) return;
    const P = G.hero, e = ext();
    N._t = (N._t || 0) + dt;
    // poison
    if (N.poisonT > 0 && P.alive) {
      N.poisonT -= dt;
      N._poisonAcc = (N._poisonAcc || 0) + (N.poisonDps || 4) * dt;
      if (N._poisonAcc >= 5) { P.hp = Math.max(1, P.hp - Math.floor(N._poisonAcc)); N._poisonAcc = 0; G.fx.number(P.x, 2.2, P.z, '毒', 'burn'); }
    }
    if (N.oilT > 0) N.oilT -= dt;
    // darkness + weather + dynamic music, throttled
    if (N._t > 0.25) {
      N._t = 0;
      const rid = G.world.roomAt(L, P.x, P.z);
      const dark = N.DARK_ROOMS.includes(rid);
      const lampLit = !dark || e.lamps.some((id) => { const l = N.STONE_LAMPS.find((x) => x.id === id); return l && l.room === rid; });
      const sc = G.scene;
      if (sc && !G.TEST) {
        const targetFog = dark && !lampLit && !(N.oilT > 0) ? 0.045 : 0.022;
        sc.fogDensity = G.damp(sc.fogDensity, targetFog, 2, 0.25);
      }
      if (rid >= 12 && !e.region2) { e.region2 = true; save(); }
      if (rid === 13) e.npc.knightStage = Math.max(e.npc.knightStage, 1);
      // music intensity from nearby aggro
      let aggro = 0;
      for (const f of G.foes.list) if (f.alive && f.aggro && Math.hypot(f.x - P.x, f.z - P.z) < 18) aggro++;
      if (G.audio.ready) {
        G.audio.targetIntensity = G.foes.boss && G.foes.boss.alive ? 1 : Math.min(1, aggro * 0.34);
        if (G.audio.setDanger) G.audio.setDanger(P.alive && P.hp < P.maxHp * 0.3 ? 0.7 : 0);
      }
      // weather particles by region
      if (!G.TEST && P.alive) {
        const w = e.weather === 'auto' ? (rid >= 21 ? 'drowned' : rid >= 12 ? 'leaves' : 'fog') : e.weather; // r3.js draws the drowned town's drizzle
        if (w === 'rain') for (let i = 0; i < 6; i++) G.fx.spawn(P.x + (Math.random() - 0.5) * 22, 7, P.z + (Math.random() - 0.5) * 22, 0.6, -11, 0, 0.65, 0.09, 0, G.hex('#a8c8e8'), 0, 0);
        else if (w === 'leaves') for (let i = 0; i < 2; i++) G.fx.spawn(P.x + (Math.random() - 0.5) * 18, 4.5, P.z + (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 1.4, -0.9, (Math.random() - 0.5) * 1.4, 2.6, 0.16, 0, G.hex('#d9a84a'), 0, 0);
        else if (w === 'snow') for (let i = 0; i < 3; i++) G.fx.spawn(P.x + (Math.random() - 0.5) * 20, 6, P.z + (Math.random() - 0.5) * 20, (Math.random() - 0.5), -1.6, 0, 3, 0.12, 0, G.hex('#ffffff'), 0, 0);
      }
      // ghost recording
      if (P.alive && !G.souls.trial) {
        N.ghostRec = N.ghostRec || [];
        N.ghostRec.push([Math.round(P.x * 10) / 10, Math.round(P.z * 10) / 10]);
        if (N.ghostRec.length > 2400) N.ghostRec.shift();
      }
      // ghost replay orb
      if (e.ghost && e.ghost.length > 10 && !G.TEST) {
        N._ghostI = ((N._ghostI || 0) + 1) % e.ghost.length;
        const [gx, gz] = e.ghost[N._ghostI];
        if (Math.hypot(gx - P.x, gz - P.z) < 26) G.fx.spawn(gx, 1.1, gz, 0, 0.25, 0, 0.5, 0.34, 0.7, G.hex('#b7a2ff'), 0, 0);
      }
      // auto lock-on (a11y)
      if (e.a11y.autoLock && P.alive && !P.lock) {
        const t = G.foes.nearest(P.x, P.z, 11, (q) => q.aggro && q.state !== 'buried');
        if (t) P.lock = t;
      }
    }
  };

  // ---------------------------------------------------------------- start hook
  const _start = G.souls.start;
  G.souls.start = function (newGame, trialPhase, owl) {
    N.clearLater();
    _start(newGame, trialPhase, owl);
    if (owl || trialPhase) return;
    const L = G.souls.level;
    const e0 = ext(); N.applyWeapon();
    // saved a11y DOM state must apply on entry, not only when toggled in the menu
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('touch-left', e0.a11y.touchLayout === 'left');
      if (e0.photo) { e0.photo = false; document.body.classList.remove('photo-mode'); }
    }
    N.ghostRec = []; N.inBoss2 = false; N.poisonT = 0; N.clearLater();
    if (L && L._region2) buildRegion2Interactables(L);
    if (G.souls.refreshShadows) G.souls.refreshShadows();
  };
  const _leave = G.souls.leave;
  if (_leave) G.souls.leave = function () { N.inBoss2 = false; N.bossRush = null; N.clearLater(); return _leave(); };
})();
