// 烬灯 ASHLIGHT — souls mode: 布布's controller (stamina, roll with i-frames, light/heavy combos, shield block and parry,
// riposte, flask, lock-on) and his procedural animation. G.hero is the same object as G.player, so the model,
// the blob shadow, the weapon ribbon and 一二 keep working unchanged.
(function () {
  const G = window.G;
  const H = (G.hero = G.player);
  const S = (G.heroCtl = { timeScale: 1, slowT: 0, slowK: 1 });
  const V3 = BABYLON.Vector3;

  // ---------------------------------------------------------------- tuning
  const ROLL = { dur: 0.6, iframes: [0.03, 0.34], speed: 16, cost: 15 };
  const BACK = { dur: 0.42, iframes: [0.02, 0.24], speed: 11, cost: 12 };
  const MOVES = {
    l1: { dur: 0.56, hit: [0.3, 0.45], dmg: 26, stam: 13, arc: 120, reach: 2.75, kind: 'slashR', lunge: 2.3, poise: 12, knock: 5, stop: 0.62 },
    l2: { dur: 0.56, hit: [0.3, 0.45], dmg: 28, stam: 13, arc: 120, reach: 2.75, kind: 'slashL', lunge: 2.3, poise: 12, knock: 5, stop: 0.62 },
    l3: { dur: 0.8, hit: [0.42, 0.55], dmg: 42, stam: 20, arc: 70, reach: 3.0, kind: 'chop', lunge: 3.2, poise: 24, knock: 9, stop: 0.66 },
    heavy: { dur: 1.08, hit: [0.5, 0.6], dmg: 66, stam: 26, arc: 90, reach: 3.1, kind: 'heavy', lunge: 2.6, poise: 42, knock: 12, heavy: true, stop: 0.72 },
    run: { dur: 0.7, hit: [0.24, 0.44], dmg: 34, stam: 22, arc: 60, reach: 2.9, kind: 'thrust', lunge: 7.5, poise: 22, knock: 9, stop: 0.6 },
    roll: { dur: 0.6, hit: [0.22, 0.4], dmg: 30, stam: 18, arc: 110, reach: 2.8, kind: 'slashL', lunge: 3.5, poise: 14, knock: 6, stop: 0.6 },
    riposte: { dur: 1.15, hit: [0.4, 0.5], dmg: 26 * 3.6, stam: 0, arc: 360, reach: 3.2, kind: 'thrust', lunge: 0, poise: 0, knock: 4, riposte: true, stop: 0.75 },
  };
  S.MOVES = MOVES;

  // ---------------------------------------------------------------- stats from levels
  H.recomputeSouls = function () {
    const L = H.lv || { vit: 0, end: 0, str: 0 };
    H.maxHp = 100 + L.vit * 14;
    H.maxSt = 100 + L.end * 9;
    H.dmgMul = 1 + L.str * 0.08;
    H.stats = Object.assign(H.stats || {}, { maxHp: H.maxHp, maxEnergy: 100 });
  };
  H.level = function () { const L = H.lv || {}; return 1 + (L.vit || 0) + (L.end || 0) + (L.str || 0); };

  // ---------------------------------------------------------------- model extras: shield on the left arm, lantern on the belt
  S.dress = function (scene) {
    if (!H.root || H.shield) return;
    const parts = H.parts;
    const wood = G.stdMat(scene, 'p_shield_wood', { diffuse: G.hex('#7a4a2e').scale(0.3), emissive: G.hex('#8a5632').scale(0.62), specular: new BABYLON.Color3(0, 0, 0) });
    const rimM = G.stdMat(scene, 'p_shield_rim', { diffuse: G.hex('#c9a46a').scale(0.5), emissive: G.hex('#b08850').scale(0.5), specular: new BABYLON.Color3(0.5, 0.45, 0.3), specPower: 40 });
    const sh = new BABYLON.TransformNode('pshield', scene); sh.parent = H.lampArm;
    sh.position.set(-0.04, -0.12, 0.16);
    const disc = BABYLON.MeshBuilder.CreateCylinder('pshieldDisc', { diameter: 0.74, height: 0.08, tessellation: 24 }, scene);
    disc.rotation.x = Math.PI / 2; disc.material = wood; disc.parent = sh; disc.isPickable = false; parts.push(disc);
    const rim = BABYLON.MeshBuilder.CreateTorus('pshieldRim', { diameter: 0.72, thickness: 0.07, tessellation: 28 }, scene);
    rim.rotation.x = Math.PI / 2; rim.material = rimM; rim.parent = sh; rim.position.z = 0.01; rim.isPickable = false; parts.push(rim);
    const boss = BABYLON.MeshBuilder.CreateSphere('pshieldBoss', { diameter: 0.2, segments: 10 }, scene);
    boss.material = rimM; boss.parent = sh; boss.position.z = 0.05; boss.scaling.z = 0.6; boss.isPickable = false; parts.push(boss);
    // a small flame painted on the front: the lantern's mark
    const mark = BABYLON.MeshBuilder.CreateDisc('pshieldMark', { radius: 0.11, tessellation: 3 }, scene);
    mark.material = G.glowMat(scene, 'p_mark', G.hex('#ffb35a'), 0.8); mark.parent = sh; mark.position.set(0, 0.17, 0.045); mark.rotation.set(Math.PI, 0, Math.PI / 2); mark.scaling.set(1, 0.7, 1); mark.isPickable = false; parts.push(mark);
    if (!G.TEST) { const h = G.inkHull(disc, '#3e2418', 0.03); if (h) parts.push(h); }
    // the lantern moves from the hand to the belt
    for (const n of ['pstick', 'pcage', 'pflame']) {
      const m = parts.find((p) => p.name === n);
      if (!m) continue;
      m.parent = H.body;
      if (n === 'pstick') m.setEnabled(false);
      else { m.position.set(-0.36, 0.33, -0.29); m.scaling.setAll(0.75); }
    }
    // the flask: a small glowing bottle that shows while drinking
    const fl = BABYLON.MeshBuilder.CreateSphere('pflask', { diameter: 0.24, segments: 8 }, scene);
    fl.material = G.glowMat(scene, 'p_flask', G.hex('#ff9a3c'), 1.6); fl.parent = H.lampArm; fl.position.set(0, -0.12, 0.12); fl.isPickable = false; fl.setEnabled(false);
    const neck = BABYLON.MeshBuilder.CreateCylinder('pflaskNeck', { diameter: 0.08, height: 0.14, tessellation: 6 }, scene);
    neck.material = rimM; neck.parent = fl; neck.position.y = 0.15; neck.isPickable = false;
    parts.push(fl, neck);
    // a steel sword instead of the glowing one: the trail and sparks carry the flash
    const steel = G.stdMat(scene, 'p_steel', { diffuse: G.hex('#bbc9e1').scale(.58), emissive: G.hex('#8095bc').scale(.33), specular: new BABYLON.Color3(0.9, 0.9, 1), specPower: 64 });
    const edge = G.stdMat(scene,'p_steelEdge',{diffuse:G.hex('#c9dcff'),emissive:G.hex('#526385'),specular:G.hex('#ffffff'),specPower:36});
    for (const m of parts) if (m.name === 'pblade' || m.name === 'pblade2' || m.name === 'pbladeTip' || m.name === 'phead2') {
      m.material = steel;
      if (m.name === 'pblade' && !G.TEST) {
        // A central ridge and opposing bevels catch the fire on one side
        // and moonlight on the other. Keep the original pivot, reach and tip.
        const half=m.getBoundingInfo().boundingBox.extendSize.z;
        const blade=BABYLON.VertexData.CreateCylinder({height:2*half,diameterTop:.154,diameterBottom:.19,tessellation:4});
        blade.transform(BABYLON.Matrix.RotationX(Math.PI/2));
        blade.transform(BABYLON.Matrix.Scaling(.57,1,1));
        blade.applyToMesh(m);
        m.convertToFlatShadedMesh();
        const e = BABYLON.MeshBuilder.CreateBox('pedge', { width: .015, height: .018, depth: 1 }, scene);
        e.material = edge; e.parent = m; e.position.y = .084; e.rotation.x = .018/(2*half); e.scaling.z = half*1.97; e.isPickable = false; parts.push(e);
        const h = G.inkHull(m, '#2a2030', .012,'scale'); if (h) parts.push(h);
      }
    }
    const guard = BABYLON.MeshBuilder.CreateBox('pguard', { width:0.11, height:0.47, depth:0.085 },scene);
    guard.parent = H.wpn; guard.position.z = 0.43; guard.material = rimM; guard.isPickable = false; parts.push(guard);
    const pommel = BABYLON.MeshBuilder.CreateSphere('ppommel',{diameter:0.14,segments:8},scene);
    pommel.parent = H.wpn; pommel.position.z = 0.05; pommel.material = rimM; pommel.isPickable = false; parts.push(pommel);
    // ---- souls silhouette: a deep-teal cape with an ember hem (unless the wardrobe already gave him one),
    // a soft halo around the belt lantern, and (high quality only) a cool rim light so he reads against dark rooms.
    // Low quality drops the halo/rim/ink and keeps just the cape mesh.
    const quality = (G.save && G.save.settings && G.save.settings.quality) || 'medium';
    if (!parts.some((m) => m.name === 'pcape')) {
      const capeMat = G.stdMat(scene, 'p_souls_cape', { diffuse: G.hex('#1e4a4a').scale(0.4), emissive: G.hex('#17403e').scale(0.62), specular: new BABYLON.Color3(0, 0, 0), backFace: false });
      const cape = G.blob ? G.blob(scene, 'psoulsCape', 0.98, 0.8, 0.13, 2.2, 3, 14)
        : BABYLON.MeshBuilder.CreateBox('psoulsCape', { width: 0.9, height: 0.78, depth: 0.1 }, scene);
      cape.material = capeMat; cape.parent = H.body; cape.position.set(0, 0.48, -0.33); cape.rotation.x = 0.16; cape.isPickable = false; parts.push(cape);
      H.cape = cape;
      if (quality !== 'low') {
        const hem = BABYLON.MeshBuilder.CreateBox('psoulsCapeHem', { width: 0.82, height: 0.05, depth: 0.03 }, scene);
        hem.material = G.glowMat(scene, 'p_cape_hem', G.hex('#ff9a3c'), 0.85); hem.parent = cape; hem.position.set(0, -0.36, -0.05); hem.isPickable = false; parts.push(hem);
        const clasp = BABYLON.MeshBuilder.CreateSphere('psoulsClasp', { diameter: 0.11, segments: 8 }, scene);
        clasp.material = G.glowMat(scene, 'p_souls_clasp', G.hex('#ffc94a'), 1.0); clasp.parent = H.body; clasp.position.set(0, 0.72, 0.34); clasp.isPickable = false; parts.push(clasp);
        if (!G.TEST) { const h = G.inkHull(cape, '#10262a', 0.02); if (h) parts.push(h); }
      }
    }
    if (quality !== 'low' && !H.lanternHalo) {
      const halo = BABYLON.MeshBuilder.CreateSphere('planternHalo', { diameter: 0.46, segments: 10 }, scene);
      halo.material = G.stdMat(scene, 'p_lantern_halo', { diffuse: G.hex('#ffb35a'), emissive: G.hex('#ff9a3c').scale(0.9), alpha: 0.16, noLight: true, backFace: false });
      halo.parent = H.body; halo.position.set(-0.36, 0.33, -0.29); halo.isPickable = false; parts.push(halo);
      H.lanternHalo = halo;
    }
    if (quality === 'high' && !H.rimLight && BABYLON.PointLight) {
      const rim = new BABYLON.PointLight('primlight', new V3(0, 2.4, 0), scene);
      rim.diffuse = G.hex('#7fb0ff'); rim.specular = G.hex('#7fb0ff').scale(0.2); rim.intensity = 0.55; rim.range = 9;
      H.rimLight = rim;
    }
    H.shield = sh; H.flaskMesh = fl;
    if (H.arcMesh) H.arcMesh.setEnabled(false);
  };

  // ---------------------------------------------------------------- spawn / reset
  H.soulsSpawn = function (x, z, facing) {
    H.alive = true; H.x = x; H.z = z; H.r = 0.55; H.vx = H.vz = 0; H.kx = H.kz = 0;
    H.facing = facing || 0;
    H.recomputeSouls();
    H.hp = H.maxHp; H.st = H.maxSt; H.stDelay = 0;
    H.act = 'free'; H.actT = 0; H.move = null; H.combo = 0; H.queued = null; H.hitSet = new Set();
    H.guard = false; H.guardT = 9; H.parryCd = 0; H.parryArmed = false; H.lockLosT = 0; H.iframes = 0; H.swingT = -1; H.dashT = 0; H.hurtFlash = 0;
    H.flaskUsed = false; H.lock = null; H.sprint = false; H.deadT = 0; H.walkPhase = 0; H.stepT = 0;
    S.buf = null; S.timeScale = 1; S.slowT = 0;
    if (H.root) { H.root.setEnabled(true); H.body.rotation.set(0, 0, 0); H.body.position.set(0, 0, 0); }
  };
  H.rolling = () => H.act === 'roll';

  // ---------------------------------------------------------------- input helpers
  const I = () => G.input;
  function moveInput(camYaw) {
    const i = I();
    let ix = i.pad?.x || 0, iz = i.pad?.z || 0;
    if (i.code('KeyW')) iz += 1;
    if (i.code('KeyS')) iz -= 1;
    if (i.code('KeyD')) ix += 1;
    if (i.code('KeyA')) ix -= 1;
    const l = Math.hypot(ix, iz);
    if (l < 0.01) return null;
    if (l > 1) { ix /= l; iz /= l; }
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    const x = fx * iz + rx * ix, z = fz * iz + rz * ix;
    return { x, z, ang: Math.atan2(x, z) };
  }
  // buffered presses: an action pressed a little before the current one ends still happens
  function buffer(dt) {
    const i = I();
    const want = i.codeHit('Space') ? 'roll'
      : (i.mouse.leftPressed && !S.noClick) || i.codeHit('KeyJ') ? 'light'
      : i.codeHit('KeyF') || i.codeHit('KeyK') ? 'heavy'
      : i.codeHit('KeyR') ? 'flask' : null;
    if (want) S.buf = { act: want, t: 0.3 };
    else if (S.buf) { S.buf.t -= dt; if (S.buf.t <= 0) S.buf = null; }
    S.noClick = false;
  }
  S.swallowClick = () => { S.noClick = true; };
  S._start = { move: (k, a) => startMove(k, a), roll: (d) => startRoll(d) };
  function take() { const b = S.buf; S.buf = null; return b && b.act; }
  const guardHeld = () => I().mouse.right || I().code('KeyL') || I().code('ControlLeft');

  // ---------------------------------------------------------------- lock-on
  S.lockToggle = function (camYaw) {
    if (H.lock) { H.lock = null; G.audio.play('boop', 0.4); return; }
    H.lock = pickTarget(camYaw, null, 0);
    if (H.lock) G.audio.play('ui');
  };
  function pickTarget(camYaw, exclude, side, maxD) {
    let best = null, bs = 1e9;
    for (const f of G.foes.list) {
      if (!f.alive || f === exclude || f.state === 'buried' || f.state === 'rise') continue;
      const d = Math.hypot(f.x - H.x, f.z - H.z);
      if (d > (maxD || 20)) continue;
      const a = G.angDiff(camYaw, G.angTo(H.x, H.z, f.x, f.z));
      // switching: only foes within 100 degrees to that side of the current target
      if (side && exclude && (Math.sign(a) !== side || Math.abs(a) > 1.75)) continue;
      // first lock / re-lock: front 120 degrees (point-blank foes exempt), and a clear line of sight
      if (!side && Math.abs(a) > 1.05 && d > 3) continue;
      if (!G.world.los(G.world.level, H.x, H.z, f.x, f.z) && d > 2) continue;
      const s = side ? Math.abs(a) * 6 + d * 0.3 : d + Math.abs(a) * 7;
      if (s < bs) { bs = s; best = f; }
    }
    return best;
  }
  S.lockSwitch = function (camYaw, side) {
    if (!H.lock) return;
    const ref = G.angTo(H.x, H.z, H.lock.x, H.lock.z);
    const n = pickTarget(ref, H.lock, side);
    if (n) { H.lock = n; G.audio.play('ui'); }
  };

  // ---------------------------------------------------------------- actions
  function spend(n) { H.st -= n; H.stDelay = 0.55; }
  function canAct(cost) { return !cost || H.st >= cost; }
  // multiplier from the two equipped charms (next-data.js CHARMS), 1 when none touches it
  function charm(key) {
    const N = G.next;
    if (!N || !N.charmFx || !N.ext || !G.souls || !G.souls.active) return 1;
    const v = N.charmFx(N.ext().charmsEq)[key];
    return v == null ? 1 : v;
  }
  S.charm = charm;
  function startRoll(dir) {
    const back = !dir;
    const R = back ? BACK : ROLL;
    const cost = R.cost * charm('rollCostMul');
    if (!canAct(cost)) { G.audio.play('deny', 0.4); return false; }
    spend(cost);
    H.sprint = false; H.sprintT = 0;
    H.landed = false;
    H.act = 'roll'; H.actT = 0; H.roll = R; H.back = back;
    H.rollAng = back ? H.facing + Math.PI : dir.ang;
    if (!back) H.facing = dir.ang;
    H.dashT = R.dur; H.swingT = -1; H.combo = 0;
    G.audio.play('dash');
    G.polish.dust(H.x, H.z, 6, 1.1); G.polish.kick(-3);
    return true;
  }
  function startMove(key, faceAng) {
    const m = MOVES[key];
    if (!canAct(m.stam)) { G.audio.play('deny', 0.4); return false; }
    spend(m.stam);
    H.sprint = false; H.sprintT = 0; // a sprint attack spends the sprint: the next light is a normal combo hit
    H.dashT=0; H.impactDone=false;
    H.act = 'atk'; H.actT = 0; H.move = m; H.moveKey = key; H.hitSet = new Set(); H.queued = null; H.swung = false;
    H.dur = m.dur;
    if (faceAng != null) H.facing = faceAng;
    return true;
  }
  // a reeling foe within reach in front of Bubu: the light attack becomes a riposte
  function riposteTarget() {
    let best = null, bd = 3.4;
    for (const f of G.foes.list) {
      if (!G.foes.canRiposte(f)) continue;
      const d = Math.hypot(f.x - H.x, f.z - H.z) - f.r;
      if (d > bd) continue;
      const a = Math.abs(G.angDiff(H.facing, G.angTo(H.x, H.z, f.x, f.z)));
      if (a > 1.3 && f !== H.lock) continue;
      best = f; bd = d;
    }
    return best;
  }
  function attackFacing(dir) {
    if (H.lock && H.lock.alive) { H.aimAt = H.lock; return G.angTo(H.x, H.z, H.lock.x, H.lock.z); }
    // no lock: snap to the nearest foe close in the direction Bubu is pushing (or facing), so swings rarely whiff
    const base = dir ? dir.ang : H.facing;
    const f = G.foes.nearest(H.x, H.z, 3.2, (q) => q.state !== 'buried' && q.state !== 'rise' && Math.abs(G.angDiff(base, G.angTo(H.x, H.z, q.x, q.z))) < (dir ? 0.5 : 0.75));
    H.aimAt = f || null;
    return f ? G.angTo(H.x, H.z, f.x, f.z) : base;
  }
  function tryAction(a, dir) {
    if (a === 'roll') return startRoll(dir);
    if (a === 'flask') {
      if (H.hp >= H.maxHp) { G.audio.play('deny', 0.4); G.ui.toast('生命已满，不必喝瓶'); return true; }
      if (H.flasks <= 0) { G.audio.play('deny'); G.ui.toast('原素瓶空了，去篝火休息可以补满'); return true; }
      H.act = 'drink'; H.actT = 0; H.flaskUsed = false; H.flasks--;
      G.audio.play('pop', 0.6);
      return true;
    }
    if (a === 'light') {
      const rt = riposteTarget();
      if (rt) {
        startMove('riposte', G.angTo(H.x, H.z, rt.x, rt.z));
        H.ripo = rt; G.foes.riposted(rt);
        // step in front of it
        const a2 = G.angTo(rt.x, rt.z, H.x, H.z), dd = rt.r + 1.4;
        G.world.move(G.world.level, H, rt.x + Math.sin(a2) * dd - H.x, rt.z + Math.cos(a2) * dd - H.z);
        S.slow(0.45, 0.35);
        G.audio.play('crit');
        return true;
      }
      if (H.act === 'roll' && H.actT > H.roll.dur * 0.6) return startMove('roll', attackFacing(dir));
      if (H.sprint && H.sprintT > 0.35) return startMove('run', attackFacing(dir));
      const key = H.combo === 0 ? 'l1' : H.combo === 1 ? 'l2' : 'l3';
      const ok = startMove(key, attackFacing(dir));
      if (ok) H.combo = (H.combo + 1) % 3;
      return ok;
    }
    if (a === 'heavy') { H.combo = 0; return startMove('heavy', attackFacing(dir)); }
    return false;
  }

  // ---------------------------------------------------------------- being hit
  // o: { dmg, x, z, knock, heavy, parryable, proj, src } → 'dodged' | 'parried' | 'blocked' | 'hurt'
  H.takeHit = function (o) {
    if (!H.alive || G.game.godMode) return 'dodged';
    if (H.iframes > 0) return 'dodged';
    if (H.act === 'roll') {
      const k = H.actT;
      if (k >= H.roll.iframes[0] && k <= H.roll.iframes[1]) { perfectDodge(o); return 'dodged'; }
    }
    const from = G.angTo(H.x, H.z, o.x, o.z);
    const front = Math.abs(G.angDiff(H.facing, from)) < 1.3; // the shield covers the front arc only: flank hits land
    if (H.guard && front && H.act === 'free') {
      if (o.parryable !== false && !o.proj && H.parryArmed && H.guardT < 0.14 * charm('parryWindowMul')) { parry(o, from); return 'parried'; } // projectiles can only be blocked
      // blocked: stamina takes the hit; a broken guard staggers
      const cost = o.dmg * (o.heavy ? 1.9 : 1.35);
      spend(cost);
      const chip = Math.round(o.dmg * (o.heavy ? 0.25 : 0.12));
      if (chip > 0) H.hp -= chip;
      const sx = H.x + Math.sin(from) * 0.7, sz = H.z + Math.cos(from) * 0.7;
      G.fx.spray(sx, 1.0, sz, from, 1.2, G.hex('#ffd36b'), { n: 22, speed: 9, life: 0.3, size: 0.24, grav: 8 });
      G.fx.spawn(sx, 1.0, sz, 0, 0, 0, 0.16, 0.5, 2.2, G.hex('#fff3c4'), 0, 0);
      G.audio.play('block', 1); G.audio.play('zap', 0.35);
      G.fx.hitstop(o.heavy ? 0.1 : 0.075); G.fx.shake(o.heavy ? 0.35 : 0.22);
      G.fx.number(H.x, 2.3, H.z, '格挡', 'block');
      kb(from, (o.knock || 6) * 0.6);
      H.blockFx = 0.18;
      if (H.st <= 0) {
        H.st = 0; H.guard = false;
        hurtState(1.1, 'stagger');
        G.audio.play('crit'); G.ui.toast('防御被破', 'bad');
        G.fx.burst(sx, 1, sz, G.hex('#ffd36b'), { n: 30, speed: 9, life: 0.4, size: 0.3, grav: 8 });
      }
      if (H.hp <= 0) die();
      return 'blocked';
    }
    const d = Math.max(1, Math.round(o.dmg * (G.game.difficultyMul || 1)));
    H.hp -= d;
    H.hurtFlash = 0.3; H.iframes = 0.35;
    G.fx.number(H.x, 2.3, H.z, '-' + d, 'hurt');
    G.fx.hitstop(o.heavy ? 0.12 : 0.07); G.fx.shake(o.heavy ? 0.6 : 0.35);
    G.fx.aberrate(0.5 + Math.min(0.5, d / H.maxHp * 2.5));
    G.audio.play('hurt');
    G.fx.burst(H.x, 1.1, H.z, G.hex('#ff6a4a'), { n: 14, speed: 6, up: 0.6, life: 0.4, size: 0.3 });
    kb(from, o.knock || 7);
    G.emit('playerHurt', d);
    if (H.hp <= 0) { die(); return 'hurt'; }
    if (H.act !== 'drink' || !H.flaskUsed) { /* a hit before the heal lands wastes the sip, like the real thing */ }
    // a second hit while already reeling does not restart the stun (heavy hits excepted), so crowds cannot stun-lock
    const big = o.heavy || d > 30;
    if (big || (H.act !== 'hurt' && H.act !== 'stagger')) hurtState(big ? 0.55 : 0.32, big ? 'stagger' : 'hurt');
    return 'hurt';
  };
  function kb(from, k) { H.kx -= Math.sin(from) * k; H.kz -= Math.cos(from) * k; }
  function hurtState(t, kind) {
    H.act = kind; H.actT = 0; H.hurtDur = t; H.swingT = -1; H.combo = 0; H.guard = false; H.dashT = 0;
    if (H.flaskMesh) H.flaskMesh.setEnabled(false);
  }
  function perfectDodge(o) {
    if (H.perfectCd > 0) return;
    H.perfectCd = 0.6;
    G.fx.spawn(H.x, 1.1, H.z, 0, 0, 0, 0.25, 0.5, 2.4, G.hex('#bfe6ff'), 0, 0);
    G.audio.play('dash', 0.4);
  }
  function parry(o, from) {
    H.parryFx = 0.3; H.parryArmed = false; H.parryCd = Math.max(H.parryCd || 0, 0.45);
    H.st = Math.min(H.maxSt, H.st + 12);
    const sx = H.x + Math.sin(from) * 0.8, sz = H.z + Math.cos(from) * 0.8;
    G.fx.burst(sx, 1.2, sz, G.hex('#fff3c4'), { n: 40, speed: 11, up: 0.6, life: 0.4, size: 0.28, grav: 6 });
    G.fx.burst(sx, 1.2, sz, G.hex('#ffb35a'), { n: 20, speed: 6, up: 0.6, life: 0.6, size: 0.4, grav: 2 });
    G.fx.spawn(sx, 1.2, sz, 0, 0, 0, 0.2, 0.6, 3.6, G.hex('#ffffff'), 0, 0);
    G.fx.ring(sx, sz, 0.3, 3, 0.35, G.hex('#ffe08a'), 1, 1.1);
    G.input.pad?.rumble(3);
    G.fx.hitstop(0.12); G.fx.shake(0.45); G.fx.aberrate(0.4);
    G.audio.play('crit'); G.audio.play('zap', 1);
    S.slow(0.5, 0.3);
    G.emit('parry', o.src);
    if (!o.proj) G.ui.toast('弹反！按攻击处决', 'good');
  }
  function die() {
    H.hp = 0; H.alive = false; H.act = 'dead'; H.actT = 0; H.lock = null; H.guard = false; H.swingT = -1;
    G.fx.burst(H.x, 1, H.z, G.hex('#ffb040'), { n: 50, speed: 7, up: 1, life: 1.2, size: 0.5, grav: 2 });
    S.slow(1.4, 0.3);
    G.emit('heroDeath');
  }
  H.push = function (ang, k) { H.kx += Math.sin(ang) * k; H.kz += Math.cos(ang) * k; if (H.act === 'free' || H.act === 'atk') hurtState(0.45, 'stagger'); };
  S.slow = function (t, k) { S.slowT = Math.max(S.slowT, t); S.slowK = Math.min(S.slowK === 1 ? 1 : S.slowK, k); S.slowK = k; };
  S.updateTime = function (realDt) {
    if (S.slowT > 0) { S.slowT -= realDt; S.timeScale = G.damp(S.timeScale, S.slowK, 14, realDt); }
    else S.timeScale = G.damp(S.timeScale, 1, 6, realDt);
    return S.timeScale;
  };

  // ---------------------------------------------------------------- hitting foes
  function strike(m) {
    const L = G.world.level;
    let any = false;
    for (const f of G.foes.list) {
      if (!f.alive || H.hitSet.has(f) || f.state === 'buried' || f.state === 'rise') continue;
      if (m.riposte && f !== H.ripo) continue;
      const d = Math.hypot(f.x - H.x, f.z - H.z) - f.r;
      if (d > m.reach) continue;
      const a = Math.abs(G.angDiff(H.facing, G.angTo(H.x, H.z, f.x, f.z)));
      if (a > (m.arc * Math.PI / 180) / 2 + 0.2) continue;
      if (!G.world.los(L, H.x, H.z, f.x, f.z) && d > 1) continue;
      H.hitSet.add(f);
      const crit = !!m.riposte;
      const dmg = Math.round(m.dmg * H.dmgMul * (0.92 + Math.random() * 0.16));
      const r = G.foes.damage(f, dmg, { poise: m.poise, knock: m.knock, heavy: m.heavy, riposte: crit });
      any = true;
      feel(r, m, f);
      if (r === 'blocked' && !m.heavy) { recoil(f); return; }
    }
    return any;
  }
  // hit feel: freeze frames, camera kick, sounds; bigger for heavier hits, the biggest for ripostes and kills
  function feel(r, m, f) {
    const big = m.riposte ? 3 : m.heavy || m.kind === 'chop' ? 2 : 1;
    if (r === 'blocked') { G.fx.hitstop(0.06); G.fx.shake(0.2); return; }
    if (r === 'dodged') { G.audio.play('dash', 0.5); return; } // the foe sidestepped: no impact, no freeze
    if (!H.impactDone) {
      G.fx.impact(f,H.facing,big);
      H.impactDone=true;
    }
    if (r === 'kill') {
      G.fx.hitstop(.072 + .024*big); G.fx.shake(.31 + .1*big);
      G.audio.play('crit'); G.audio.play('hit', 1.4);
      S.slow(f.def.boss ? 2.2 : 0.35, f.def.boss ? 0.2 : 0.4);
      return;
    }
    if (r === 'stagger') { G.fx.hitstop(0.13); G.fx.shake(0.45); G.audio.play('crit'); return; }
    if (big === 3) { G.fx.aberrate(0.5); G.fx.spawn(f.x, 1.3 * f.def.scale, f.z, 0, 0, 0, 0.22, 0.6, 4, G.hex('#ffe08a'), 0, 0); }
    G.audio.play('hit', big === 1 ? 1 : 1.3);
  }
  function recoil(f) {
    H.act = 'recoil'; H.actT = 0; H.swingT = -1; H.combo = 0;
    spend(10);
    const a = G.angTo(f.x, f.z, H.x, H.z);
    H.kx += Math.sin(a) * 6; H.kz += Math.cos(a) * 6;
    G.ui.toast('被盾挡住了，试试重击或绕到侧面', '');
  }

  // ---------------------------------------------------------------- per frame
  // cam: { yaw } — the camera's heading, so W walks away from the camera
  S.update = function (dt, L, cam) {
    const i = I();
    H.actT += dt;
    H.iframes = Math.max(0, H.iframes - dt);
    H.hurtFlash = Math.max(0, H.hurtFlash - dt);
    H.perfectCd = (H.perfectCd || 0) - dt;
    H.blockFx = Math.max(0, (H.blockFx || 0) - dt);
    H.parryFx = Math.max(0, (H.parryFx || 0) - dt);
    H.parryCd = Math.max(0, (H.parryCd || 0) - dt);
    if (H.act === 'dead') { H.deadT += dt; animate(dt, false); return; }
    buffer(dt);
    const dir = moveInput(cam.yaw);
    // lock target sanity
    if (H.lock && (!H.lock.alive || H.lock.state === 'buried' || Math.hypot(H.lock.x - H.x, H.lock.z - H.z) > 24)) {
      const was = H.lock; H.lock = null; H.lockLosT = 0;
      if (!was.alive) H.lock = pickTarget(H.facing, null, 0, 10); // re-lock only a visible foe in front, never through a wall
    } else if (H.lock) {
      // losing sight of the locked foe behind cover for 1.5s drops the lock
      if (G.world.los(L, H.x, H.z, H.lock.x, H.lock.z)) H.lockLosT = 0;
      else if ((H.lockLosT = (H.lockLosT || 0) + dt) > 1.5) { H.lock = null; H.lockLosT = 0; }
    }
    // stamina
    H.stDelay -= dt;
    const regen = H.guard ? 8 : H.act === 'roll' || H.act === 'atk' || H.sprint ? 0 : 52;
    if (H.stDelay <= 0) H.st = Math.min(H.maxSt, H.st + regen * dt);
    // guard
    const wantGuard = guardHeld() && (H.act === 'free');
    if (wantGuard && !H.guard) {
      H.guardT = 0; G.audio.play('boop', 0.25);
      // raising the shield arms one parry window; re-raising inside the 0.45s cooldown only blocks (no parry spam)
      H.parryArmed = H.parryCd <= 0;
      if (H.parryArmed) H.parryCd = 0.45;
    }
    if (!wantGuard) H.parryArmed = false;
    H.guard = wantGuard; H.guardT += dt;

    let vx = 0, vz = 0;
    switch (H.act) {
      case 'free': {
        const a = take();
        if (a && tryAction(a, dir)) break;
        H.sprint = !!dir && (i.code('ShiftLeft') || i.code('ShiftRight')) && !H.guard && H.st > 1;
        H.sprintT = H.sprint ? (H.sprintT || 0) + dt : 0;
        if (H.sprint) { H.st -= 16 * dt; H.stDelay = Math.max(H.stDelay, 0.3); }
        const sp = (H.guard ? 2.5 : H.sprint ? 7.4 : H.lock ? 4.2 : 4.8) * (H.wade || 1) * charm('moveMul'); // wading through water is slower
        if (dir) { vx = dir.x * sp; vz = dir.z * sp; }
        let want = H.facing;
        // guarding with no lock: turn the shield toward whoever is swinging at Bubu
        const threat = H.guard && !H.lock ? G.foes.nearest(H.x, H.z, 5, (q) => q.state === 'attack' || q.state === 'cast') : null;
        if (threat) want = G.angTo(H.x, H.z, threat.x, threat.z);
        else if (H.lock && !H.sprint) want = G.angTo(H.x, H.z, H.lock.x, H.lock.z);
        else if (dir) want = dir.ang;
        H.facing += G.clamp(G.angDiff(H.facing, want), -(threat ? 9 : 14) * dt, (threat ? 9 : 14) * dt);
        break;
      }
      case 'roll': {
        const R = H.roll, k = H.actT / R.dur;
        H.dashT=Math.max(0,R.dur-H.actT);
        if (!H.landed && k>=.81) {
          H.landed=true;
          G.polish.land(H.x,H.z,H.back ? .64 : 1);
        }
        const sp = k < 0.85 ? R.speed * Math.pow(1 - k, 1.25) : 0;
        vx = Math.sin(H.rollAng) * sp; vz = Math.cos(H.rollAng) * sp;
        // 猫爪护符 shortens only the recovery: the part of the roll after its i-frames
        const rec = charm('recoverMul'), at = (t) => R.iframes[1] + (t - R.iframes[1]) * rec;
        if (H.actT >= at(R.dur * 0.72) && S.buf && S.buf.act !== 'roll') { const a = take(); if (tryAction(a, dir)) break; }
        if (H.actT >= at(R.dur * 0.82) && S.buf && S.buf.act === 'roll') { take(); startRoll(dir); break; }
        if (H.actT >= at(R.dur)) { H.act = 'free'; H.dashT = 0; }
        break;
      }
      case 'atk': {
        const m = H.move, k = H.actT / m.dur;
        // lunge forward during the swing, less when already close to the target
        if (k > 0.12 && k < m.hit[1]) {
          let lunge = m.lunge;
          // aim assist: a locked target (or the one the swing picked) up to a few steps away pulls the lunge in so the blade
          // reaches it; one already close gets a shorter step so Bubu does not run through it
          const t = H.lock && H.lock.alive ? H.lock : H.aimAt && H.aimAt.alive ? H.aimAt : null;
          if (t) { const d = Math.hypot(t.x - H.x, t.z - H.z) - t.r - m.reach * 0.55; lunge = d > lunge ? Math.min(d, lunge + 1.0) : Math.max(0, d) * 1.2 + 0.4; }
          const sp = lunge / ((m.hit[1] - 0.12) * m.dur);
          vx = Math.sin(H.facing) * sp; vz = Math.cos(H.facing) * sp;
        }
        // keep a little steering before the blade comes down
        if (k < m.hit[0] * 0.7) {
          const want = H.lock && H.lock.alive ? G.angTo(H.x, H.z, H.lock.x, H.lock.z) : dir ? dir.ang : H.facing;
          H.facing += G.clamp(G.angDiff(H.facing, want), -6 * dt, 6 * dt);
        }
        if (!H.swung && k >= m.hit[0] - 0.08) { H.swung = true; G.audio.play(m.heavy || m.kind === 'chop' ? 'heavySwing' : 'swing', m.heavy ? 1.3 : 1); }
        H.swingT = k >= m.hit[0] - 0.1 && k <= m.hit[1] + 0.12 ? 0 : -1;
        if (k >= m.hit[0] && k <= m.hit[1]) strike(m);
        if (H.act !== 'atk') break; // recoiled
        if (m.riposte && k >= m.hit[0] && !H.ripoDone) { H.ripoDone = true; }
        // heavy slam: dust ring on the ground
        if (m.heavy && !H.slam && k >= m.hit[0]) {
          H.slam = true;
          const x = H.x + Math.sin(H.facing) * 2.4, z = H.z + Math.cos(H.facing) * 2.4;
          G.fx.ring(x, z, 0.3, 2.4, 0.35, G.hex('#ffd08a'), 0.8);
          G.polish.dust(x, z, 10, 1.6);
          G.fx.shake(0.25);
        }
        // chain the next attack, or cancel the end of the swing into a roll
        const nxt = S.buf && S.buf.act;
        // a swing that connected can be chained a little sooner (light attacks only): hitting feels like it drives the combo
        const stopAt = H.hitSet.size && !m.heavy && !m.riposte && m.kind !== 'chop' ? m.stop - 0.1 : m.stop;
        if (k >= stopAt && nxt) {
          if (nxt === 'roll' || nxt === 'light' || nxt === 'heavy') { take(); H.slam = false; H.ripoDone = false; H.ripo = null; if (tryAction(nxt, dir)) break; }
        }
        // pushing the stick in the last part of the swing walks out of it instead of waiting out the pose
        if (k >= 1 || (k >= 0.84 && dir && !nxt && !m.riposte)) { H.act = 'free'; H.swingT = -1; H.slam = false; H.ripoDone = false; H.ripo = null; H.comboWin = 0.45; }
        break;
      }
      case 'drink': {
        const T = 1.05;
        vx = dir ? dir.x * 1.6 : 0; vz = dir ? dir.z * 1.6 : 0;
        if (!H.flaskUsed && H.actT > 0.55) {
          H.flaskUsed = true;
          const amt = Math.round(H.maxHp * 0.5), before = H.hp;
          H.hp = Math.min(H.maxHp, H.hp + amt);
          G.fx.number(H.x, 2.4, H.z, '+' + Math.round(H.hp - before), 'heal');
          G.audio.play('heal');
          G.fx.burst(H.x, 1, H.z, G.hex('#ffb35a'), { n: 26, speed: 4, up: 1.4, life: 0.8, size: 0.4, grav: -2 });
          G.fx.ring(H.x, H.z, 0.4, 2.2, 0.5, G.hex('#ffb35a'), 1);
        }
        if (H.actT >= T) H.act = 'free';
        break;
      }
      case 'hurt': case 'stagger': case 'recoil': {
        const dur = H.act === 'recoil' ? 0.38 : H.hurtDur;
        if (H.actT >= dur) { H.act = 'free'; }
        else if (H.act === 'hurt' && H.actT > dur * 0.6 && S.buf && S.buf.act === 'roll') { take(); H.act = 'free'; startRoll(dir); }
        break;
      }
    }
    if (H.act !== 'atk' && H.act !== 'free') H.combo = H.act === 'roll' ? H.combo : 0;
    if (H.act === 'free') { H.comboWin = (H.comboWin || 0) - dt; if (H.comboWin <= 0) H.combo = 0; }
    // move
    const acc = H.act === 'free' ? G.polish.response(H,vx,vz) : 40;
    H.vx = G.damp(H.vx, vx, acc, dt); H.vz = G.damp(H.vz, vz, acc, dt);
    G.world.move(L, H, (H.vx + H.kx) * dt, (H.vz + H.kz) * dt);
    H.kx = G.damp(H.kx, 0, 9, dt); H.kz = G.damp(H.kz, 0, 9, dt);
    H.st = G.clamp(H.st, -10, H.maxSt);
    // footsteps
    const sp = Math.hypot(H.vx, H.vz);
    if (sp > 1.5 && H.act === 'free') { H.stepT -= dt * (H.sprint ? 1.4 : 1); if (H.stepT <= 0) { H.stepT = 0.33; G.audio.play('step'); } }
    animate(dt, sp > 1.2);
  };

  // ---------------------------------------------------------------- procedural animation
  const E = { out: (k) => 1 - Math.pow(1 - k, 3), in: (k) => k * k * k, io: (k) => G.easeInOut(k) };
  function seg(k, a, b) { return G.clamp((k - a) / (b - a), 0, 1); }
  function animate(dt, moving) {
    if (!H.root) return;
    const B = H.body, Pv = H.pivot, LA = H.lampArm;
    H.root.position.set(H.x, -(H.sink || 0), H.z); // wading: the feet go under the water
    H.root.rotation.y = H.facing;
    H.walkPhase += dt * (moving ? (H.sprint ? 15 : 11) : 2.5);
    // targets for this frame (start from the stance, then layer the action)
    let by = moving ? Math.abs(Math.sin(H.walkPhase)) * (H.sprint ? 0.13 : 0.09) : Math.sin(H.walkPhase) * 0.02;
    let bx = moving ? (H.sprint ? 0.22 : 0.1) : 0, bz = moving ? Math.sin(H.walkPhase * 0.5) * 0.05 : 0, byaw = 0, bpz = 0;
    let px = -0.35, py = 0.55, pz = 0, ppz = 0.1;         // sword pivot: up a little, out to the side
    let lx = Math.sin(H.walkPhase * 0.9) * (moving ? 0.2 : 0.05), ly = 0.35, lz = 0, lpz = 0.14; // shield arm
    let snap = 18;
    if (H.guard) { lx = -1.15; ly = 0.75; lz = -0.15; lpz = 0.24; bx = 0.08; by -= 0.04; px = -0.6; py = 0.9; }
    if (H.guard && H.guardT < 0.22) { const u = H.guardT / 0.22; ly = 0.75 - Math.sin(u * Math.PI) * 0.9; lx = -1.15 - Math.sin(u * Math.PI) * 0.2; snap = 40; }
    if (H.blockFx > 0) { bx -= 0.12 * H.blockFx / 0.18; lpz -= 0.08; }
    if (H.parryFx > 0) { const u = 1 - H.parryFx / 0.3; ly = -0.4 + u * 1.1; lx = -1.3; snap = 50; }
    switch (H.act) {
      case 'roll': {
        const k = H.actT / H.roll.dur;
        if (H.back) {
          // a quick hop back
          by = Math.sin(k * Math.PI) * 0.35; bx = -0.3 * Math.sin(k * Math.PI);
        } else {
          const th = E.io(seg(k, 0.02, 0.9)) * Math.PI * 2;
          const c = 0.75;
          B.rotation.x = th; B.position.set(0, c - c * Math.cos(th) + Math.sin(k * Math.PI) * 0.25, -c * Math.sin(th));
          B.rotation.y = 0; B.rotation.z = 0;
          Pv.rotation.set(0.4, 0.2, 0); LA.rotation.set(-0.6, 0.6, 0);
          poseLimbs(dt, 0.4, 0.2, 0, 0.1, -0.6, 0.6, 0, 0.14, 60);
          return;
        }
        break;
      }
      case 'atk': {
        const m = H.move, k = H.actT / m.dur, h0 = m.hit[0], h1 = m.hit[1];
        const w = E.out(seg(k, 0, h0)), s = E.out(seg(k, h0 - 0.04, h1 + 0.02)), r = E.io(seg(k, h1 + 0.06, 1));
        snap = 60;
        if (m.kind === 'slashR' || m.kind === 'slashL') {
          const sg = m.kind === 'slashR' ? 1 : -1;
          const from = 1.7 * sg, to = -1.55 * sg;
          py = G.lerp(G.lerp(0.55, from, w), to, s); py = G.lerp(py, 0.55, r);
          px = G.lerp(-0.1, 0.05, s) * (1 - r) + -0.35 * r;
          pz = 0.35 * sg * (1 - r);
          byaw = (0.45 * sg * w - 0.95 * sg * s) * (1 - r);
          bx = 0.1 + 0.18 * s * (1 - r); bpz = 0.06 * s;
          lx = -0.4; ly = 0.9 - 0.6 * s * sg;
          // carry the sword hand out in front while it sweeps across, so the blade passes the belly instead of through it
          ppz = 0.1 + 0.42 * Math.max(w, s) * (1 - r);
        } else if (m.kind === 'chop' || m.kind === 'heavy') {
          const hi = m.kind === 'heavy' ? -2.9 : -2.5;
          px = G.lerp(G.lerp(-0.35, hi, w), 0.75, s); px = G.lerp(px, -0.35, r);
          py = G.lerp(0.55, 0.05, w) * (1 - r) + 0.55 * r;
          bx = (-0.22 * w + 0.5 * s) * (1 - r);
          by += (m.kind === 'heavy' ? 0.18 * w * (1 - s) : 0) - 0.1 * s * (1 - r);
          lx = -0.6 * w; ly = 0.6;
        } else if (m.kind === 'thrust') {
          px = -0.05; py = 0.12 * (1 - s);
          ppz = G.lerp(G.lerp(0.1, -0.35, w), 0.55, s); ppz = G.lerp(ppz, 0.1, r);
          bx = (-0.1 * w + 0.35 * s) * (1 - r);
          byaw = (0.4 * w - 0.25 * s) * (1 - r);
          lx = -0.5; ly = 0.8;
        }
        break;
      }
      case 'drink': {
        const k = G.clamp(H.actT / 1.05, 0, 1), up = Math.sin(Math.min(1, k / 0.45) * Math.PI / 2) * (k < 0.8 ? 1 : 1 - (k - 0.8) / 0.2);
        lx = -2.3 * up; ly = 0.9 * up; lpz = 0.14 + 0.1 * up; bx = -0.12 * up;
        if (H.shield) H.shield.setEnabled(k > 0.9);
        if (H.flaskMesh) H.flaskMesh.setEnabled(k < 0.9);
        if (k > 0.45 && k < 0.7 && Math.random() < 0.5) G.fx.spawn(H.x + Math.sin(H.facing) * 0.4, 1.5, H.z + Math.cos(H.facing) * 0.4, 0, 1, 0, 0.4, 0.3, 0, G.hex('#ffb35a'), 0, -2);
        snap = 20;
        break;
      }
      case 'hurt': case 'stagger': case 'recoil': {
        const dur = H.act === 'recoil' ? 0.38 : H.hurtDur, k = G.clamp(H.actT / dur, 0, 1);
        const a = Math.sin(Math.min(1, k * 3) * Math.PI / 2) * (1 - k);
        bx = -0.45 * a * (H.act === 'stagger' ? 1.4 : 1); bz = (H.act === 'stagger' ? Math.sin(H.actT * 22) * 0.12 * (1 - k) : 0);
        px = -0.9 * a - 0.35; py = 1.2 * a + 0.4; lx = -0.8 * a; ly = 1.1 * a;
        snap = 30;
        break;
      }
      case 'dead': {
        const k = G.clamp(H.deadT / 0.9, 0, 1), e = E.out(k);
        B.rotation.set(-1.45 * e, 0, 0.2 * e);
        B.position.set(0, Math.sin(k * Math.PI) * 0.25 - Math.max(0, H.deadT - 2) * 0.3, 0);
        poseLimbs(dt, -1.6, 0.9, 0.4, 0.1, -1.4, 1.0, 0, 0.14, 10);
        return;
      }
    }
    if (H.act !== 'drink') { if (H.shield) H.shield.setEnabled(true); if (H.flaskMesh) H.flaskMesh.setEnabled(false); }
    // body: lean, yaw twist, bob (springy toward the target so poses have weight)
    const kb = 1 - Math.exp(-snap * dt);
    B.rotation.x += (bx - B.rotation.x) * kb;
    B.rotation.y += (byaw - B.rotation.y) * kb;
    B.rotation.z += (bz - B.rotation.z) * kb;
    B.position.x = 0; B.position.y += (by - B.position.y) * kb; B.position.z += (bpz - B.position.z) * kb;
    if (Math.abs(B.rotation.x) > 3) B.rotation.x = bx; // after a roll
    poseLimbs(dt, px, py, pz, ppz, lx, ly, lz, lpz, snap);
    // tail, lantern flicker and light
    H.tail.rotation.x = -0.2 + Math.sin(H.walkPhase * 0.8) * (moving ? 0.25 : 0.08);
    H.flame.scaling.setAll(0.7 + Math.sin(performance.now() * 0.02) * 0.06 + Math.random() * 0.04);
    H.light.position.set(H.x + Math.sin(H.facing - 1.2) * 0.5, 1.6, H.z + Math.cos(H.facing - 1.2) * 0.5);
    H.light.intensity = 1.0 + Math.sin(performance.now() * 0.013) * 0.05 + (H.hurtFlash > 0 ? 0.4 : 0);
    if (H.cape) H.cape.rotation.x = 0.16 + (moving ? (H.sprint ? 0.34 : 0.16) : 0) + Math.sin(H.walkPhase * 0.9) * (moving ? 0.05 : 0.015);
    if (H.lanternHalo) { const pu = 1 + Math.sin(performance.now() * 0.013) * 0.1; H.lanternHalo.scaling.setAll(pu); }
    if (H.rimLight) H.rimLight.position.set(H.x - Math.sin(H.facing) * 2.6, 2.6, H.z - Math.cos(H.facing) * 2.6);
    const flash = H.hurtFlash > 0 ? H.hurtFlash / 0.3 : 0;
    H.cloakMat.emissiveColor.set(H.furEm.r + flash * 0.9, H.furEm.g + flash * 0.15, H.furEm.b + flash * 0.1);
  }
  function poseLimbs(dt, px, py, pz, ppz, lx, ly, lz, lpz, snap) {
    const k = 1 - Math.exp(-snap * dt), Pv = H.pivot, LA = H.lampArm;
    Pv.rotation.x += (px - Pv.rotation.x) * k; Pv.rotation.y += (py - Pv.rotation.y) * k; Pv.rotation.z += (pz - Pv.rotation.z) * k;
    Pv.position.z += (ppz - Pv.position.z) * k;
    LA.rotation.x += (lx - LA.rotation.x) * k; LA.rotation.y += (ly - LA.rotation.y) * k; LA.rotation.z += (lz - LA.rotation.z) * k;
    LA.position.z += (lpz - LA.position.z) * k;
  }
  S.animate = animate;
})();
