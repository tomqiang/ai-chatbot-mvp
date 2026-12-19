// 烬灯 ASHLIGHT — 一二: Bubu's companion. Follows along his trail, throws little hearts,
// hugs him when he is low and picks him up when he falls (uses a revive).
(function () {
  const G = window.G;
  const V3 = BABYLON.Vector3;
  const B = (G.buddy = { root: null });
  let scene = null;

  const LINES = {
    start: ['布布，我们出发吧！', '一起把光找回来～', '我会一直跟着你的'],
    room: ['小心呀！', '好多小怪…', '布布加油！', '我来帮你！'],
    clear: ['好厉害！', '布布最棒了', '耶～', '抱一个！'],
    hurt: ['布布！', '痛不痛呀…', '小心点嘛'],
    low: ['我来抱抱你', '不许倒下哦', '给你一点力气'],
    revive: ['我把你抱起来啦', '起来起来～', '布布不要怕'],
    boss: ['好大一只…', '我们一起上！'],
    camp: ['今天也辛苦啦', '火好暖和', '布布，抱抱', '要出发了吗？', '星星好多呀'],
    relic: ['亮晶晶的！', '这个好看～'],
    idle: ['嘿嘿', '布布～', '我在这里哦', '哼哼哼～'],
  };

  B.init = function (sc) {
    scene = sc;
    // heart-shaped shot base
    const parts = [];
    const lobe = (x) => { const m = BABYLON.MeshBuilder.CreateSphere('hl', { diameter: 0.32, segments: 8 }, sc); m.position.set(x, 0.07, 0); return m; };
    parts.push(lobe(-0.09), lobe(0.09));
    const tip = BABYLON.MeshBuilder.CreateBox('ht', { size: 0.24 }, sc);
    tip.rotation.z = Math.PI / 4; tip.position.y = -0.07; tip.scaling.set(1, 1, 0.9);
    parts.push(tip);
    for (const p of parts) p.bakeCurrentTransformIntoVertices();
    const heart = BABYLON.Mesh.MergeMeshes(parts, true);
    heart.material = G.glowMat(sc, 'heartShot', G.hex('#ff7aa8'), 1.6);
    heart.isPickable = false;
    G.hideBase(heart);
    B.heartBase = heart;
    B.bubble = null;
  };

  B.build = function () {
    B.dispose();
    const sc = scene;
    const root = new BABYLON.TransformNode('yier', sc);
    const body = new BABYLON.TransformNode('yierBody', sc); body.parent = root;
    // 一二: white panda-bear, round head, solid black ears, black bow tie (toon: high emissive, ink hull)
    const W = G.hex('#fbf8f2');
    const fur = G.stdMat(sc, 'y_fur', { diffuse: W.scale(0.22), emissive: W.scale(0.82), specular: new BABYLON.Color3(0, 0, 0) });
    const ink = G.stdMat(sc, 'y_ink', { diffuse: G.hex('#2a2222').scale(0.2), emissive: G.hex('#2a2222').scale(0.9), specular: new BABYLON.Color3(0, 0, 0) });
    const cheek = G.stdMat(sc, 'y_cheek', { diffuse: G.hex('#f7a9b3').scale(0.2), emissive: G.hex('#f7a9b3').scale(0.86), specular: new BABYLON.Color3(0, 0, 0) });
    const mouthMat = G.stdMat(sc, 'y_mouth', { diffuse: G.hex('#3a2222').scale(0.2), emissive: G.hex('#3a2222').scale(0.9), specular: new BABYLON.Color3(0, 0, 0) });
    const tongueMat = G.stdMat(sc, 'y_tongue', { diffuse: G.hex('#ee7b7e').scale(0.2), emissive: G.hex('#ee7b7e').scale(0.85), specular: new BABYLON.Color3(0, 0, 0) });
    const shine = G.glowMat(sc, 'y_shine', G.hex('#ffffff'), 1);
    const parts = [], inked = [];
    const add = (m, mat, o) => {
      m.material = mat; m.parent = body; m.isPickable = false; parts.push(m);
      if (o !== false && !G.TEST) inked.push([m, o || 0.03]);
      return m;
    };
    const S = (n, d, seg) => BABYLON.MeshBuilder.CreateSphere(n, { diameter: d, segments: seg || 14 }, sc);
    const head = add(G.bun(sc, 'yhead', { w: 1.32, h: 1.14, d: 1.0, eb: 4.5, et: 2.2, q: 2.3, t0: 0.3, tw: 0.5 }), fur, 0.05);
    head.position.set(0, 1.16, 0.02);
    const torso = add(G.blob(sc, 'ytorso', 0.74, 0.62, 0.6, 2.4, 3.0, 18), fur, 0.035);
    torso.position.set(0, 0.41, 0);
    for (const s of [-1, 1]) {
      const ear = add(S('year', 0.36, 12), ink, 0.03); ear.position.set(0.44 * s, 1.56, 0.0); ear.scaling.set(1, 1, 0.62);
      const eye = add(S('yeye', 0.115, 12), ink, false); G.stick(eye, head, 0.25 * s, -0.109, 0.004); eye.scaling.set(1, 1.06, 0.35);
      const ch = add(S('ycheek', 0.26, 14), cheek, false); G.stick(ch, head, 0.442 * s, -0.262, -0.002); ch.scaling.set(1, 0.96, 0.15);
      const foot = add(G.blob(sc, 'yfoot', 0.26, 0.18, 0.32, 2.4, 3, 12), ink, 0.028); foot.position.set(0.17 * s, 0.09, 0.06);
      const arm = add(S('yarm', 0.2, 10), fur, 0.028); arm.position.set(0.38 * s, 0.48, 0.1); arm.scaling.set(1, 1.15, 1);
      if (s < 0) B.armL = arm; else B.armR = arm;
      // bow tie wings
      const w = add(G.blob(sc, 'ybow', 0.19, 0.16, 0.08, 2.2, 2.2, 10), ink, 0.012);
      G.stick(w, torso, 0.095 * s, 0.06, 0.02); w.rotation.z = 0.12 * s;
    }
    const knot = add(S('yknot', 0.075, 8), ink, false); G.stick(knot, torso, 0, 0.06, 0.045);
    // "ω" upper lip over a small open mouth with a pink tongue, same as 布布
    const lip = (cx) => { const p = []; for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12; p.push(new BABYLON.Vector3(cx - 0.036 * Math.cos(a), -0.032 * Math.sin(a), 0)); } return p; };
    for (const s of [-1, 1]) { const l = add(BABYLON.MeshBuilder.CreateTube('ylip', { path: lip(0.036 * s), radius: 0.011, tessellation: 8, cap: BABYLON.Mesh.CAP_ALL }, sc), mouthMat, false); G.stick(l, head, 0, -0.11, 0.006); }
    const mouth = add(G.blob(sc, 'ymouth', 0.12, 0.13, 0.05, 2.2, 2.2, 12), mouthMat, false); G.stick(mouth, head, 0, -0.18, 0);
    const tongue = add(G.blob(sc, 'ytongue', 0.09, 0.085, 0.04, 2.2, 2.2, 10), tongueMat, false); G.stick(tongue, head, 0, -0.195, 0.012);
    const bun = add(S('ybun', 0.16, 8), fur, 0.022); bun.position.set(0, 0.28, -0.31);
    for (const [m, w] of inked) { const h = G.inkHull(m, '#2e2424', w); if (h) parts.push(h); }
    root.scaling.set(0.92, 0.92, 0.92);
    B.eyes = parts.filter(m => m.name === 'yeye');
    B.feet = parts.filter(m => m.name === 'yfoot');
    B.root = root; B.body = body; B.parts = parts; B.mats = [fur, ink, cheek, shine, mouthMat, tongueMat];
    B.x = 0; B.z = 0; B.facing = 0; B.phase = 0; B.squash = 0;
    B.trail = []; B.trailT = 0; B.throwCd = 2; B.hugCd = 6; B.throwT = 0; B.hugT = 0; B.hopT = 0;
    B.sayCd = 4; B.state = 'follow';
  };

  B.dispose = function () {
    if (!B.root) return;
    for (const m of B.parts) m.dispose();
    for (const m of B.mats) m.dispose();
    B.body.dispose(); B.root.dispose();
    B.root = null;
    B.hideBubble();
  };

  B.place = function (x, z) {
    if (!B.root) B.build();
    B.x = x; B.z = z; B.trail = []; B.state = 'follow'; B.hugT = 0;
    B.root.position.set(x, 0, z);
    B.root.setEnabled(true);
  };

  // ---------------- speech bubbles ----------------
  B.say = function (key, force, who) {
    if (!B.root || !G.ui || !G.ui.layer) return;
    if (!force && B.sayCd > 0) return;
    const arr = LINES[key] || [key];
    const text = arr[(Math.random() * arr.length) | 0];
    if (!B.bubble) { B.bubble = document.createElement('div'); B.bubble.className = 'bubble'; G.ui.layer.appendChild(B.bubble); }
    B.bubble.textContent = text;
    B.bubble.className = 'bubble show' + (who === 'bubu' ? ' bubu' : '');
    B.bubbleWho = who || 'yier';
    B.bubbleT = 2.4;
    B.sayCd = 5 + Math.random() * 5;
  };
  B.hideBubble = function () { if (B.bubble) { B.bubble.className = 'bubble'; } B.bubbleT = 0; };
  const sp = { x: 0, y: 0, z: 0 };
  function updateBubble(dt) {
    if (!B.bubble || B.bubbleT <= 0) return;
    B.bubbleT -= dt;
    if (B.bubbleT <= 0) { B.hideBubble(); return; }
    const P = G.player;
    const wx = B.bubbleWho === 'bubu' && P.root ? P.x : B.x, wz = B.bubbleWho === 'bubu' && P.root ? P.z : B.z;
    const h = B.bubbleWho === 'bubu' ? 2.5 : 2.0;
    if (G.fx.toScreen(wx, h, wz, sp)) {
      B.bubble.style.transform = 'translate(' + (sp.x | 0) + 'px,' + (sp.y | 0) + 'px) translate(-50%,-100%)';
      B.bubble.style.opacity = B.bubbleT < 0.3 ? String(B.bubbleT / 0.3) : '1';
    }
  }

  // ---------------- behaviour ----------------
  function nearestEnemy(range) {
    let best = null, bd = range * range;
    const L = G.world.level;
    for (const e of G.enemies.list) {
      if (!e.alive || e.spawning) continue;
      const d = G.dist2(B.x, B.z, e.x, e.z);
      if (d < bd && G.world.los(L, B.x, B.z, e.x, e.z)) { bd = d; best = e; }
    }
    return best;
  }
  function throwHeart(e) {
    const L = G.world.level, P = G.player;
    const a = G.angTo(B.x, B.z, e.x, e.z);
    const floor = (L && L.floor) || 1;
    const dmg = Math.round((7 + floor * 2.2) * (1 + (P.stats ? (P.stats.dmgMul - 1) * 0.5 : 0)));
    G.combat.shot({
      x: B.x + Math.sin(a) * 0.5, z: B.z + Math.cos(a) * 0.5, y: 1.0, vx: Math.sin(a) * 15, vz: Math.cos(a) * 15,
      r: 0.4, dmg, owner: 'player', life: 1.3, homing: 4, color: '#ff7aa8', size: 0.4, kind: 'heart', base: B.heartBase, spin: 7,
    });
    B.facing = a; B.throwT = 0.35;
    G.audio.play('pop');
  }

  B.hug = function (revive) {
    const P = G.player;
    B.state = 'hug'; B.hugT = revive ? 1.2 : 0.9;
    B.x = P.x - Math.sin(P.facing) * -0.9; B.z = P.z - Math.cos(P.facing) * -0.9;
    B.facing = G.angTo(B.x, B.z, P.x, P.z);
    B.root.position.set(B.x, 0, B.z);
    G.fx.burst(P.x, 1.6, P.z, G.hex('#ff8fb1'), { n: revive ? 40 : 18, speed: 3.5, up: 1.4, life: 1, size: 0.45, grav: -1.5 });
    G.fx.ring(P.x, P.z, 0.4, revive ? 4 : 2.4, 0.6, G.hex('#ff8fb1'), 1);
    B.say(revive ? 'revive' : 'low', true);
  };

  B.update = function (dt, L) {
    if (!B.root) return;
    const P = G.player;
    B.sayCd -= dt; B.throwCd -= dt; B.hugCd -= dt;
    // trail of safe player positions
    B.trailT -= dt;
    if (B.trailT <= 0 && P.root) {
      B.trailT = 0.1;
      const last = B.trail[B.trail.length - 1];
      if (!last || G.dist(last.x, last.z, P.x, P.z) > 0.35) { B.trail.push({ x: P.x, z: P.z }); if (B.trail.length > 60) B.trail.shift(); }
    }
    const gs = G.game.state;
    let tx = B.x, tz = B.z, moving = false;
    if (B.state === 'hug') {
      B.hugT -= dt;
      B.facing = G.angTo(B.x, B.z, P.x, P.z);
      if (B.hugT <= 0) B.state = 'follow';
    } else if ((gs === 'camp' || gs === 'souls') && B.campSpot) {
      // she waits by the campfire and turns to look at Bubu when he comes close
      const d = G.dist(B.x, B.z, B.campSpot.x, B.campSpot.z);
      if (d > 0.2) {
        const a = G.angTo(B.x, B.z, B.campSpot.x, B.campSpot.z), sp = Math.min(d * 3, 5);
        B.x += Math.sin(a) * sp * dt; B.z += Math.cos(a) * sp * dt; B.facing = a; moving = d > 0.4;
      } else {
        const dP = G.dist(B.x, B.z, P.x, P.z);
        const want = dP < 7 || B.facePlayer > 0 ? G.angTo(B.x, B.z, P.x, P.z) : G.angTo(B.x, B.z, B.campSpot.x - 2.2, B.campSpot.z + 1.6);
        B.facing = G.lerpAngle ? G.lerpAngle(B.facing, want, Math.min(1, dt * 6)) : want;
      }
      B.facePlayer = (B.facePlayer || 0) - dt;
      if (B.sayCd <= 0) { if (G.dist(B.x, B.z, P.x, P.z) < 9) B.say('camp'); else B.sayCd = 4; }
    } else if (gs === 'title') {
      const cx = G.world.toWorld(15), cz = G.world.toWorld(15);
      tx = cx - 1.48; tz = cz - 2.8; B.x = tx; B.z = tz; B.facing = Math.PI + 0.63 + 0.065 * Math.sin(B.phase);
      B.sayCd = 99;
    } else {
      const dP = G.dist(B.x, B.z, P.x, P.z);
      if (dP > 16 || B.trail.length === 0) {
        // too far (teleport / new floor): pop in beside Bubu
        B.x = P.x - Math.sin(P.facing) * 1.4; B.z = P.z - Math.cos(P.facing) * 1.4;
        if (G.world.blockedAt(L, B.x, B.z) || G.world.tile(L, G.world.toTile(B.x), G.world.toTile(B.z)) === 0) { B.x = P.x; B.z = P.z; }
        B.trail = [{ x: P.x, z: P.z }];
        G.fx.burst(B.x, 0.8, B.z, G.hex('#ffd0de'), { n: 12, speed: 3, up: 1, life: 0.5, size: 0.35 });
      }
      // follow a point that lags behind on Bubu's trail, staying ~1.8 away
      let target = null;
      for (let i = B.trail.length - 1; i >= 0; i--) {
        const t = B.trail[i];
        if (G.dist(t.x, t.z, P.x, P.z) >= 1.8) { target = t; break; }
      }
      if (target) {
        const d = G.dist(B.x, B.z, target.x, target.z);
        if (d > 0.25) {
          const sp = Math.min(d * 3.2, (P.stats ? P.stats.speed : 7) * 1.25 + (dP > 6 ? 4 : 0));
          const a = G.angTo(B.x, B.z, target.x, target.z);
          B.x += Math.sin(a) * sp * dt; B.z += Math.cos(a) * sp * dt;
          B.facing = G.lerpAngle ? G.lerpAngle(B.facing, a, Math.min(1, dt * 10)) : a;
          moving = sp > 0.6;
        }
        // drop trail points she has passed
        while (B.trail.length > 1 && G.dist(B.trail[0].x, B.trail[0].z, B.x, B.z) < 0.6) B.trail.shift();
      }
      if (!moving && B.throwT <= 0) B.facing = G.angTo(B.x, B.z, P.x, P.z) * 0 + (B.facing);
      // combat help
      if (gs === 'run' && P.alive) {
        if (B.throwCd <= 0) {
          const e = nearestEnemy(11);
          if (e) { throwHeart(e); B.throwCd = 1.5; }
          else B.throwCd = 0.3;
        }
        if (B.hugCd <= 0 && P.hp > 0 && P.hp < P.stats.maxHp * 0.3) {
          B.hugCd = 22;
          const heal = Math.round(P.stats.maxHp * 0.12);
          P.hp = Math.min(P.stats.maxHp, P.hp + heal);
          G.fx.number(P.x, 2.4, P.z, '+' + heal, 'heal');
          G.audio.play('heal');
          B.hug(false);
        }
      }
      // idle chatter
      if (B.sayCd <= 0) {
        if (gs === 'camp') B.say('camp');
        else if (gs === 'run' && !G.game.activeRoom && Math.random() < 0.3) B.say('idle');
        else B.sayCd = 3;
      }
    }
    // ---- animate ----
    B.phase += dt * (moving ? 13 : 2.2);
    B.throwT -= dt;
    B.squash = G.damp(B.squash, 0, 10, dt);
    const hop = moving ? Math.abs(Math.sin(B.phase)) * 0.16 : 0;
    const breathe = Math.sin(B.phase) * 0.025;
    B.root.position.set(B.x, hop, B.z);
    B.root.rotation.y = B.facing;
    const sq = (moving ? Math.cos(B.phase * 2) * 0.05 : breathe) + B.squash;
    B.body.scaling.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
    G.polish.walkFeet(B.feet, B.phase, moving, 0.06);
    B.body.rotation.x = B.state === 'hug' ? 0.25 : moving ? 0.12 : 0;
    if (B.armL) {
      const up = B.throwT > 0 ? 0.35 : B.state === 'hug' ? 0.2 : 0;
      B.armR.position.y = 0.48 + up; B.armR.position.z = 0.1 + (B.throwT > 0 ? 0.15 : 0) + (B.state === 'hug' ? 0.2 : 0);
      B.armL.position.y = 0.48 + (B.state === 'hug' ? 0.2 : 0); B.armL.position.z = 0.1 + (B.state === 'hug' ? 0.2 : 0);
    }
    updateBubble(dt);
  };

  G.on && G.on('roomActivated', () => B.say('room'));
  G.on && G.on('roomCleared', () => { B.say('clear', true); if (B.root) B.squash = -0.25; });
  G.on && G.on('playerHurt', () => { if (Math.random() < 0.25) B.say('hurt'); });
  G.on && G.on('bossSpawned', () => B.say('boss', true));
  G.on && G.on('relicPicked', () => { if (Math.random() < 0.5) B.say('relic'); });
})();
