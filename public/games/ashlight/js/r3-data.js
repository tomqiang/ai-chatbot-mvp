// 烬灯 ASHLIGHT — region 3 「沉钟水城」: data and pure foe brains (no Babylon), so headless tests can load it.
// Opens after 雾钟守望者 falls: the floor of 雾钟之庭 breaks and steps lead down into a drowned town.
// Foes: 钟壳甲虫 (bell-shelled beetle), 吊绳鬼 (hangs head-down from a beam), 溺灯人 (lurks under water).
// Boss: 沉钟巨像 (walking bell tower with a clapper hammer).
(function () {
  const G = window.G;
  const R3 = (G.r3 = G.r3 || {});

  // ---------------------------------------------------------------- map: room ids 21+ so older saves keep their ids
  // id, cx, cy, w, h, shape, name, kind   (the grid grows to 200 rows; region 2 ends near row 137)
  R3.ROOMS = [
    [21, 134, 156, 13, 13, 'oct', '沉钟渡口', 'bonfire'],
    [22, 110, 156, 15, 11, 'rect', '浸水长街', 'souls'],
    [23, 86, 156, 15, 13, 'cross', '歪楼巷', 'souls'],
    [24, 60, 164, 17, 17, 'round', '钟市广场', 'souls'],
    [25, 34, 164, 11, 11, 'oct', '旧钟坊', 'bonfire'],
    [26, 60, 188, 13, 9, 'rect', '水门回廊', 'souls'],
    [27, 100, 184, 25, 25, 'round', '沉钟之庭', 'boss'],
  ];
  // [a, b, horizontalFirst, gate]  gate 'abyss': opens when 雾钟守望者 is down; 'fog': the boss fog gate
  R3.LINKS = [
    [17, 21, 1, 'abyss'], [21, 22, 1, null], [22, 23, 1, null], [23, 24, 1, null],
    [24, 25, 1, null], [25, 26, 1, null], [26, 27, 1, 'fog'],
  ];
  R3.BONFIRES = [{ room: 21, name: '沉钟渡口' }, { room: 25, name: '旧钟坊' }, { room: 27, name: '沉钟之庭', afterBoss: true }];
  R3.WATER_ROOMS = [21, 22, 23, 24, 26, 27];
  // narrow boardwalks on posts wind through the flooded rooms (not the boss arena); off them Bubu wades
  R3.WALK_ROOMS = [21, 22, 23, 24, 26];
  R3.WALK_W = 1.7;
  R3.SINK = 0.22;          // how deep the feet go when wading
  // half-sunk bells in the water: [room, dx, dy] in tiles. Bump or hit one and it rings, calling nearby foes
  R3.BELLS = [[22, -5, 4], [23, 3, -3], [24, 6, -2], [24, -6, -1], [26, 4, 4]];
  R3.BELL = { r: 1.3, hitR: 2.4, call: 16, cd: 6 };
  R3.segDist = function (px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = L2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0;
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
  };
  // [room, type, dx, dy, extra]  hangers need a beam overhead; drowned wait under the water
  R3.SPAWNS = [
    [22, 'shell', 3, 1], [22, 'hanger', -3, 0], [22, 'minion', 5, -3],
    [23, 'hanger', 0, -3], [23, 'hanger', -4, 3], [23, 'drowned', 4, 2],
    [24, 'shell', -4, 3], [24, 'shell', 4, -4], [24, 'drowned', 0, 5], [24, 'rogue', 5, 4],
    [26, 'drowned', -3, 0], [26, 'hanger', 3, -1], [26, 'shell', 0, 2],
  ];
  R3.ITEMS = [
    { id: 'r3_mat1', room: 23, dx: 5, dy: -4, name: '余烬钢', text: '获得余烬钢 ×1' },
    { id: 'r3_flask', room: 24, dx: -6, dy: -5, name: '铜钟碎片', text: '原素瓶上限 +1', chest: true },
    { id: 'r3_mat2', room: 26, dx: -4, dy: 2, name: '余烬钢', text: '获得余烬钢 ×2', n: 2 },
  ];
  R3.LORE = [
    { id: 'r3_lore1', room: 21, dx: 4, dy: -3, name: '渡口石碑', text: '「钟声沉进水里那天，城就跟着沉下去了。」' },
    { id: 'r3_lore2', room: 24, dx: 6, dy: 4, name: '钟市告示', text: '「铸钟人收工：钟楼的大钟自己走下来了。勿近水门。」' },
  ];

  // ---------------------------------------------------------------- foes
  R3.FOES = {
    shell: { name: '钟壳甲虫', hp: 170, poise: 60, souls: 260, r: 0.95, scale: 1, armor: true, walk: 1.9, run: 2.6, sight: 14,
      bite: { windup: 0.5, dmg: 18, reach: 2.3, arc: 1.1 }, ram: { windup: 0.85, speed: 10.5, dur: 0.95, dmg: 24, cd: 3.6 }, flip: 2.6 },
    hanger: { name: '吊绳鬼', hp: 100, poise: 22, souls: 220, r: 0.6, scale: 1, walk: 3.4, run: 4.4, sight: 14, dropR: 3.2,
      drop: { warn: 0.75, dmg: 24, r: 1.6 }, claw: { windup: 0.5, dmg: 15, reach: 2.2, arc: 1.2 }, pounce: { windup: 0.6, speed: 9, dur: 0.45, dmg: 16, cd: 3.2 } },
    drowned: { name: '溺灯人', hp: 160, poise: 40, souls: 280, r: 0.85, scale: 1, armor: true, walk: 1.7, run: 2.4, sight: 12, wakeR: 4.6,
      rise: 0.95, grab: { reach: 2.1, hold: 1.8, tick: 0.45, dmg: 7, escape: 3 }, swipe: { windup: 0.62, dmg: 17, reach: 2.4, arc: 1.3 } },
    colossus: { name: '沉钟巨像', title: '钟楼走下来的人', hp: 3000, poise: 190, souls: 6000, r: 2.1, scale: 2.6, walk: 2.3, run: 3.3, sight: 50, boss: true, armor: true },
  };
  R3.BESTIARY = {
    shell: '钟壳甲虫：正面打会弹刀。等它冲撞落空翻过来，或者绕到背后打。',
    hanger: '吊绳鬼：倒挂在横梁上，地上红圈亮起就翻滚。落地后有一段空档。',
    drowned: '溺灯人：水面上单独的一盏灯就是它。被抓住时连按翻滚挣脱。',
    colossus: '沉钟巨像：锤子横扫可以弹反；跳起砸地后钟会卡在地上，那是打它胸口的时候。',
  };

  // ---------------------------------------------------------------- pure brains
  // env: { dist, ang, los, safe, dt, rand, wallAhead, px, pz }
  // returns { move:'chase'|'ram'|'pounce'|'none', speed, attack:string|null, telegraph:bool, crashed:bool }
  const STUN = ['stagger', 'parried', 'broken', 'riposted', 'flinch'];
  R3.step = function (f, env) {
    const def = f.def, dt = env.dt, d = env.dist;
    f.t += dt; f.cd = Math.max(0, (f.cd || 0) - dt); f.cd2 = Math.max(0, (f.cd2 || 0) - dt);
    const out = { move: 'none', speed: 0, attack: null, telegraph: false, crashed: false };
    const go = (s) => { f.state = s; f.t = 0; };
    if (!f.alive) { f.state = 'dead'; return out; }
    if (STUN.includes(f.state)) { if (f.t >= (f.stunDur || 1)) go('chase'); return out; }
    if (f.state === 'recover' || f.state === 'flipped' || f.state === 'landed') {
      if (f.t >= (f.state === 'flipped' ? def.flip : f.recoverDur || 0.9)) go('chase');
      return out;
    }
    // ---- 吊绳鬼 on its rope: waits for Bubu to walk under it
    if (f.type === 'hanger' && (f.state === 'hang' || f.state === 'warn')) {
      if (f.state === 'hang') { if (d < def.dropR && !env.safe) { go('warn'); f.aggro = true; } return out; }
      out.telegraph = true;
      if (f.t >= def.drop.warn) { out.attack = 'drop'; go('landed'); f.recoverDur = 1.35; }
      return out;
    }
    // ---- 溺灯人 under the water: only its lantern shows
    if (f.type === 'drowned' && (f.state === 'lurk' || f.state === 'rise')) {
      if (f.state === 'lurk') { if (d < def.wakeR && !env.safe) { go('rise'); f.aggro = true; } return out; }
      out.telegraph = true;
      if (f.t >= def.rise) { out.attack = 'grab'; go('recover'); f.recoverDur = 1.25; }
      return out;
    }
    if (f.state === 'holding') return out; // the grab is resolved by the runtime
    const sees = d < def.sight && env.los && !env.safe;
    if (!f.aggro) { if (sees) f.aggro = true; else { f.state = 'idle'; return out; } }
    if (env.safe) { f.aggro = false; f.state = 'idle'; return out; }
    if (f.state === 'windup') {
      out.telegraph = true;
      if (f.t >= f.windup) {
        out.attack = f.pending;
        if (f.pending === 'ram' || f.pending === 'pounce') { go(f.pending); f.dir = env.ang; f.hitOnce = false; }
        else { go('recover'); f.recoverDur = f.pending === 'bite' ? 0.85 : 0.75; }
        f.pending = null;
      }
      return out;
    }
    if (f.state === 'ram') {
      out.move = 'ram'; out.speed = def.ram.speed;
      if (env.wallAhead) { out.crashed = true; go('flipped'); f.cd2 = def.ram.cd; return out; }
      if (f.t >= def.ram.dur) { if (f.hitOnce) { go('recover'); f.recoverDur = 0.9; } else go('flipped'); f.cd2 = def.ram.cd; }
      return out;
    }
    if (f.state === 'pounce') {
      out.move = 'pounce'; out.speed = def.pounce.speed;
      if (f.t >= def.pounce.dur || env.wallAhead) { go('recover'); f.recoverDur = 0.8; f.cd2 = def.pounce.cd; }
      return out;
    }
    f.state = 'chase';
    const wind = (kind, w) => { f.state = 'windup'; f.pending = kind; f.windup = w; f.t = 0; out.telegraph = true; };
    if (f.type === 'shell') {
      if (d < def.bite.reach && f.cd <= 0) { wind('bite', def.bite.windup); f.cd = 1.6; }
      else if (d > 3.2 && d < 10 && f.cd2 <= 0 && env.los) wind('ram', def.ram.windup);
      else { out.move = 'chase'; out.speed = d > 6 ? def.run : def.walk; }
    } else if (f.type === 'hanger') {
      if (d < def.claw.reach && f.cd <= 0) { wind('claw', def.claw.windup); f.cd = 1.3; }
      else if (d > 3 && d < 6.5 && f.cd2 <= 0 && env.los) wind('pounce', def.pounce.windup);
      else { out.move = 'chase'; out.speed = d > 5 ? def.run : def.walk; }
    } else if (f.type === 'drowned') {
      if (d < def.swipe.reach && f.cd <= 0) { wind('swipe', def.swipe.windup); f.cd = 1.7; }
      else { out.move = 'chase'; out.speed = def.walk; }
    } else { out.move = 'chase'; out.speed = def.walk || 2; }
    return out;
  };

  // ---------------------------------------------------------------- 沉钟巨像's brain
  // Phase 1: hammer sweep (parryable), overhead slam, leaping bell-drop that sticks it in the ground (weak point open).
  // Phase 2 (half HP): the bell cracks and shows its ember heart; it throws the hammer on its chain and pulls it back,
  // and once in a while strikes its own bell for a single ring that rolls outward.
  R3.COLOSSUS = {
    sweep: { wind: [1.05, 0.88], reach: 6.4, arc: 1.45, dmg: 38, rec: 1.05 },
    slam: { wind: [1.25, 1.05], at: 4.2, r: 2.4, dmg: 44, shockR: 5.2, shockDmg: 16, rec: 1.35 },
    leap: { crouch: [0.9, 0.75], air: 0.95, r: 3.3, dmg: 42, shockR: 6.4, shockDmg: 14, stuck: [2.2, 1.8], cd: 9 },
    toss: { wind: 0.85, out: 0.5, hold: 0.3, back: 0.55, reach: 15, r: 1.5, dmg: 28, cd: 7 },
    toll: { wind: 1.25, speed: 10, max: 22, band: 0.7, dmg: 24, cd: 13 },
    crack: 2.6,
  };
  R3.colossusStep = function (f, env) {
    const C = R3.COLOSSUS, P = f.phase === 2 ? 1 : 0, dt = env.dt, d = env.dist;
    f.t += dt; for (const k in f.cds) f.cds[k] -= dt;
    const out = { events: [], move: 'none', speed: 0 };
    const go = (s) => { f.state = s; f.t = 0; };
    if (!f.alive) { f.state = 'dead'; return out; }
    if (['stagger', 'parried', 'broken', 'riposted'].includes(f.state)) { if (f.t >= (f.stunDur || 1.5)) go('chase'); return out; }
    switch (f.state) {
      case 'intro': if (f.t >= 2.4) go('chase'); break;
      case 'recover': if (f.t >= f.rec) go('chase'); break;
      case 'crack': if (f.t >= C.crack) go('chase'); break;
      case 'chase': {
        if (f.phase === 1 && f.hp <= f.maxHp * 0.5) { f.phase = 2; go('crack'); out.events.push('crack'); break; }
        out.move = 'chase'; out.speed = d > 10 ? f.def.run : f.def.walk;
        if (f.t < (f.think || 0.5)) break;
        const r = env.rand;
        if (P && !(f.cds.toll > 0) && d < 16 && r < 0.3) { go('tollW'); f.cds.toll = C.toll.cd; out.events.push('tollWind'); }
        else if (!(f.cds.leap > 0) && d > 7 && d < 19) { go('crouch'); f.cds.leap = C.leap.cd; f.tx = env.px; f.tz = env.pz; f.fromX = f.x; f.fromZ = f.z; out.events.push('leapWind'); }
        else if (P && !(f.cds.toss > 0) && d > 5 && d < C.toss.reach) { go('tossW'); f.cds.toss = C.toss.cd; out.events.push('tossWind'); }
        else if (d < 5.2 && r < 0.42) { go('slamW'); out.events.push('slamWind'); }
        else if (d < 6.6) { go('sweepW'); f.side = -(f.side || -1); out.events.push('sweepWind'); }
        break;
      }
      case 'sweepW': if (f.t >= C.sweep.wind[P]) { out.events.push('sweep'); go('recover'); f.rec = C.sweep.rec; f.think = 0.35; } break;
      case 'slamW': if (f.t >= C.slam.wind[P]) { out.events.push('slam'); go('recover'); f.rec = C.slam.rec; f.think = 0.45; } break;
      case 'crouch': if (f.t >= C.leap.crouch[P]) { go('air'); out.events.push('jump'); } break;
      case 'air': if (f.t >= C.leap.air) { out.events.push('land'); go('stuck'); } break;
      case 'stuck': if (f.t >= C.leap.stuck[P]) { out.events.push('unstuck'); go('recover'); f.rec = 0.6; f.think = 0.3; } break;
      case 'tossW': if (f.t >= C.toss.wind) { go('tossOut'); f.hx0 = f.x; f.hz0 = f.z; f.htx = env.px; f.htz = env.pz; f.hit1 = f.hit2 = false; out.events.push('toss'); } break;
      case 'tossOut': if (f.t >= C.toss.out) go('tossHold'); break;
      case 'tossHold': if (f.t >= C.toss.hold) { go('tossBack'); out.events.push('pull'); } break;
      case 'tossBack': if (f.t >= C.toss.back) { go('recover'); f.rec = 0.8; f.think = 0.4; } break;
      case 'tollW': if (f.t >= C.toll.wind) { out.events.push('toll'); go('recover'); f.rec = 1.0; f.think = 0.5; } break;
    }
    return out;
  };
  // where the thrown hammer is: 0..1 along the line to its mark and back
  R3.tossK = function (f) {
    const C = R3.COLOSSUS.toss;
    if (f.state === 'tossOut') { const k = Math.min(1, f.t / C.out); return 1 - (1 - k) * (1 - k); }
    if (f.state === 'tossHold') return 1;
    if (f.state === 'tossBack') { const k = Math.min(1, f.t / C.back); return 1 - k * k; }
    return 0;
  };
  R3.ensure = function (ext) {
    const r = (ext.r3 = ext.r3 || {});
    if (r.open == null) r.open = false;
    if (r.bossDead == null) r.bossDead = false;
    if (!r.seen) r.seen = false;
    if (!r.items) r.items = [];
    if (!r.lore) r.lore = [];
    return r;
  };
})();
