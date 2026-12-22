// 烬灯 ASHLIGHT — particles, floating numbers, telegraphs, slash arcs, shake and hitstop
(function () {
  const G = window.G;
  const V3 = BABYLON.Vector3;
  const F = (G.fx = { trauma: 0, hitstopT: 0, parts: [], nums: [], tele: [], rings: [], arcs: [], bolts: [], quality: 1 });
  const MAXP = 1400;

  F.init = function (scene) {
    F.scene = scene;
    F.parts = []; F.free = [];
    // ---- particle system: one solid-particle mesh of billboard quads, additive ----
    const sps = new BABYLON.SolidParticleSystem('fxsps', scene, { isPickable: false, updatable: true });
    const plane = BABYLON.MeshBuilder.CreatePlane('fxq', { size: 1 }, scene);
    sps.addShape(plane, MAXP);
    plane.dispose();
    const mesh = sps.buildMesh();
    sps.billboard = true; sps.computeParticleRotation = false; sps.computeParticleTexture = false; sps.computeBoundingBox = false;
    mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false;
    const m = new BABYLON.StandardMaterial('fxmat', scene);
    m.disableLighting = true; m.diffuseColor = BABYLON.Color3.White(); m.specularColor = BABYLON.Color3.Black();
    m.emissiveColor = BABYLON.Color3.White();
    m.diffuseTexture = G.radialTexture(scene, 64);
    m.backFaceCulling = false;
    m.alphaMode = BABYLON.Engine.ALPHA_ADD; m.transparencyMode = BABYLON.Material.MATERIAL_ALPHABLEND; m.alpha = 0.999;
    m.disableDepthWrite = true; m.fogEnabled = false;
    mesh.material = m;
    // Keep sparks depth-tested against the characters and architecture.
    mesh.renderingGroupId = 0;
    F.sps = sps; F.spsMesh = mesh;
    for (let i = 0; i < MAXP; i++) {
      F.parts.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s0: 1, s1: 0, r: 1, g: 1, b: 1, drag: 0, grav: 0 });
      sps.particles[i].isVisible = false;
    }
    F.cursor = 0;
    sps.setParticles();

    // ---- telegraph decals ----
    F.ringTex = G.ringTexture(scene, 128);
    F.discTex = G.radialTexture(scene, 64, true);
    F.tele = [];
    for (let i = 0; i < 28; i++) F.tele.push(makeTele(scene, i));
    F.rings = [];
    for (let i = 0; i < 16; i++) {
      const d = BABYLON.MeshBuilder.CreateDisc('ring' + i, { radius: 1, tessellation: 48 }, scene);
      d.rotation.x = Math.PI / 2; d.isPickable = false;
      const rm = new BABYLON.StandardMaterial('ringm' + i, scene);
      rm.metadata = { glow: true }; rm.disableLighting = true; rm.emissiveColor = BABYLON.Color3.White(); rm.diffuseColor = BABYLON.Color3.Black();
      rm.opacityTexture = F.ringTex; F.ringTex.getAlphaFromRGB = true; rm.alphaMode = BABYLON.Engine.ALPHA_ADD; rm.disableDepthWrite = true; rm.backFaceCulling = false;
      rm.fogEnabled = false;
      d.material = rm; d.setEnabled(false);
      F.rings.push({ mesh: d, mat: rm, t: 0, dur: 1, r0: 0, r1: 1, alive: false, y: 0.1 });
    }
    // ---- lightning segments ----
    F.bolts = [];
    const bm = new BABYLON.StandardMaterial('boltm', scene);
    bm.metadata = { glow: true }; bm.disableLighting = true; bm.emissiveColor = new BABYLON.Color3(0.8, 0.9, 1); bm.diffuseColor = BABYLON.Color3.Black(); bm.fogEnabled = false;
    F.boltMat = bm;
    const boltBase = BABYLON.MeshBuilder.CreateBox('boltb', { size: 1 }, scene);
    boltBase.material = bm; boltBase.isPickable = false; G.hideBase(boltBase);
    for (let i = 0; i < 60; i++) {
      const b = boltBase.createInstance('bolt' + i);
      b.isPickable = false; b.setEnabled(false);
      F.bolts.push({ mesh: b, t: 0, alive: false });
    }
    F.boltBase = boltBase;
    // ---- flash light for explosions ----
    F.flash = new BABYLON.PointLight('flash', new V3(0, 3, 0), scene);
    F.flash.intensity = 0; F.flash.range = 14; F.flash.diffuse = new BABYLON.Color3(1, 0.6, 0.3);
    F.flashT = 0;
  };

  function makeTele(scene, i) {
    const outer = BABYLON.MeshBuilder.CreateDisc('tlo' + i, { radius: 1, tessellation: 40 }, scene);
    const inner = BABYLON.MeshBuilder.CreateDisc('tli' + i, { radius: 1, tessellation: 40 }, scene);
    const lineO = BABYLON.MeshBuilder.CreatePlane('tllo' + i, { width: 1, height: 1 }, scene);
    const lineI = BABYLON.MeshBuilder.CreatePlane('tlli' + i, { width: 1, height: 1 }, scene);
    const mo = new BABYLON.StandardMaterial('tlmo' + i, scene), mi = new BABYLON.StandardMaterial('tlmi' + i, scene);
    for (const mm of [mo, mi]) {
      mm.disableLighting = true; mm.diffuseColor = BABYLON.Color3.Black(); mm.backFaceCulling = false; mm.zOffset = -2;
      mm.disableDepthWrite = true; mm.fogEnabled = false;
    }
    mo.opacityTexture = F.ringTex; mo.alpha = 0.9;
    mi.alpha = 0.32;
    outer.material = mo; inner.material = mi; lineO.material = mi; lineI.material = mi;
    const root = new BABYLON.TransformNode('tl' + i, scene);
    for (const m of [outer, inner, lineO, lineI]) { m.parent = root; m.isPickable = false; m.renderingGroupId = 0; }
    const shift = BABYLON.Matrix.Translation(0, 0.5, 0);
    lineO.bakeTransformIntoVertices(shift); lineI.bakeTransformIntoVertices(shift);
    for (const m of [outer, inner, lineO, lineI]) m.rotation.x = Math.PI / 2;
    root.setEnabled(false);
    return { root, outer, inner, lineO, lineI, mo, mi, alive: false, t: 0, dur: 1 };
  }

  // ---- particles API ----
  F.spawn = function (x, y, z, vx, vy, vz, life, s0, s1, col, drag, grav) {
    const p = F.parts[F.cursor];
    F.cursor = (F.cursor + 1) % MAXP;
    p.alive = true; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = p.max = life; p.s0 = s0; p.s1 = s1; p.r = col.r; p.g = col.g; p.b = col.b; p.drag = drag || 0; p.grav = grav || 0;
    return p;
  };
  // burst of sparks: o = {n, speed, up, life, size, grav, drag, spread(0..1 vertical), y}
  F.burst = function (x, y, z, col, o) {
    o = o || {};
    const n = Math.max(1, Math.round((o.n || 12) * F.quality));
    const sp = o.speed || 8, life = o.life || 0.5, size = o.size || 0.35;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = sp * (0.35 + Math.random() * 0.65);
      const up = (o.up != null ? o.up : 0.5) + (Math.random() - 0.5) * (o.spread != null ? o.spread : 0.8);
      const c = o.mix ? G.mixColor(col, o.mix, Math.random()) : col;
      F.spawn(x, y + (Math.random() - 0.5) * 0.3, z, Math.sin(a) * s, up * s, Math.cos(a) * s, life * (0.6 + Math.random() * 0.6),
        size * (0.7 + Math.random() * 0.6), 0, c, o.drag != null ? o.drag : 3, o.grav != null ? o.grav : 10);
    }
  };
  // directional spray (cone around yaw)
  F.spray = function (x, y, z, yaw, cone, col, o) {
    o = o || {};
    const n = Math.max(1, Math.round((o.n || 10) * F.quality));
    for (let i = 0; i < n; i++) {
      const a = yaw + (Math.random() - 0.5) * cone;
      const s = (o.speed || 10) * (0.4 + Math.random() * 0.6);
      F.spawn(x, y, z, Math.sin(a) * s, (Math.random() * 0.6 + 0.1) * s * (o.up || 0.5), Math.cos(a) * s,
        (o.life || 0.4) * (0.6 + Math.random() * 0.6), (o.size || 0.3) * (0.7 + Math.random() * 0.6), 0, col, o.drag || 4, o.grav || 8);
    }
  };
  F.glowPuff = function (x, y, z, col, size, life) { F.spawn(x, y, z, 0, 0.4, 0, life || 0.3, size || 2, (size || 2) * 1.6, col, 0, 0); };

  F.update = function (dt) {
    const sps = F.sps; if (!sps) return;
    const ps = sps.particles;
    let count=0;
    for (let i = 0; i < MAXP; i++) {
      const p = F.parts[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      const q=ps[count++];
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.05 && p.grav > 0) { p.y = 0.05; p.vy *= -0.3; }
      const t = p.life / p.max; // 1 -> 0
      const s = p.s1 + (p.s0 - p.s1) * t;
      q.isVisible = true;
      q.position.set(p.x, p.y, p.z);
      q.scaling.set(s, s, s);
      const f = Math.min(1, t * 1.6);
      q.color.set(p.r * f, p.g * f, p.b * f, 1);
    }
    // Compact into the front of the existing buffer. Retire the previous
    // frame's tail once, then skip all unused quads and idle uploads.
    const previous=F.visibleCount || 0;
    for(let i=count;i<previous;i++) ps[i].isVisible=false;
    if (count || previous) sps.setParticles(0, Math.max(count,previous)-1);
    F.visibleCount=count;
    F.spsMesh.isVisible=count>0;

    // telegraphs
    for (const tl of F.tele) {
      if (!tl.alive) continue;
      tl.t += dt;
      const k = Math.min(1, tl.t / tl.dur);
      if (tl.type === 'circle') tl.inner.scaling.set(tl.r * k, tl.r * k, 1);
      else tl.lineI.scaling.set(tl.w, tl.len * k, 1);
      tl.mo.alpha = 0.6 + 0.4 * Math.sin(tl.t * 20) * (k > 0.7 ? 1 : 0.3);
      if (tl.follow) { const f = tl.follow(); if (f) tl.root.position.set(f.x, 0.04, f.z); }
      if (tl.t >= tl.dur + (tl.linger || 0)) { tl.alive = false; tl.root.setEnabled(false); }
    }
    for (const r of F.rings) {
      if (!r.alive) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { r.alive = false; r.mesh.setEnabled(false); continue; }
      const rad = r.r0 + (r.r1 - r.r0) * G.easeOut(k);
      r.mesh.scaling.set(rad, rad, rad);
      r.mat.alpha = (1 - k) * r.a;
    }
    for (const b of F.bolts) {
      if (!b.alive) continue;
      b.t -= dt;
      if (b.t <= 0) { b.alive = false; b.mesh.setEnabled(false); }
    }
    if (F.flashT > 0) { F.flashT -= dt; F.flash.intensity = Math.max(0, F.flashT / 0.25) * F.flashI; }
    // floating numbers
    updateNums(dt);
  };

  F.telegraph = function (o) {
    const tl = F.tele.find((t) => !t.alive);
    if (!tl) return null;
    tl.alive = true; tl.t = 0; tl.dur = o.time || 1; tl.linger = o.linger || 0; tl.type = o.type || 'circle'; tl.follow = o.follow || null;
    const col = o.color || new BABYLON.Color3(1, 0.25, 0.15);
    tl.mo.emissiveColor = col; tl.mi.emissiveColor = col;
    tl.root.position.set(o.x, 0.04, o.z);
    tl.root.rotation.y = 0;
    tl.root.setEnabled(true);
    const circ = tl.type === 'circle';
    tl.outer.setEnabled(circ); tl.inner.setEnabled(circ); tl.lineO.setEnabled(!circ); tl.lineI.setEnabled(!circ);
    if (circ) {
      tl.r = o.r; tl.outer.scaling.set(o.r, o.r, 1); tl.inner.scaling.set(0.01, 0.01, 1);
    } else {
      tl.w = o.w || 2; tl.len = o.len || 10;
      tl.root.rotation.y = o.angle || 0;
      tl.lineO.scaling.set(tl.w, tl.len, 1); tl.lineI.scaling.set(tl.w, 0.01, 1);
      tl.lineO.position.set(0, 0, 0); tl.lineI.position.set(0, 0.005, 0); // local +y of the plane runs along root +z
    }
    return tl;
  };
  F.ring = function (x, z, r0, r1, dur, col, alpha, y) {
    const r = F.rings.find((q) => !q.alive);
    if (!r) return;
    r.alive = true; r.t = 0; r.dur = dur; r.r0 = r0; r.r1 = r1; r.a = alpha == null ? 1 : alpha;
    r.mat.emissiveColor = col; r.mesh.position.set(x, y == null ? 0.15 : y, z); r.mesh.scaling.set(r0 || 0.01, r0 || 0.01, r0 || 0.01);
    r.mesh.setEnabled(true);
  };
  F.lightning = function (a, b, col) {
    // jagged polyline a->b using a few segments
    const segs = 5, pts = [a];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      pts.push(new V3(G.lerp(a.x, b.x, t) + (Math.random() - 0.5) * 1.2, G.lerp(a.y, b.y, t) + (Math.random() - 0.5) * 0.8, G.lerp(a.z, b.z, t) + (Math.random() - 0.5) * 1.2));
    }
    pts.push(b);
    if (col) F.boltMat.emissiveColor = col;
    for (let i = 0; i < pts.length - 1; i++) {
      const s = F.bolts.find((q) => !q.alive);
      if (!s) return;
      const p0 = pts[i], p1 = pts[i + 1];
      const len = V3.Distance(p0, p1);
      s.alive = true; s.t = 0.14;
      s.mesh.setEnabled(true);
      s.mesh.position.set((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2);
      s.mesh.scaling.set(0.12, 0.12, len);
      s.mesh.lookAt(p1);
    }
  };
  F.flashAt = function (x, z, col, intensity) {
    if (!F.flash) return;
    F.flash.position.set(x, 2.5, z); F.flash.diffuse = col; F.flashI = intensity || 2; F.flashT = 0.25; F.flash.intensity = F.flashI;
  };

  // Keep the strongest impulse of a frame. One swing through a crowd
  // shouldn't turn several taps into a full-screen camera jolt.
  let phase=0, kickX=0, kickZ=0;
  F.shake = function (amt) {
    if (!G.save.settings.shake) return;
    if (amt>F.trauma) phase=0;
    F.trauma=Math.min(1,Math.max(F.trauma,amt));
  };
  F.moveCamera = function (pos,dt,scale) {
    if (!G.save.settings.shake) { F.trauma=0; kickX=kickZ=0; return; }
    if (F.trauma<=0) return;
    const power=F.trauma*F.trauma*scale;
    phase+=dt;
    const pull=Math.sin(phase*43);
    pos.x+=power*(.22*Math.sin(phase*81)-pull*kickX);
    pos.y+=power*(.23*Math.sin(phase*65)+.08*Math.sin(phase*109));
    pos.z+=power*(.18*Math.sin(phase*97)-pull*kickZ);
    F.trauma=Math.max(0,F.trauma-dt*(2.2+F.trauma*2.1));
    if (!F.trauma) kickX=kickZ=0;
  };
  // Spend only the fraction of this frame covered by hitstop. This keeps
  // the impact duration stable on slow frames while inputs keep polling.
  F.combatTime = function (dt) {
    const stopped=Math.min(dt,F.hitstopT);
    F.hitstopT-=stopped;
    return dt-.96*stopped;
  };
  const ember=G.hex('#ffac52'), spark=G.hex('#ffedb9');
  F.impact = function (target,yaw,weight) {
    const heavy=weight>=2;
    F.shake(heavy ? (weight===3 ? .62 : .39) : .22);
    F.hitstop(heavy ? (weight===3 ? .145 : .088) : .056); // about 3 frames on a light hit: enough to feel it land
    if (G.save.settings.shake) {
      kickX=.41*Math.sin(yaw); kickZ=.41*Math.cos(yaw);
    }
    G.polish.kick(heavy?1.8:.7);
    G.input.pad?.rumble(weight);
    if (!heavy) return;
    const r=target.r || .55;
    const x=target.x-Math.sin(yaw)*r, z=target.z-Math.cos(yaw)*r;
    const y=Math.min(1.55,.72+r*.43);
    F.spawn(x,y,z,0,.4,0,.135,1.26,.035,spark,0,0);
    F.spray(x,y,z,yaw+Math.PI,1.9,ember,{n:11,speed:7,life:.32,size:.19,up:.7,grav:12});
    F.spray(x,y,z,yaw,1.25,spark,{n:6,speed:9,life:.23,size:.115,up:.54});
  };
  F.hitstop = function (t) { F.hitstopT = Math.max(F.hitstopT, t); };
  // a short red/blue split at the screen edges when Bubu is hurt (post pipeline only; follows the shake setting)
  F.ab = 0;
  F.aberrate = function (a) { if (G.save.settings.shake) F.ab = Math.min(1, Math.max(F.ab, a)); };
  F.updateAberration = function (realDt) {
    const pp = G.renderer && G.renderer.pipeline;
    if (F.ab > 0) F.ab = Math.max(0, F.ab - realDt * 3.2);
    if (pp && pp.chromaticAberration) { const v = F.ab * F.ab * 70; if (Math.abs(pp.chromaticAberration.aberrationAmount - v) > 0.05 || (v === 0 && pp.chromaticAberration.aberrationAmount)) pp.chromaticAberration.aberrationAmount = v; }
  };

  // ---- DOM floating numbers & enemy bars ----
  F.layer = null;
  F.initDom = function (layer) {
    F.layer = layer; F.nums = [];
    for (let i = 0; i < 70; i++) {
      const d = document.createElement('div');
      d.className = 'dmg'; d.style.display = 'none';
      layer.appendChild(d);
      F.nums.push({ el: d, alive: false, x: 0, y: 0, z: 0, vy: 0, t: 0, max: 1 });
    }
  };
  F.number = function (x, y, z, text, cls) {
    if (!F.layer) return;
    if (!G.save.settings.numbers && cls !== 'heal' && cls !== 'info') return;
    let n = F.nums.find((q) => !q.alive);
    if (!n) n = F.nums[0];
    n.alive = true; n.x = x + (Math.random() - 0.5) * 0.6; n.y = y; n.z = z + (Math.random() - 0.5) * 0.6;
    n.vy = 2.6; n.t = 0; n.max = cls === 'info' ? 1.4 : 0.8;
    n.el.textContent = text; n.el.className = 'dmg ' + (cls || '');
    n.el.style.display = 'block';
  };
  const tmp = new V3();
  F.toScreen = function (x, y, z, out) {
    const sc = F.scene, cam = sc.activeCamera;
    if (!cam) return false;
    const cv = sc.getEngine().getRenderingCanvas();
    const w = (cv && cv.clientWidth) || 800, h = (cv && cv.clientHeight) || 600;
    tmp.set(x, y, z);
    const p = V3.Project(tmp, BABYLON.Matrix.IdentityReadOnly, sc.getTransformMatrix(), cam.viewport.toGlobal(w, h));
    out.x = p.x; out.y = p.y; out.z = p.z;
    return p.z > 0 && p.z < 1;
  };
  const sp = { x: 0, y: 0, z: 0 };
  function updateNums(dt) {
    for (const n of F.nums) {
      if (!n.alive) continue;
      n.t += dt; n.y += n.vy * dt; n.vy -= 3 * dt;
      if (n.t >= n.max) { n.alive = false; n.el.style.display = 'none'; continue; }
      if (F.toScreen(n.x, n.y, n.z, sp)) {
        const k = n.t / n.max;
        n.el.style.transform = 'translate(' + (sp.x | 0) + 'px,' + (sp.y | 0) + 'px) translate(-50%,-50%) scale(' + (k < 0.12 ? 0.6 + k * 4 : 1.08 - k * 0.3) + ')';
        n.el.style.opacity = String(k > 0.6 ? (1 - k) / 0.4 : 1);
      }
    }
  }

  F.clear = function () {
    for (const p of F.parts) p.alive = false;
    for (const t of F.tele) { t.alive = false; t.root.setEnabled(false); }
    for (const r of F.rings) { r.alive = false; r.mesh.setEnabled(false); }
    for (const b of F.bolts) { b.alive = false; b.mesh.setEnabled(false); }
    for (const n of F.nums) { n.alive = false; n.el.style.display = 'none'; }
    F.trauma = 0; F.hitstopT = 0; F.ab = 0; phase = kickX = kickZ = 0;
  };
})();
