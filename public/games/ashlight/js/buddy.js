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
    const ink = G.stdMat(sc, 'y_ink', { diffuse: G.hex('#432823').scale(0.2), emissive: G.hex('#432823').scale(0.9), specular: new BABYLON.Color3(0, 0, 0) });
    const mouthMat = G.stdMat(sc, 'y_mouth', { diffuse: G.hex('#3a2222').scale(0.2), emissive: G.hex('#3a2222').scale(0.9), specular: new BABYLON.Color3(0, 0, 0) });
    const tongueMat = G.stdMat(sc, 'y_tongue', { diffuse: G.hex('#ff9899').scale(0.2), emissive: G.hex('#ff9899').scale(0.85), specular: new BABYLON.Color3(0, 0, 0) });
    const eyeMat=G.stdMat(sc,'y_eye',{diffuse:G.hex('#25100d'),emissive:G.hex('#422622'),specular:G.hex('#37252d')});
    const parts = [], inked = [];
    const add = (m, mat, o) => {
      m.material = mat; m.parent = body; m.isPickable = false; parts.push(m);
      if (o !== false && !G.TEST) inked.push([m, o || 0.03]);
      return m;
    };
    const S = (n, d, seg) => BABYLON.MeshBuilder.CreateSphere(n, { diameter: d, segments: seg || 14 }, sc);
    const head = add(G.bun(sc, 'yhead', { w: 1.135, h: .913, d: .883, eb: 3.72, et: 2.07, q: 2.34, taper: .042, t0:.47, tw:.52, nu:64, nv:52 }), fur, 0.018);
    head.position.set(0,1.25,.016);
    const dimensions = { w:.872, h:.804, d:.732, top:2.06, bottom:2.62 };
    const {w,h,d,top,bottom} = dimensions;
    const torso = add(G.blob(sc, 'ytorso',w,h,d,top,bottom,26),fur,.015);
    torso.position.set(0,.5,0);
    G.plush.shade(torso);
    for (const s of [-1, 1]) {
      const ear=add(S('year',.246,24),ink,.012);
      ear.position.set(.406*s,1.581,.041); ear.scaling.z=.82;
      const eye=add(S('yeye',.101,24),eyeMat,false);
      G.stick(eye,head,.207*s,-.104,.005); eye.scaling.z=.45;
      G.plush.face(head,parts,eye,s,true);
      const foot=add(G.blob(sc,'yfoot',.256,.248,.341,2.13,2.32,22),ink,.012);
      foot.position.set(.224*s,.11,.094); foot.rotation.y=s*.14;
      const arm=add(G.blob(sc,'yarm',.217,.36,.236,2.06,2.29,22),fur,.012);
      arm.position.set(.399*s,.526,.135); arm.rotation.z=.43*s;
      if(s<0) B.armL=arm; else B.armR=arm;
    }
    B.bow=G.plush.ribbon(body,parts);
    B.bag=G.plush.yellowBag(body,torso,parts,dimensions);
    // "ω" upper lip over a small open mouth with a pink tongue, same as 布布
    const lip = (cx) => { const p = []; for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12; p.push(new BABYLON.Vector3(cx - .028 * Math.cos(a), -.019 * Math.sin(a), 0)); } return p; };
    for (const s of [-1, 1]) { const l = add(BABYLON.MeshBuilder.CreateTube('ylip', { path: lip(.028 * s), radius: .009, tessellation: 8, cap: BABYLON.Mesh.CAP_ALL }, sc), mouthMat, false); G.stick(l, head, 0, -.112, .015); }
    const mouth = add(G.blob(sc, 'ymouth', 0.087, 0.145, 0.045, 2.28, 2.4, 14), mouthMat, false); G.stick(mouth, head, 0, -.19, .004);
    const tongue = add(G.blob(sc, 'ytongue', 0.061, 0.114, 0.035, 2.24, 2.34, 14), tongueMat, false); G.stick(tongue, head, 0, -.192,.014);
    B.neck=new BABYLON.TransformNode('yNeck',sc);
    B.neck.parent=body; B.neck.position.y=.83;
    for(const m of parts) {
      if (m.parent===body && /^y(head|ear|eye|lip|mouth|tongue)$/.test(m.name)) {
        m.parent=B.neck; m.position.y-=B.neck.position.y;
      }
    }
    const bun = add(S('ybun', 0.16, 8), fur, 0.022); bun.position.set(0, 0.28, -0.31);
    for (const [m, w] of inked) { const h = G.inkHull(m, '#2e2424', w); if (h) parts.push(h); }
    root.scaling.set(0.92, 0.92, 0.92);
    B.eyes = parts.filter(m => m.name === 'yeye');
    B.feet = parts.filter(m => m.name === 'yfoot');
    B.root = root; B.body = body; B.parts = parts; B.mats = [fur, ink, eyeMat, mouthMat, tongueMat];
    B.x = 0; B.z = 0; B.facing = 0; B.phase = 0; B.squash = 0;
    B.trail = []; B.trailT = 0; B.throwCd = 2; B.hugCd = 6; B.throwT = 0; B.hugT = 0; B.stride = 0;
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
      tx = cx - 1.48; tz = cz - 2.8; B.x = tx; B.z = tz; B.facing = Math.PI + 0.55 + 0.065 * Math.sin(B.phase);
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
          const sp = Math.min(d * 3.2, P.runSpeed() * 1.25 + (dP > 6 ? 4 : 0));
          const a = G.angTo(B.x, B.z, target.x, target.z);
          B.x += Math.sin(a) * sp * dt; B.z += Math.cos(a) * sp * dt;
          B.facing = G.lerpAngle ? G.lerpAngle(B.facing, a, Math.min(1, dt * 10)) : a;
          moving = sp > 0.6;
        }
        // drop trail points she has passed
        while (B.trail.length > 1 && G.dist(B.trail[0].x, B.trail[0].z, B.x, B.z) < 0.6) B.trail.shift();
      }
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
    B.stride = G.damp(B.stride,moving ? 1 : 0,moving ? 24 : 18,dt);
    B.phase += dt * (2.2 + 10.8*B.stride);
    B.throwT -= dt;
    B.squash = G.damp(B.squash, 0, 10, dt);
    const hop = Math.abs(Math.sin(B.phase)) * .16 * B.stride;
    const breathe = Math.sin(B.phase) * 0.025;
    B.root.position.set(B.x, hop, B.z);
    B.root.rotation.y = B.facing;
    const sq = breathe*(1-B.stride) + Math.cos(B.phase*2)*.065*B.stride + B.squash;
    B.body.scaling.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
    G.polish.walkFeet(B.feet, B.phase, moving, .08);
    B.body.rotation.x = G.damp(B.body.rotation.x,B.state === 'hug' ? .25 : .12*B.stride,18,dt);
    const look = gs==='title' ? Math.pow(Math.max(0,Math.cos(G.game.titleT*.85-4.05)),5) : 0;
    B.neck.rotation.z=.047*Math.sin(B.phase*.62)+.106*look;
    B.neck.rotation.y=.22*look;
    B.neck.rotation.x=-.088*look+.021*Math.sin(B.phase);
    // The bag pivots at its shoulder strap. Lag a little behind each hop.
    const swing = B.stride*Math.sin(B.phase-.54);
    B.bag.rotation.z = G.damp(B.bag.rotation.z,.14+.13*swing-.21*B.squash,16,dt);
    B.bag.rotation.x = -.09-.59*hop-.022*Math.sin(B.phase);
    B.bow.rotation.z=Math.sin(B.phase)*.048;
    const hug=B.state==='hug';
    const toss=Math.sin(Math.PI*G.clamp(B.throwT/.35,0,1));
    for(const s of [-1,1]) {
      const arm=s<0 ? B.armL : B.armR;
      const raise=hug ? 1 : s===1 ? toss+look*.46 : look*.37;
      arm.position.y=.564+.168*raise+(s<0 ? .043 : 0);
      arm.position.z=.115+.21*raise+s*Math.cos(B.phase)*.063*B.stride;
      arm.position.x=s*(.396-.152*raise);
      arm.rotation.z=s*(.41-.83*raise+.074*Math.sin(B.phase));
      arm.rotation.x=-.18-raise*.94;
    }
    updateBubble(dt);
  };

  G.on && G.on('roomActivated', () => B.say('room'));
  G.on && G.on('roomCleared', () => { B.say('clear', true); if (B.root) B.squash = -0.25; });
  G.on && G.on('playerHurt', () => { if (Math.random() < 0.25) B.say('hurt'); });
  G.on && G.on('bossSpawned', () => B.say('boss', true));
  G.on && G.on('relicPicked', () => { if (Math.random() < 0.5) B.say('relic'); });
})();
