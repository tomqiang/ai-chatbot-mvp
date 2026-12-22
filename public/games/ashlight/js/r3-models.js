// 烬灯 ASHLIGHT — region 3 bodies: procedural models for 钟壳甲虫, 吊绳鬼, 溺灯人 and 沉钟巨像.
// Pieces are merged per joint and material (a few draw calls per foe), like the owl in astral.js.
// Local forward is +Z. Each body: { root, meshes, play(), speed(), update(dt), flash(k, col), pose(f, dt), dispose() }.
(function () {
  const G = window.G;
  const R3 = (G.r3 = G.r3 || {});
  const PI = Math.PI;
  const rnd = (i) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

  function kit(scene, tag) {
    const B = BABYLON, M = B.MeshBuilder;
    const groups = new Map(), meshes = [], nodes = [];
    const paint = (name, hex, k = 0.28, spec = '#3a3550') => G.stdMat(scene, 'r3_' + tag + '_' + name, { diffuse: G.hex(hex), emissive: G.hex(hex).scale(k), specular: G.hex(spec) });
    const glow = (name, hex, k) => G.glowMat(scene, 'r3_' + tag + '_' + name, G.hex(hex), k);
    const node = (parent, x = 0, y = 0, z = 0) => { const n = new B.TransformNode('r3j', scene); n.parent = parent; n.position.set(x, y, z); nodes.push(n); return n; };
    function add(joint, m, mat, x = 0, y = 0, z = 0) {
      m.position.set(x, y, z); m.material = mat;
      if (!groups.has(joint)) groups.set(joint, new Map());
      const g = groups.get(joint); if (!g.has(mat)) g.set(mat, []); g.get(mat).push(m); return m;
    }
    const box = (w, h, d) => M.CreateBox('b', { width: w, height: h, depth: d }, scene);
    const cyl = (t, b, h, tess = 16) => M.CreateCylinder('c', { diameterTop: t, diameterBottom: b, height: h, tessellation: tess }, scene);
    const ball = (w, h, d, seg = 12) => M.CreateSphere('s', { diameterX: w, diameterY: h, diameterZ: d, segments: seg }, scene);
    const ring = (r, t, tess = 32) => M.CreateTorus('t', { diameter: r * 2, thickness: t, tessellation: tess }, scene);
    const plane = (w, h) => M.CreatePlane('p', { width: w, height: h, sideOrientation: B.Mesh.DOUBLESIDE }, scene);
    const tube = (pts, r, tess = 6) => tubeR(pts, () => r, tess);
    function tubeR(pts, rf, tess = 8) {
      const path = [];
      for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 5; k++) { const t = k / 5, a = pts[i], b = pts[i + 1]; path.push(new B.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)); }
      const e = pts[pts.length - 1]; path.push(new B.Vector3(e[0], e[1], e[2]));
      let total = 0; for (let i = 1; i < path.length; i++) total += B.Vector3.Distance(path[i - 1], path[i]);
      return M.CreateTube('tb', { path, radiusFunction: (i, d) => Math.max(0.004, rf(i, total ? d / total : 0)), tessellation: tess, cap: B.Mesh.CAP_ALL }, scene);
    }
    function finish() {
      for (const [joint, g] of groups) for (const [mat, parts] of g) {
        const m = parts.length === 1 ? parts[0] : B.Mesh.MergeMeshes(parts, true, true);
        m.parent = joint; m.material = mat; m.isPickable = false; meshes.push(m);
      }
      groups.clear();
    }
    let flashK = 0;
    const base = {
      meshes, play() {}, speed() {},
      flash(k, col) { flashK = k * 0.55; for (const m of meshes) m.overlayColor = col || G.hex('#ffae8c'); },
      tickFlash(dt) {
        if (flashK <= 0) return;
        flashK = Math.max(0, flashK - dt * 3.6);
        for (const m of meshes) { m.renderOverlay = flashK > 0; m.overlayAlpha = flashK; }
      },
    };
    return { B, M, scene, paint, glow, node, add, box, cyl, ball, ring, plane, tube, tubeR, finish, meshes, base };
  }
  // a small bell, mouth down
  function bell(K, joint, mat, lip, x, y, z, s) {
    K.add(joint, K.cyl(0.62 * s, 1.0 * s, 0.9 * s, 18), mat, x, y + 0.45 * s, z);
    K.add(joint, K.ball(0.62 * s, 0.36 * s, 0.62 * s, 10), mat, x, y + 0.9 * s, z);
    K.add(joint, K.ring(0.5 * s, 0.09 * s, 24), lip, x, y + 0.03 * s, z);
  }
  const damp = (v, to, k, dt) => G.damp(v, to, k, dt);

  // ======================================================================== 钟壳甲虫
  R3.makeShell = function (scene) {
    const K = kit(scene, 'shell');
    const bronze = K.paint('bronze', '#5e3d24', 0.2, '#ffcf8a'), bronzeL = K.paint('bronzeL', '#86592e', 0.22, '#ffd9a0'), patina = K.paint('patina', '#3f7f72', 0.28);
    const chit = K.paint('chit', '#2b2436', 0.24, '#8a7aa8'), chitL = K.paint('chitL', '#463c58', 0.26), iron = K.paint('iron', '#24212e', 0.2);
    const eye = K.glow('eye', '#ffb347', 2.1), crack = K.glow('crack', '#ff9a4a', 1.3);
    const root = K.node(null), body = K.node(root, 0, 0.18, 0), shell = K.node(body, 0, 0.75, -0.1), head = K.node(body, 0, 0.42, 0.95);
    const legL = K.node(body, -0.7, 0.42, 0), legR = K.node(body, 0.7, 0.42, 0);
    shell.rotation.x = 0.5;
    K.add(shell, K.cyl(1.15, 2.0, 1.45, 28), bronze);
    K.add(shell, K.ball(1.15, 0.6, 1.15, 14), bronzeL, 0, 0.72, 0);
    K.add(shell, K.ring(1.0, 0.16, 32), bronzeL, 0, -0.72, 0);
    K.add(shell, K.ring(0.7, 0.07, 28), patina, 0, -0.1, 0);
    K.add(shell, K.ring(0.85, 0.07, 28), patina, 0, -0.42, 0);
    for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; const p = K.add(shell, K.box(0.14, 0.4 + rnd(i) * 0.5, 0.04), patina, Math.sin(a) * 0.78, -0.25 + rnd(i + 2) * 0.3, Math.cos(a) * 0.78); p.rotation.y = a; p.rotation.x = -0.33; }
    K.add(shell, K.ring(0.16, 0.07, 12), bronzeL, 0, 0.98, 0).rotation.x = PI / 2;
    K.add(shell, K.box(0.05, 0.5, 0.05), crack, 0.5, 0.1, 0.62).rotation.z = 0.6;
    K.add(head, K.ball(0.95, 0.6, 0.8, 12), chit);
    for (const s of [-1, 1]) {
      K.add(head, K.tubeR([[s * 0.22, -0.1, 0.25], [s * 0.42, -0.12, 0.6], [s * 0.2, -0.1, 0.95]], (i, d) => 0.09 * (1 - d * 0.9), 6), chitL);
      for (const [ex, ey] of [[0.16, 0.12], [0.3, 0.02]]) K.add(head, K.ball(0.13, 0.13, 0.1, 8), eye, s * ex, ey, 0.36);
      K.add(head, K.tube([[s * 0.15, 0.22, 0.2], [s * 0.4, 0.55, 0.3], [s * 0.7, 0.62, 0.1]], 0.025, 5), chitL);
      const leg = s < 0 ? legL : legR;
      for (let i = 0; i < 3; i++) {
        const zz = 0.5 - i * 0.55;
        const pts = [[0, 0, zz], [s * 0.6, 0.33, zz + 0.1 - i * 0.1], [s * 0.85, -0.42, zz + 0.2 - i * 0.25]];
        K.add(leg, K.tubeR(pts, (k, d) => 0.11 - d * 0.06, 6), chit);
        K.add(leg, K.ball(0.2, 0.2, 0.2, 6), chitL, pts[1][0], pts[1][1], pts[1][2]);
        K.add(leg, K.cyl(0, 0.12, 0.3, 5), iron, pts[2][0], pts[2][1] - 0.1, pts[2][2]);
      }
    }
    K.finish();
    root.scaling.setAll(0.95);
    let time = 0;
    return Object.assign(K.base, {
      root, update(dt) { time += dt; this.tickFlash(dt); },
      pose(f, dt) {
        root.position.set(f.x, 0, f.z); root.rotation.y = f.facing;
        const flipped = f.state === 'flipped', walk = f.speed > 0.2 || f.state === 'ram';
        const k = walk ? (f.state === 'ram' ? 22 : 11) : 2;
        legL.rotation.x = Math.sin(time * k) * (walk ? 0.35 : 0.05); legR.rotation.x = -legL.rotation.x;
        body.rotation.z = damp(body.rotation.z, flipped ? PI : 0, 9, dt);
        body.position.y = damp(body.position.y, flipped ? 1.55 : 0.18 + (walk ? Math.abs(Math.sin(time * k)) * 0.05 : 0), 9, dt);
        if (flipped) { legL.rotation.z = Math.sin(time * 18) * 0.4; legR.rotation.z = -legL.rotation.z; } else legL.rotation.z = legR.rotation.z = 0;
        const wind = f.state === 'windup' ? Math.min(1, f.t / (f.windup || 0.6)) : 0;
        body.rotation.x = damp(body.rotation.x, f.state === 'ram' ? 0.18 : f.pending === 'ram' ? -0.2 * wind : -0.12, 10, dt);
        shell.position.x = f.pending === 'ram' && wind ? Math.sin(time * 60) * 0.04 * wind : 0; // rattles before it rams
        head.position.z = damp(head.position.z, f.pending === 'bite' && wind ? 1.25 : 0.95, 12, dt);
        if (!f.alive) { body.rotation.z = damp(body.rotation.z, PI, 4, dt); }
      },
      dispose() { root.dispose(); },
    });
  };

  // ======================================================================== 吊绳鬼 (hangs head-down by its bound ankles from a beam)
  R3.makeHanger = function (scene) {
    const K = kit(scene, 'hanger');
    const rope = K.paint('rope', '#b5895a', 0.3), red = K.paint('red', '#9c2f3a', 0.3), rag = K.paint('rag', '#3e3a4e', 0.3), ragD = K.paint('ragD', '#25222f', 0.3);
    const skin = K.paint('skin', '#9d9488', 0.3), iron = K.paint('iron', '#24212e', 0.2), eye = K.glow('eye', '#ff5a5a', 2.3);
    const root = K.node(null), body = K.node(root, 0, 3.7, 0), armL = K.node(body, -0.3, 1.85, 0), armR = K.node(body, 0.3, 1.85, 0), ropeN = K.node(root, 0, 0, 0);
    // body built hanging: ankles at y=0 (local), head toward +y in local, and the whole body node is flipped
    for (const s of [-1, 1]) K.add(body, K.tubeR([[s * 0.08, 0, 0], [s * 0.16, 0.6, 0.05], [s * 0.18, 1.05, 0]], (k, d) => 0.11 + d * 0.05, 6), skin);
    K.add(body, K.ring(0.14, 0.06, 14), red, 0, 0.12, 0).rotation.x = PI / 2;
    K.add(body, K.cyl(0.8, 0.62, 1.1, 12), rag, 0, 1.55, 0);
    for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; const t = K.add(body, K.plane(0.22, 0.55 + rnd(i) * 0.4), ragD, Math.sin(a) * 0.32, 2.1 + rnd(i + 1) * 0.15, Math.cos(a) * 0.32); t.rotation.y = a; }
    K.add(body, K.ball(0.7, 0.4, 0.55, 10), rag, 0, 2.05, 0);
    K.add(body, K.ball(0.55, 0.65, 0.52, 12), skin, 0, 2.5, 0.05);
    for (const s of [-1, 1]) K.add(body, K.ball(0.09, 0.09, 0.06, 6), eye, s * 0.12, 2.45, 0.29);
    for (let i = 0; i < 8; i++) K.add(body, K.tube([[(rnd(i) - 0.5) * 0.4, 2.75, 0.05 + (rnd(i + 3) - 0.5) * 0.35], [(rnd(i) - 0.5) * 0.55, 3.2 + rnd(i + 7) * 0.4, 0.05 + (rnd(i + 3) - 0.5) * 0.5]], 0.025, 4), ragD);
    for (const [s, arm] of [[-1, armL], [1, armR]]) {
      K.add(arm, K.tubeR([[0, 0, 0], [s * 0.25, 0.65, 0.2], [s * 0.15, 1.4, 0.35]], (k, d) => 0.12 - d * 0.04, 6), skin);
      for (let f = 0; f < 4; f++) K.add(arm, K.cyl(0.01, 0.04, 0.35, 4), skin, s * 0.15 + (f - 1.5) * 0.05, 1.6, 0.38);
    }
    // the rope from the beam down to its ankles (a unit tube scaled to length)
    K.add(ropeN, K.cyl(0.08, 0.08, 1, 6), rope, 0, 0.5, 0);
    K.finish();
    body.rotation.z = PI;
    let time = 0, beamY = 5.3;
    return Object.assign(K.base, {
      root, update(dt) { time += dt; this.tickFlash(dt); },
      setBeam(y) { beamY = y; },
      pose(f, dt) {
        root.position.set(f.x, 0, f.z); root.rotation.y = f.facing;
        const hanging = f.state === 'hang' || f.state === 'warn';
        if (hanging) {
          const sway = Math.sin(time * 1.3 + f.homeX) * 0.06 + (f.state === 'warn' ? Math.sin(time * 30) * 0.03 : 0);
          body.position.set(0, 3.7, 0); body.rotation.set(sway, 0, PI);
          ropeN.setEnabled(true); ropeN.position.y = 3.7; ropeN.scaling.y = beamY - 3.7;
          armL.rotation.x = armR.rotation.x = Math.sin(time * 1.7) * 0.15;
          f.dropT = 0;
          return;
        }
        // falling then on its feet: it flips upright as it drops (body origin at its ankles)
        f.dropT = (f.dropT || 0) + dt;
        const fall = Math.min(1, f.dropT / 0.28);
        ropeN.setEnabled(false);
        body.position.y = damp(body.position.y, fall < 1 ? 3.7 * (1 - fall * fall) + 2.9 * fall * fall : 0, fall < 1 ? 60 : 12, dt);
        body.rotation.z = damp(body.rotation.z, f.state === 'landed' && f.t < 0.5 ? PI * 0.5 : 0, 7, dt);
        body.rotation.x = damp(body.rotation.x, f.state === 'pounce' ? 0.7 : f.state === 'landed' ? 0.4 : 0.35, 9, dt);
        const wind = f.state === 'windup' ? Math.min(1, f.t / (f.windup || 0.5)) : 0;
        const swing = f.state === 'recover' && f.t < 0.25 ? 1 : 0;
        armL.rotation.x = damp(armL.rotation.x, wind ? -1.6 * wind : swing ? 1.2 : Math.sin(time * 6) * (f.speed > 0.2 ? 0.4 : 0.1), 14, dt);
        armR.rotation.x = damp(armR.rotation.x, wind ? -1.6 * wind : swing ? 1.2 : -Math.sin(time * 6) * (f.speed > 0.2 ? 0.4 : 0.1), 14, dt);
        if (!f.alive) body.rotation.z = damp(body.rotation.z, PI / 2, 4, dt);
      },
      dispose() { root.dispose(); },
    });
  };

  // ======================================================================== 溺灯人 (only its lantern shows while it waits under the water)
  R3.makeDrowned = function (scene) {
    const K = kit(scene, 'drowned');
    const flesh = K.paint('flesh', '#5d7a7f', 0.3, '#9fd0d8'), fleshD = K.paint('fleshD', '#3a4f58', 0.3), rag = K.paint('rag', '#2a3a44', 0.3), iron = K.paint('iron', '#24212e', 0.2), weed = K.paint('weed', '#3e5a3a', 0.3);
    const lampM = K.glow('lamp', '#8ff0ff', 2.2), eye = K.glow('eye', '#c8fbff', 2.1), maw = K.paint('maw', '#10161c', 0.1);
    const root = K.node(null), body = K.node(root, 0, 0, 0), head = K.node(body, 0, 1.95, 0.45), lamp = K.node(root, 0, 0, 0);
    const armL = K.node(body, -0.65, 1.55, 0.1), armR = K.node(body, 0.65, 1.55, 0.1);
    K.add(body, K.ball(1.45, 1.6, 1.15, 14), flesh, 0, 1.1, 0);
    K.add(body, K.ball(1.6, 0.7, 1.25, 12), rag, 0, 1.55, -0.05);
    for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; K.add(body, K.tube([[Math.sin(a) * 0.65, 1.55, Math.cos(a) * 0.5], [Math.sin(a) * 0.72, 0.85 - rnd(i) * 0.3, Math.cos(a) * 0.58]], 0.035, 4), weed); }
    K.add(body, K.tubeR([[0, 1.9, -0.35], [0, 2.9, -0.6], [0, 3.35, 0.0]], (k, d) => 0.09 - d * 0.05, 6), fleshD);
    for (const s of [-1, 1]) K.add(body, K.cyl(0.3, 0.42, 1.0, 8), fleshD, s * 0.35, 0.4, 0);
    K.add(head, K.ball(0.75, 0.68, 0.7, 12), flesh);
    K.add(head, K.ball(0.4, 0.22, 0.2, 8), maw, 0, -0.14, 0.3);
    for (const s of [-1, 1]) K.add(head, K.ball(0.13, 0.1, 0.06, 6), eye, s * 0.17, 0.1, 0.32);
    for (const [s, arm] of [[-1, armL], [1, armR]]) {
      K.add(arm, K.tubeR([[0, 0, 0], [s * 0.4, -0.25, 0.6], [s * 0.1, -0.4, 1.35]], (k, d) => 0.15 - d * 0.06, 6), flesh);
      for (let f = 0; f < 4; f++) { const a = (f - 1.5) * 0.32; K.add(arm, K.cyl(0.015, 0.05, 0.55, 4), fleshD, s * 0.1 + Math.sin(a) * 0.12, -0.45, 1.65).rotation.x = PI / 2.2; }
    }
    // the lantern: its own node so it can float on the surface while the body hides below
    K.add(lamp, K.cyl(0.05, 0.05, 0.2, 5), iron, 0, 0.2, 0);
    K.add(lamp, K.cyl(0.18, 0.38, 0.12, 6), iron, 0, 0.08, 0);
    for (let k = 0; k < 4; k++) K.add(lamp, K.cyl(0.035, 0.035, 0.45, 4), iron, Math.sin(k * PI / 2) * 0.17, -0.18, Math.cos(k * PI / 2) * 0.17);
    K.add(lamp, K.ball(0.32, 0.42, 0.32, 8), lampM, 0, -0.18, 0);
    K.add(lamp, K.cyl(0.38, 0.2, 0.1, 6), iron, 0, -0.45, 0);
    K.finish();
    let time = 0;
    return Object.assign(K.base, {
      root, update(dt) { time += dt; this.tickFlash(dt); },
      pose(f, dt) {
        root.position.set(f.x, 0, f.z); root.rotation.y = f.facing;
        const under = f.state === 'lurk', rising = f.state === 'rise';
        const want = under ? -3.6 : rising ? -3.6 + 3.6 * Math.min(1, f.t / (f.def.rise || 1)) : 0;
        body.position.y = under || rising ? want : damp(body.position.y, 0, 8, dt);
        body.setEnabled(!under);
        if (under || rising) lamp.position.set(Math.sin(time * 0.7) * 0.15, 0.55 + Math.sin(time * 1.6) * 0.06 + (rising ? Math.min(1, f.t) * 2.6 : 0), 0.2);
        else lamp.position.set(0, body.position.y + 3.15, 0.15);
        body.rotation.x = damp(body.rotation.x, f.state === 'holding' ? 0.45 : 0.22, 8, dt);
        const wind = f.state === 'windup' ? Math.min(1, f.t / (f.windup || 0.6)) : 0;
        const grab = f.state === 'holding' || (f.state === 'rise' && f.t > 0.6);
        armL.rotation.x = damp(armL.rotation.x, grab ? -0.3 : wind ? -1.1 * wind : 0.1 + Math.sin(time * 2) * 0.08, 12, dt);
        armR.rotation.x = armL.rotation.x;
        armL.rotation.y = damp(armL.rotation.y, grab ? 0.5 : 0, 10, dt); armR.rotation.y = -armL.rotation.y;
        head.rotation.x = Math.sin(time * 1.1) * 0.08;
        if (!f.alive) body.position.y = damp(body.position.y, -2.6, 2, dt);
      },
      dispose() { root.dispose(); },
    });
  };

  // ======================================================================== 沉钟巨像
  // Built in "tower units" (about 11 tall) then scaled down; joints: hips, legs, body (bell, head, beam), arms, elbows, hammer.
  R3.makeColossus = function (scene) {
    const K = kit(scene, 'colossus'), M = K.M;
    const bronze = K.paint('bronze', '#6e4628', 0.2, '#ffcf8a'), bronzeL = K.paint('bronzeL', '#9a6a36', 0.22, '#ffd9a0'), patina = K.paint('patina', '#3f7f72', 0.28);
    const stone = K.paint('stone', '#4c475e', 0.26), stoneL = K.paint('stoneL', '#666079', 0.28), iron = K.paint('iron', '#25212e', 0.2, '#8a84a0'), wood = K.paint('wood', '#4a3226', 0.22), moss = K.paint('moss', '#46624a', 0.3);
    const ember = K.glow('ember', '#ffae4a', 2.0), crack = K.glow('crack', '#ff8a3a', 1.6), rune = K.glow('rune', '#ffcf7a', 1.3);
    const root = K.node(null), hips = K.node(root, 0, 2.55, 0), body = K.node(hips, 0, 0, 0);
    const legs = [-1, 1].map((s) => { const n = K.node(hips, s * 1.35, 0, 0); return n; });
    const head = K.node(body, 0, 5.6, 0.15);
    const shoulders = [-1, 1].map((s) => K.node(body, s * 2.55, 4.0, 0));
    const elbows = shoulders.map((sh, i) => K.node(sh, (i ? 1 : -1) * 0.42, -2.45, 0.15));
    const heart = K.node(body, 0, 2.05, 1.95), cracks = K.node(body, 0, 0, 0);
    const hammer = K.node(null); // world space: follows the right hand, or flies when thrown
    const chainL = []; // chain link nodes between hand and hammer
    // legs: stacked masonry drums with bronze greaves and a broad foot (joint at the hip)
    for (const [i, leg] of legs.entries()) {
      const s = i ? 1 : -1;
      for (let k = 0; k < 3; k++) { const d = K.add(leg, K.cyl(1.15 + k * 0.12, 1.35 + k * 0.1, 0.7, 7), k % 2 ? stoneL : stone, 0, -1.8 + k * 0.68, 0); d.rotation.y = k * 0.5 + s; }
      K.add(leg, K.cyl(1.55, 1.55, 0.38, 16), bronze, 0, 0, 0);
      K.add(leg, K.ring(0.78, 0.1, 20), patina, 0, -0.17, 0);
      K.add(leg, K.box(2.0, 0.5, 2.5), stone, 0, -2.3, 0.3);
      for (let k = 0; k < 4; k++) K.add(leg, K.box(0.32, 0.36, 0.5), stoneL, (k - 1.5) * 0.46, -2.29, 1.55);
      K.add(leg, K.box(1.1, 0.12, 0.9), moss, 0.1, -1.05, 0.55);
    }
    // the bell: flared bronze, lip ring, patina bands and drips, a band of runes
    K.add(body, K.cyl(2.7, 4.9, 4.0, 40), bronze, 0, 2.35, 0);
    K.add(body, K.cyl(2.1, 2.7, 0.9, 40), bronze, 0, 4.75, 0);
    K.add(body, K.ball(2.1, 0.8, 2.1, 20), bronzeL, 0, 5.2, 0);
    K.add(body, K.ring(2.42, 0.42, 40), bronzeL, 0, 0.4, 0);
    for (const [y, d] of [[1.0, 4.5], [3.35, 3.38], [4.15, 2.92]]) K.add(body, K.ring(d / 2, 0.16, 36), patina, 0, y, 0);
    for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2 + 0.2; const p = K.add(body, K.box(0.22, 0.9 + rnd(i) * 1.1, 0.06), patina, Math.sin(a) * 2.02, 2.8 - rnd(i + 3) * 0.6, Math.cos(a) * 2.02); p.rotation.y = a; p.rotation.x = -0.27; }
    for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; const g = K.add(body, K.box(0.18, 0.28, 0.05), rune, Math.sin(a) * 1.82, 3.75, Math.cos(a) * 1.82); g.rotation.y = a; g.rotation.z = (i % 3 - 1) * 0.4; }
    K.add(body, K.cyl(3.4, 3.4, 0.05, 32), ember, 0, 0.23, 0); // the heart's glow under the bell mouth
    // phase 2: a broken hole in the front, the ember heart, jagged cracks and bent shards (hidden until the bell cracks)
    heart.rotation.x = -0.27;
    K.add(heart, K.ball(1.35, 1.6, 0.4, 16), iron, 0, 0, -0.05);
    K.add(heart, K.ball(1.0, 1.25, 0.6, 16), ember, 0, 0, 0.02);
    for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; const sh = K.add(heart, K.cyl(0, 0.34, 0.6, 4), bronzeL, Math.cos(a) * 0.78, Math.sin(a) * 0.92, 0.05); sh.rotation.z = a - PI / 2; sh.rotation.x = 0.5; }
    for (const [x, y, z, pts] of [[0.6, 2.6, 2.0, [[0, 0], [0.4, 0.5], [0.3, 1.0], [0.7, 1.5]]], [-0.7, 2.5, 1.95, [[0, 0], [-0.5, 0.35], [-0.4, 0.9], [-0.9, 1.2]]], [0.3, 1.5, 2.15, [[0, 0], [0.3, -0.4], [0.1, -0.9]]], [-0.4, 1.5, 2.12, [[0, 0], [-0.4, -0.5], [-0.3, -0.95]]], [1.6, 3.0, 1.2, [[0, 0], [0.2, 0.6], [0.1, 1.1]]]]) {
      K.add(cracks, K.tube(pts.map(([u, v]) => [x + u, y + v, z - Math.abs(u) * 0.2]), 0.05, 4), crack);
    }
    // head: an open belfry, four pillars, a small bell inside, spired roof, and a glowing slit to look through
    K.add(head, K.box(1.9, 0.35, 1.9), stoneL, 0, 0.18, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.add(head, K.box(0.32, 1.4, 0.32), stone, sx * 0.75, 1.05, sz * 0.75);
    K.add(head, K.cyl(0.45, 0.85, 0.75, 16), bronzeL, 0, 1.15, 0);
    K.add(head, K.ball(0.32, 0.32, 0.32, 8), ember, 0, 0.75, 0);
    K.add(head, K.box(2.1, 0.3, 2.1), stoneL, 0, 1.9, 0);
    K.add(head, K.cyl(0, 2.6, 1.8, 4), iron, 0, 2.95, 0).rotation.y = PI / 4;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.add(head, K.cyl(0, 0.42, 1.0, 4), iron, sx * 0.95, 2.4, sz * 0.95);
    K.add(head, K.box(1.0, 0.13, 0.1), ember, 0, 0.62, 0.86);
    // the broken belfry beam across the shoulders, iron straps, chains with little bells
    K.add(body, K.box(7.6, 0.62, 0.7), wood, 0, 4.6, -0.85).rotation.z = 0.06;
    for (const x of [-3.2, -1.3, 1.3, 3.2]) K.add(body, K.box(0.12, 0.74, 0.82), iron, x, 4.6 + x * 0.06, -0.85);
    for (const [x, n] of [[-3.5, 4], [3.55, 3]]) {
      for (let i = 0; i < n; i++) { const l = K.add(body, K.ring(0.15, 0.06, 10), iron, x, 4.1 - i * 0.26 + x * 0.06, -0.85); l.rotation.x = i % 2 ? PI / 2 : 0; }
      bell(K, body, bronzeL, bronze, x, 3.65 - n * 0.26 + x * 0.06, -0.85, 0.5);
    }
    // shoulders, upper arms, forearms and fists in stone with bronze plates
    for (const [i, sh] of shoulders.entries()) {
      const s = i ? 1 : -1, el = elbows[i];
      K.add(sh, K.ball(1.9, 1.6, 1.8, 14), stone);
      K.add(sh, K.ball(1.7, 0.9, 1.6, 12), bronzeL, s * 0.1, 0.5, 0).rotation.z = -s * 0.3;
      for (let k = 0; k < 3; k++) K.add(sh, K.cyl(0, 0.3, 0.6, 4), iron, s * (0.2 + k * 0.35), 1.0 - k * 0.08, -0.1);
      K.add(sh, K.cyl(0.95, 1.15, 2.2, 9), stoneL, s * 0.3, -1.25, 0.1).rotation.z = s * 0.15;
      K.add(el, K.ring(0.66, 0.22, 24), bronze, 0, 0, 0);
      K.add(el, K.cyl(0.9, 1.1, 1.6, 9), stone, 0.05, -0.85, 0.1);
      K.add(el, K.box(1.35, 0.95, 1.4), stoneL, 0.1, -1.9, 0.2);
      for (let k = 0; k < 3; k++) K.add(el, K.box(0.32, 0.6, 0.36), stone, 0.1 + (k - 1) * 0.42, -2.5, 0.7);
      for (let k = 0; k < 4; k++) K.add(el, K.ball(0.12, 0.12, 0.12, 6), bronzeL, 0.1 + (k - 1.5) * 0.36, -2.05, 0.92);
    }
    // the hammer: the clapper of a giant bell on an iron haft, gripped at the haft's end (hammer origin = the grip)
    K.add(hammer, K.cyl(0.36, 0.36, 3.4, 10), iron, 0, -1.7, 0);
    K.add(hammer, K.ring(0.3, 0.1, 14), bronzeL, 0, -0.2, 0);
    K.add(hammer, K.ball(1.7, 2.1, 1.7, 16), iron, 0, -4.1, 0);
    K.add(hammer, K.ring(0.88, 0.16, 28), bronzeL, 0, -3.95, 0);
    for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2; K.add(hammer, K.box(0.12, 0.5, 0.05), crack, Math.sin(a) * 0.84, -4.35, Math.cos(a) * 0.84).rotation.y = a; }
    // chain links for the throw: thin-instanced from one link mesh
    const link = M.CreateTorus('r3chain', { diameter: 0.5, thickness: 0.13, tessellation: 10 }, scene);
    link.material = iron; link.isPickable = false; link.alwaysSelectAsActiveMesh = true;
    const CH = 14, mats = new Float32Array(16 * CH);
    link.thinInstanceSetBuffer('matrix', mats, 16, false);
    K.finish();
    K.meshes.push(link);
    const S = 0.6; root.scaling.setAll(S); hammer.scaling.setAll(S);
    let time = 0, stepPhase = 0;
    const hand = new BABYLON.TransformNode('r3hand', scene); hand.parent = elbows[1]; hand.position.set(0.1, -2.1, 0.45);
    const tmpM = new BABYLON.Matrix(), tmpQ = new BABYLON.Quaternion(), tmpV = new BABYLON.Vector3(), tmpS = new BABYLON.Vector3();
    heart.setEnabled(false); cracks.setEnabled(false);
    const api = Object.assign(K.base, {
      root, hammer,
      update(dt) { time += dt; this.tickFlash(dt); },
      handPos() { hand.computeWorldMatrix(true); return hand.getAbsolutePosition(); },
      hammerHead() { hammer.computeWorldMatrix(true); return BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(0, -4.1, 0), hammer.getWorldMatrix()); },
      pose(f, dt) {
        const st = f.state, P = f.phase === 2;
        root.position.x = f.x; root.position.z = f.z; root.rotation.y = f.facing;
        heart.setEnabled(P); cracks.setEnabled(P);
        const kW = (w) => Math.min(1, f.t / w);
        // walk: heavy steps, the hips bob and tilt; each foot fall reports a step for dust and shake
        const moving = f.speed > 0.3 && (st === 'chase');
        if (moving) stepPhase += dt * f.speed * 0.9;
        const sw = moving ? Math.sin(stepPhase * PI) : 0;
        legs[0].rotation.x = damp(legs[0].rotation.x, sw * 0.38, 10, dt);
        legs[1].rotation.x = damp(legs[1].rotation.x, -sw * 0.38, 10, dt);
        let hipY = 2.55 + (moving ? -Math.abs(Math.sin(stepPhase * PI)) * 0.18 : 0), lean = 0, twist = 0, rootY = 0;
        // arms default: right arm drags the hammer, left arm hangs
        let rx = 0.25, rz = 0.18, ry = 0, ex = -0.3, lx = 0.15 + sw * 0.2, lz = -0.12, lex = -0.25;
        if (st === 'intro' || st === 'crack') { const k = kW(st === 'crack' ? 2.6 : 2.4); lean = -0.25 * Math.sin(PI * k); rx = -1.2 * Math.sin(PI * k); lx = -1.2 * Math.sin(PI * k); body.rotation.z = st === 'crack' ? Math.sin(time * 30) * 0.03 * (1 - k) : 0; }
        else if (st === 'sweepW') { const k = kW(R3.COLOSSUS.sweep.wind[P ? 1 : 0]); twist = 0.8 * k; rx = -0.6 * k; rz = 1.3 * k; ry = 0.9 * k; ex = -0.5; lean = -0.08 * k; }
        else if (st === 'slamW') { const k = kW(R3.COLOSSUS.slam.wind[P ? 1 : 0]); rx = -2.9 * k; rz = 0.2; ex = -0.6 * k; lx = -2.6 * k; lean = -0.22 * k; hipY -= 0.1 * k; }
        else if (st === 'recover' && f.last === 'sweep') { const k = kW(0.25); twist = 0.8 - 1.6 * k; rx = -0.6 + 0.3 * k; rz = 1.3 - 0.8 * k; ry = 0.9 - 1.8 * k; }
        else if (st === 'recover' && f.last === 'slam') { const k = kW(0.18); rx = -2.9 + 3.6 * k; lx = -2.6 + 3.2 * k; lean = 0.35 * k; hipY -= 0.35 * k; ex = -0.2; }
        else if (st === 'crouch') { const k = kW(R3.COLOSSUS.leap.crouch[P ? 1 : 0]); hipY -= 0.9 * k; lean = 0.2 * k; rx = 0.6 * k; lx = 0.6 * k; legs[0].rotation.x = legs[1].rotation.x = -0.5 * k; }
        else if (st === 'air') { const k = kW(R3.COLOSSUS.leap.air); rootY = Math.sin(PI * k) * 5.5; rx = lx = -1.2; lean = -0.15 + 0.4 * k; legs[0].rotation.x = legs[1].rotation.x = 0.4; }
        else if (st === 'stuck') { hipY = 0.3; lean = 0.08 + Math.sin(time * 9) * 0.03 * Math.min(1, f.t); rx = lx = -0.4 + Math.sin(time * 7) * 0.2; legs[0].rotation.x = legs[1].rotation.x = -1.2; body.rotation.z = Math.sin(time * 5) * 0.04; }
        else if (st === 'tossW') { const k = kW(R3.COLOSSUS.toss.wind); rx = -2.6 * k; rz = 0.7 * k; twist = 0.5 * k; lean = -0.1 * k; }
        else if (st === 'tossOut' || st === 'tossHold' || st === 'tossBack') { rx = -1.4; rz = 0.25; twist = -0.25; lean = 0.12; }
        else if (st === 'tollW') { const k = kW(R3.COLOSSUS.toll.wind); rx = -2.2 * k; rz = -0.5 * k; ry = -0.6 * k; twist = -0.4 * k; }
        else if (st === 'recover' && f.last === 'toll') { const k = kW(0.15); rx = -2.2 + 2.6 * k; ry = -0.6; twist = -0.4 + 0.4 * k; }
        else if (st === 'broken' || st === 'parried' || st === 'riposted' || st === 'stagger') { hipY -= 0.6; lean = 0.35; rx = 0.9; lx = 0.9; }
        if (st !== 'intro' && st !== 'crack' && st !== 'stuck') body.rotation.z = damp(body.rotation.z, 0, 8, dt);
        if (!f.alive) { const k = Math.min(1, f.deadT / 2.2); hipY = 2.55 - 2.2 * k; lean = 0.55 * k; rx = lx = 0.8 * k; rootY = -Math.max(0, f.deadT - 4) * 0.9; }
        const fast = st === 'recover' && f.t < 0.3 ? 30 : 9;
        hips.position.y = damp(hips.position.y, hipY, 10, dt);
        body.rotation.x = damp(body.rotation.x, lean, 8, dt);
        body.rotation.y = damp(body.rotation.y, twist, fast, dt);
        root.position.y = st === 'air' ? rootY * 1 : damp(root.position.y, rootY, 14, dt);
        shoulders[1].rotation.x = damp(shoulders[1].rotation.x, rx, fast, dt);
        shoulders[1].rotation.z = damp(shoulders[1].rotation.z, rz, fast, dt);
        shoulders[1].rotation.y = damp(shoulders[1].rotation.y, ry, fast, dt);
        elbows[1].rotation.x = damp(elbows[1].rotation.x, ex, fast, dt);
        shoulders[0].rotation.x = damp(shoulders[0].rotation.x, lx, fast, dt);
        shoulders[0].rotation.z = damp(shoulders[0].rotation.z, lz, 9, dt);
        elbows[0].rotation.x = damp(elbows[0].rotation.x, lex, 9, dt);
        head.rotation.x = damp(head.rotation.x, st === 'stuck' ? 0.3 : 0.05, 6, dt);
        // ember glow: brighter in phase 2, pulsing while stuck (the opening)
        const pulse = st === 'stuck' ? 1 + 0.6 * Math.abs(Math.sin(time * 6)) : 1;
        ember.emissiveColor = G.hex(P ? '#ff7a2a' : '#ffae4a').scale((P ? 2.4 : 2.0) * pulse);
        // the hammer: in the hand, or flying out on its chain
        root.computeWorldMatrix(true);
        hand.computeWorldMatrix(true);
        const hp = hand.getAbsolutePosition();
        const k = R3.tossK(f);
        if (k > 0 && f.htx != null) {
          const tx = G.lerp(hp.x, f.htx, k), tz = G.lerp(hp.z, f.htz, k), ty = G.lerp(hp.y, 1.4, k) + Math.sin(PI * k) * 1.2;
          hammer.position.set(tx, ty + 4.1 * S * 0.85, tz);
          hammer.rotationQuaternion = null; hammer.rotation.set(0.0, f.facing, time * 9);
          // chain links from the hand to the haft
          for (let i = 0; i < CH; i++) {
            const u = (i + 0.5) / CH;
            tmpV.set(G.lerp(hp.x, hammer.position.x, u), G.lerp(hp.y, hammer.position.y, u) - Math.sin(PI * u) * 0.3 * (1 - k), G.lerp(hp.z, hammer.position.z, u));
            BABYLON.Quaternion.RotationYawPitchRollToRef(f.facing + (i % 2) * PI / 2, PI / 2, 0, tmpQ);
            tmpS.set(S, S, S);
            BABYLON.Matrix.ComposeToRef(tmpS, tmpQ, tmpV, tmpM); tmpM.copyToArray(mats, i * 16);
          }
          link.thinInstanceBufferUpdated('matrix'); link.setEnabled(true);
        } else {
          link.setEnabled(false);
          hammer.position.copyFrom(hp);
          // the haft follows the forearm; it hangs down and a little forward from the grip
          const fwd = elbows[1].getWorldMatrix(); fwd.decompose(tmpS, tmpQ, tmpV);
          hammer.rotationQuaternion = tmpQ.clone();
        }
      },
      dispose() { link.dispose(); hammer.dispose(); hand.dispose(); root.dispose(); },
    });
    return api;
  };
})();
