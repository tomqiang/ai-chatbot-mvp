// 烬灯 ASHLIGHT — the Lantern Bearer: model, movement, attacks, dash, nova, flasks, stats
(function () {
  const G = window.G;
  const V3 = BABYLON.Vector3;
  const P = (G.player = { alive: false });

  // ---------------- model ----------------
  P.buildModel = function (scene, weaponId) {
    if (P.root) P.disposeModel();
    const W = G.WEAPONS[weaponId || 'blade'];
    const root = new BABYLON.TransformNode('player', scene);
    const body = new BABYLON.TransformNode('pbody', scene); body.parent = root;
    // 布布: cinnamon plush with a broad lower face and small rounded ears.
    const WR = (G.save.meta && G.save.meta.wardrobe) || { hat: 'none', scarf: 'none' };
    const fur = G.hex('#d4a084');
    const furEm = fur.scale(0.84);
    const furMat = G.stdMat(scene, 'p_fur', { diffuse: fur.scale(0.2), emissive: furEm.clone(), specular: new BABYLON.Color3(0, 0, 0) });
    const cloakMat = furMat;
    const earMat = G.stdMat(scene, 'p_ear', { diffuse: G.hex('#4a2a20').scale(0.2), emissive: G.hex('#4a2a20').scale(0.85), specular: new BABYLON.Color3(0, 0, 0) });
    const eyeMat = G.stdMat(scene, 'p_eye', { diffuse: G.hex('#3a2019').scale(0.15), emissive: G.hex('#3a2019').scale(0.9), specular: new BABYLON.Color3(0, 0, 0) });
    const mouthMat = G.stdMat(scene, 'p_mouth', { diffuse: G.hex('#4a2a22').scale(0.2), emissive: G.hex('#4a2a22').scale(0.85), specular: new BABYLON.Color3(0, 0, 0) });
    const tongueMat = G.stdMat(scene, 'p_tongue', { diffuse: G.hex('#ee7b7e').scale(0.2), emissive: G.hex('#ee7b7e').scale(0.85), specular: new BABYLON.Color3(0, 0, 0) });
    const scol = /^#[0-9a-f]{6}$/i.test(WR.scarf || '') ? WR.scarf : null;
    const scarfMat = G.stdMat(scene, 'p_scarf_' + (scol || 'none'), { diffuse: G.hex(scol || '#ff6f7d'), emissive: G.hex(scol || '#ff6f7d').scale(0.15) });
    const metalMat = G.stdMat(scene, 'p_metal', { diffuse: G.hex('#c9a46a'), specular: new BABYLON.Color3(0.8, 0.7, 0.5), specPower: 64 });
    const lampMat = G.glowMat(scene, 'p_lamp', G.hex('#ffb040'), 1.8);
    const bladeMat = G.glowMat(scene, 'p_blade_' + W.id, G.hex(W.color), 1.1);
    const parts = [];
    const inked = [];
    const add = (m, mat, ol) => {
      m.material = mat; m.parent = body; m.isPickable = false; parts.push(m);
      if (ol !== false && !G.TEST) inked.push([m, ol || 0.035]);
      return m;
    };
    const S = (name, d, seg) => BABYLON.MeshBuilder.CreateSphere(name, { diameter: d, segments: seg || 14 }, scene);
    const cloth = (k, c) => G.stdMat(scene, 'p_cloth_' + k, { diffuse: G.hex(c).scale(0.35), emissive: G.hex(c).scale(0.68), specular: new BABYLON.Color3(0, 0, 0) });
    // head, measured off the drawing: an elliptical dome on top, nearly square underneath, about 0.8 as tall as wide
    const head = add(G.bun(scene, 'phead', { w: 1.436, h: 1.155, d: 1.072, eb: 3.91, et: 2.04, q: 2.36, taper: 0.048, t0: 0.52, tw: 0.52, nu: 68, nv: 52 }), furMat, 0.02);
    head.position.set(0, 1.316, 0.02);
    // small bean body + feet
    const torso = add(G.blob(scene, 'ptorso', 0.938, 0.766, 0.716, 2.1, 2.64, 30), furMat, 0.016);
    torso.position.set(0, 0.478, 0);
    G.plush.shade(torso);
    for (const s of [-1, 1]) {
      const foot = add(G.blob(scene, 'pfoot', 0.318, 0.264, 0.4, 2.18, 2.45, 20), furMat, 0.014);
      foot.position.set(0.219 * s, 0.11, 0.079); foot.rotation.y=s*.12;
      // ears: small half-circles on the dome's shoulders, dark inside
      const ear = add(G.blob(scene, 'pear', 0.357, 0.363, 0.235, 2.12, 2.1, 26), furMat, 0.017);
      ear.position.set(0.5 * s, 1.743, 0.017); ear.rotation.y=.24*s; ear.rotation.z = -0.62 * s;
      const inner = add(G.blob(scene, 'pearIn', 0.233, 0.239, 0.097, 2.1, 2.1, 22), earMat, false);
      inner.parent = ear; inner.position.set(0, -0.005, 0.083);
      const eye = add(S('peye', 0.131, 24), eyeMat, false);
      G.stick(eye,head,.264*s,-.139,.005);
      eye.scaling.z=.44;
      G.plush.face(head,parts,eye,s,false);
    }
    // A small double curve at rest. Open the mouth during a dash.
    const lipPath = (cx) => { const pts = []; for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12; pts.push(new BABYLON.Vector3(cx - 0.039 * Math.cos(a), -0.028 * Math.sin(a), 0)); } return pts; };
    const lipY = -0.144;
    for (const s of [-1, 1]) {
      const lip = add(BABYLON.MeshBuilder.CreateTube('plip', { path: lipPath(0.039 * s), radius: 0.012, tessellation: 10, cap: BABYLON.Mesh.CAP_ALL }, scene), mouthMat, false);
      G.stick(lip, head, 0, lipY, 0.006);
    }
    const mouth = add(G.blob(scene, 'pmouth', 0.15, 0.17, 0.05, 2.2, 2.2, 14), mouthMat, false);
    G.stick(mouth, head, 0, -0.26, 0.0);
    const tongue = add(G.blob(scene, 'ptongue', 0.115, 0.11, 0.04, 2.2, 2.2, 12), tongueMat, false);
    G.stick(tongue, head, 0, -0.28, 0.012);
    P.mouthParts = [mouth, tongue];
    mouth.isVisible = tongue.isVisible = false;
    // ---- outfit (一二's wardrobe) ----
    const outfit = WR.outfit || (G.ui && G.ui.DEFAULT_OUTFIT) || 'none';
    P.satchel=outfit==='none' ? G.plush.satchel(body,torso,parts) : null;
    if (outfit === 'tee') {
      const shirt = add(G.blob(scene, 'pshirt', 0.9, 0.36, 0.72, 2.6, 6, 16), cloth('tee', '#fbf6ee'), 0.035);
      shirt.position.set(0, 0.62, 0);
      const pants = add(G.blob(scene, 'ppants', 0.88, 0.32, 0.7, 6, 3.2, 16), cloth('pants', '#6b6a72'), 0.035);
      pants.position.set(0, 0.3, 0);
    } else if (outfit === 'overalls') {
      const pants = add(G.blob(scene, 'ppants', 0.9, 0.44, 0.72, 6, 3.2, 16), cloth('denim', '#5c8fd6'), 0.035);
      pants.position.set(0, 0.33, 0);
      const bib = add(BABYLON.MeshBuilder.CreateBox('pbib', { width: 0.36, height: 0.24, depth: 0.06 }, scene), cloth('denim', '#5c8fd6'), 0.025);
      G.stick(bib, torso, 0, 0.12, 0.0);
      for (const s of [-1, 1]) {
        const strap = add(BABYLON.MeshBuilder.CreateBox('pstrap', { width: 0.08, height: 0.36, depth: 0.05 }, scene), cloth('denim', '#5c8fd6'), false);
        G.stick(strap, torso, 0.17 * s, 0.2, 0.0); strap.rotation.z = -0.25 * s;
        const btn = add(S('pbtn', 0.07, 6), cloth('btn', '#ffd36b'), false);
        G.stick(btn, torso, 0.13 * s, 0.17, 0.035);
      }
      const pocket = add(BABYLON.MeshBuilder.CreateBox('ppocket', { width: 0.16, height: 0.1, depth: 0.03 }, scene), cloth('pocket', '#4a7cc2'), false);
      G.stick(pocket, torso, 0, 0.1, 0.035);
    } else if (outfit === 'cape') {
      const cape = add(G.blob(scene, 'pcape', 0.96, 0.66, 0.14, 2.2, 3, 16), cloth('cape', '#e8584e'), 0.03);
      cape.position.set(0, 0.46, -0.3); cape.rotation.x = 0.16;
      const clasp = add(S('pclasp', 0.1, 8), G.glowMat(scene, 'p_clasp', G.hex('#ffc94a'), 0.6), false);
      G.stick(clasp, torso, 0, 0.26, 0.02);
      const belt = add(G.blob(scene, 'pbelt', 0.86, 0.09, 0.68, 6, 6, 14), cloth('belt', '#7a4a30'), 0.02);
      belt.position.set(0, 0.36, 0);
    }
    // optional scarf (mostly tucked under the big head; the tail flaps behind)
    let tail;
    if (scol) {
      const scarf = add(BABYLON.MeshBuilder.CreateTorus('pscarf', { diameter: 0.78, thickness: 0.15, tessellation: 20 }, scene), scarfMat, 0.025);
      scarf.position.set(0, 0.76, 0.02); scarf.scaling.set(1.05, 0.8, 0.95);
      tail = add(BABYLON.MeshBuilder.CreateBox('ptail', { width: 0.16, height: 0.05, depth: 0.42 }, scene), scarfMat, 0.015);
      tail.setPivotPoint(new V3(0, 0, 0.21));
      tail.position.set(0.2, 0.76, -0.46);
    } else {
      tail = new BABYLON.TransformNode('ptail', scene); tail.parent = body;
    }
    const bun = add(S('pbun', 0.18, 8), furMat, 0.025);
    bun.position.set(0, 0.307, -0.358);
    // hats from 一二's wardrobe (head top is at ~1.76, head is 1.5 wide)
    const hatMat = (k, c, e) => G.stdMat(scene, 'p_hat_' + k + c, { diffuse: G.hex(c), emissive: e ? G.hex(e) : undefined });
    const hat = WR.hat || 'none';
    const hatFrom = parts.length;
    const hcol = scol || '#ff6f7d';
    if (hat === 'beanie') {
      const cap = add(G.blob(scene, 'phat', 1.46, 0.6, 1.06, 2.6, 8, 20), hatMat('beanie', hcol), 0.035);
      cap.position.set(0, 1.62, 0.0);
      const rim = add(G.blob(scene, 'phatrim', 1.56, 0.16, 1.12, 4, 4, 18), hatMat('beanie_rim', '#fffaf0'), 0.025);
      rim.position.set(0, 1.5, 0.02);
      const pom = add(S('phatpom', 0.26, 10), hatMat('beanie_rim', '#fffaf0'));
      pom.position.set(0, 1.98, -0.02);
    } else if (hat === 'flower') {
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * Math.PI * 2;
        const pt = add(S('ppetal', 0.16, 6), hatMat('petal', '#ff9fc0'), 0.015);
        pt.position.set(0.36 + Math.cos(a) * 0.1, 1.74 + Math.sin(a) * 0.1, 0.3); pt.scaling.z = 0.5;
      }
      const ctr = add(S('pfcenter', 0.11, 6), hatMat('fcenter', '#ffd36b'), false); ctr.position.set(0.36, 1.74, 0.34);
    } else if (hat === 'leaf') {
      const stem = add(BABYLON.MeshBuilder.CreateCylinder('pstem', { diameter: 0.04, height: 0.22, tessellation: 5 }, scene), hatMat('stem', '#5a8a3a'), false);
      stem.position.set(0, 1.84, 0.02);
      const leaf = add(S('pleaf', 0.3, 8), hatMat('leaf', '#7fcf6a'), 0.02);
      leaf.position.set(0.1, 1.97, 0.02); leaf.scaling.set(1, 0.4, 0.55); leaf.rotation.z = -0.5;
    } else if (hat === 'chef') {
      const band = add(BABYLON.MeshBuilder.CreateCylinder('pchefb', { diameter: 0.7, height: 0.2, tessellation: 18 }, scene), hatMat('chef', '#ffffff'), 0.025);
      band.position.set(0, 1.84, 0);
      for (let k = 0; k < 3; k++) { const puff = add(S('pchefp', 0.44, 10), hatMat('chef', '#ffffff'), 0.025); puff.position.set((k - 1) * 0.18, 2.06, 0); }
    } else if (hat === 'crown') {
      const ring = add(BABYLON.MeshBuilder.CreateCylinder('pcrown', { diameter: 0.5, height: 0.2, tessellation: 5 }, scene), G.glowMat(scene, 'p_crown', G.hex('#ffc94a'), 0.45), 0.02);
      ring.position.set(0, 1.84, 0);
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; const sp = add(BABYLON.MeshBuilder.CreateCylinder('pcrownp', { diameterTop: 0, diameterBottom: 0.12, height: 0.18, tessellation: 4 }, scene), G.glowMat(scene, 'p_crown', G.hex('#ffc94a'), 0.45), false); sp.position.set(Math.sin(a) * 0.2, 2.01, Math.cos(a) * 0.2); }
      const gem = add(S('pgem', 0.09, 6), G.glowMat(scene, 'p_gem', G.hex('#ff6f91'), 1.4), false); gem.position.set(0, 1.86, 0.25);
    }
    for (let k = hatFrom; k < parts.length; k++) parts[k].position.y += 0.1; // head top sits a little above the old one
    // Keep all facial features and any equipped hat on the same pivot.
    P.neck = new BABYLON.TransformNode('neck', scene);
    P.neck.parent = body; P.neck.position.y = 0.84;
    parts.forEach((part,k) => {
      if (part.parent === body && (k >= hatFrom || /^p(head|ear|eye|cheek|lip|mouth|tongue)$/.test(part.name))) {
        part.parent = P.neck; part.position.y -= P.neck.position.y;
      }
    });
    P.eyes = parts.filter(m => m.name === 'peye');
    P.feet = parts.filter(m => m.name === 'pfoot');
    // lantern on the left
    const lampArm = new BABYLON.TransformNode('plamparm', scene); lampArm.parent = body; lampArm.position.set(-0.455, 0.55, 0.14);
    const lpaw = add(G.blob(scene,'plpaw',.258,.354,.285,2.04,2.36,22), furMat, 0.014); lpaw.parent = lampArm; lpaw.position.set(0,.008,0); lpaw.rotation.z=-.31;
    const stick = BABYLON.MeshBuilder.CreateCylinder('pstick', { diameter: 0.045, height: 0.3, tessellation: 5 }, scene);
    stick.material = metalMat; stick.parent = lampArm; stick.position.y = -0.1; stick.isPickable = false; parts.push(stick);
    // Brass rails around a honey-glass core. The whole frame moves to the belt in the graveyard.
    const cage = BABYLON.MeshBuilder.CreateCylinder('pcage', { diameter: 0.205, height: 0.225, tessellation: 10 }, scene);
    cage.material = lampMat; cage.parent = lampArm; cage.position.y = -0.3; cage.isPickable = false; parts.push(cage);
    const brass = cloth('lanternBrass', '#9c572c');
    for (const s of [-1, 1]) {
      const rim = BABYLON.MeshBuilder.CreateCylinder('lampRim', { diameterTop: s > 0 ? 0.12 : 0.29, diameterBottom: s > 0 ? 0.29 : 0.21, height: 0.064, tessellation: 10 }, scene);
      rim.parent = cage; rim.position.y = s * 0.125; rim.material = brass; rim.isPickable = false; parts.push(rim);
    }
    for (let k = 0; k < 5; k++) {
      const bar = BABYLON.MeshBuilder.CreateCylinder('lampRail', { diameter: 0.021, height: 0.22, tessellation: 5 }, scene);
      bar.parent = cage; bar.position.set(Math.cos(k * 1.257) * 0.109, 0, Math.sin(k * 1.257) * 0.109);
      bar.material = brass; bar.isPickable = false; parts.push(bar);
    }
    const loop = BABYLON.MeshBuilder.CreateTorus('lampLoop',{ diameter:0.127, thickness:0.02, tessellation:18 },scene);
    loop.material = brass; loop.parent = cage; loop.rotation.x = Math.PI/2; loop.position.y = 0.2; loop.isPickable = false; parts.push(loop);
    const flame = BABYLON.MeshBuilder.CreateSphere('pflame', { diameter: 0.18, segments: 6 }, scene);
    flame.material = lampMat; flame.parent = lampArm; flame.position.y = -0.3; flame.isPickable = false; parts.push(flame);
    // weapon on a pivot at the right shoulder
    const pivot = new BABYLON.TransformNode('pwpivot', scene); pivot.parent = body; pivot.position.set(0.455, 0.528, 0.1);
    const rpaw = add(G.blob(scene,'prpaw',.258,.354,.285,2.04,2.36,22), furMat, 0.014); rpaw.parent = pivot; rpaw.position.set(0,.03,.074); rpaw.rotation.z=.35;
    const wpn = new BABYLON.TransformNode('pwpn', scene); wpn.parent = pivot;
    const mkBlade = (ox) => {
      const hilt = BABYLON.MeshBuilder.CreateBox('philt', { width: 0.1, height: 0.1, depth: 0.35 }, scene);
      hilt.material = metalMat; hilt.parent = wpn; hilt.position.set(ox, 0, 0.25); hilt.isPickable = false; parts.push(hilt);
      if (W.id === 'maul') {
        const shaft = BABYLON.MeshBuilder.CreateCylinder('pshaft', { diameter: 0.09, height: W.len, tessellation: 6 }, scene);
        shaft.rotation.x = Math.PI / 2; shaft.material = metalMat; shaft.parent = wpn; shaft.position.set(ox, 0, 0.3 + W.len / 2); shaft.isPickable = false; parts.push(shaft);
        const head2 = BABYLON.MeshBuilder.CreateBox('pmaulhead', { width: 0.55, height: 0.42, depth: 0.42 }, scene);
        head2.material = bladeMat; head2.parent = wpn; head2.position.set(ox, 0, 0.35 + W.len); head2.isPickable = false; parts.push(head2);
      } else {
        const blade = BABYLON.MeshBuilder.CreateBox('pblade', { width: 0.07, height: W.id === 'hooks' ? 0.1 : 0.16, depth: W.len }, scene);
        blade.material = bladeMat; blade.parent = wpn; blade.position.set(ox, 0, 0.42 + W.len / 2); blade.isPickable = false; parts.push(blade);
        if (W.id === 'blade') {
          // Taper the last span of the sword with a four-sided steel point.
          const tip = BABYLON.MeshBuilder.CreateCylinder('pbladeTip',{diameterTop:0,diameterBottom:0.225,height:0.26,tessellation:4},scene);
          tip.parent = blade; tip.position.z = W.len/2+0.12; tip.rotation.set(Math.PI/2,0,Math.PI/4);
          tip.scaling.x = 0.44; tip.material = bladeMat; tip.isPickable = false; parts.push(tip);
        }
        if (W.id === 'hooks') {
          const hook = BABYLON.MeshBuilder.CreateBox('phook', { width: 0.07, height: 0.1, depth: 0.4 }, scene);
          hook.material = bladeMat; hook.parent = wpn; hook.position.set(ox + 0.12, 0, 0.42 + W.len); hook.rotation.y = 0.9; hook.isPickable = false; parts.push(hook);
        }
      }
    };
    mkBlade(0);
    let offhand = null;
    if (W.id === 'hooks') {
      offhand = new BABYLON.TransformNode('poff', scene); offhand.parent = body; offhand.position.set(-0.42, 0.56, 0.1);
      const b2 = BABYLON.MeshBuilder.CreateBox('pblade2', { width: 0.07, height: 0.1, depth: W.len }, scene);
      b2.material = bladeMat; b2.parent = offhand; b2.position.set(0, 0, 0.3 + W.len / 2); b2.isPickable = false; parts.push(b2);
    }
    // ink outlines last, so they see each part's final scaling
    for (const [m, w] of inked) { const h = G.inkHull(m, '#3e2418', w); if (h) parts.push(h); }
    for (const m of parts) m.receiveShadows = false;
    // slash arc (crescent) shown during swings
    const arcMesh = makeArc(scene, W);
    // lantern light
    const light = new BABYLON.PointLight('plight', new V3(0, 2, 0), scene);
    light.diffuse = G.hex('#ffb060'); light.specular = G.hex('#ffb060').scale(0.3); light.intensity = 1.25; light.range = 16;
    Object.assign(P, { root, body, parts, pivot, wpn, offhand, lampArm, flame, tail, light, arcMesh, cloakMat, scarfMat, furEm, model: true });
  };
  function makeArc(scene, W) {
    const seg = 22, r1 = W.range + 0.3, r0 = W.range * 0.35;
    const pos = [], ind = [], col = [];
    const arc = (W.arc3 * Math.PI) / 180;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, a = -arc / 2 + arc * t;
      const w = Math.sin(t * Math.PI); // taper at both ends
      const ri = r1 - (r1 - r0) * w;
      pos.push(Math.sin(a) * ri, 0, Math.cos(a) * ri, Math.sin(a) * r1, 0, Math.cos(a) * r1);
      const k = 0.3 + 0.7 * t;
      col.push(k * 0.4, k * 0.4, k * 0.4, 1, k, k, k, 1);
      if (i < seg) { const b = i * 2; ind.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const m = new BABYLON.Mesh('parc', scene);
    const vd = new BABYLON.VertexData(); vd.positions = pos; vd.indices = ind; vd.colors = col;
    vd.normals = []; BABYLON.VertexData.ComputeNormals(pos, ind, vd.normals);
    vd.applyToMesh(m);
    const mat = new BABYLON.StandardMaterial('parcm', scene);
    mat.disableLighting = true; mat.emissiveColor = BABYLON.Color3.Black(); mat.diffuseColor = G.hex(W.color);
    mat.alphaMode = BABYLON.Engine.ALPHA_ADD; mat.alpha = 0.9; mat.backFaceCulling = false; mat.disableDepthWrite = true;
    m.material = mat; m.isPickable = false; m.setEnabled(false); m.renderingGroupId = 1;
    m.arcMat = mat;
    return m;
  }
  P.disposeModel = function () {
    if (!P.root) return;
    for (const m of P.parts) m.dispose();
    P.arcMesh.dispose(); P.light.dispose();
    P.pivot.dispose(); P.lampArm.dispose(); if (P.offhand) P.offhand.dispose();
    P.body.dispose(); P.root.dispose();
    P.root = null; P.model = false;
  };

  // ---------------- run state ----------------
  P.newRun = function (weaponId) {
    const meta = G.save;
    P.weapon = G.WEAPONS[weaponId] || G.WEAPONS.blade;
    P.relics = [];
    P.baseMaxHp = 100 + meta.upg('vigor') * 10;
    P.flasksMax = 2 + meta.upg('flask');
    P.flasks = P.flasksMax;
    P.revives = meta.upg('phoenix');
    P.embers = 0;
    P.recompute();
    P.hp = P.stats.maxHp;
    P.energy = P.stats.maxEnergy;
  };
  P.has = (id) => P.relics.some((r) => r === id);
  P.count = (id) => P.relics.filter((r) => r === id).length;
  P.recompute = function () {
    const meta = G.save, W = P.weapon;
    const s = {
      maxHp: P.baseMaxHp, dmgMul: 1 + meta.upg('edge') * 0.06, atkSpeed: 1, moveSpeed: 1, maxEnergy: 100, energyRegen: 1,
      pickup: 1, emberMul: 1 + meta.upg('greed') * 0.12, thorns: 0, killHeal: 0, dashCd: 1 - meta.upg('swift') * 0.08,
      dmgTaken: 1, burn: 0, crit: W.crit, critDmg: 1.75, boltDmg: 1, boltSpeed: 1, chain: 0, orbitals: 0, boltExtra: 0,
      boltPierce: 0, dashFire: 0, lifesteal: 0, dashCharges: 1, deathBlast: 0, novaCd: 1, novaRadius: 1, shield: 0,
      execute: 0, revive: 0, comboNova: 0, emberStorm: 0, judgement: 0, magma: 0, rage: 0,
    };
    for (const id of P.relics) {
      const r = G.RELIC_BY_ID[id]; if (!r) continue;
      for (const k in r.stats) {
        const v = r.stats[k];
        if (k === 'dashCd' || k === 'novaCd') s[k] *= 1 - v;
        else if (k === 'dmgTaken') s[k] *= 1 - v;
        else if (k === 'pickup') s[k] += v;
        else s[k] = (s[k] || 0) + v;
      }
    }
    s.dashCd = Math.max(0.25, s.dashCd);
    const oldMax = P.stats ? P.stats.maxHp : s.maxHp;
    P.stats = s;
    if (P.hp != null && s.maxHp > oldMax) P.hp = Math.min(s.maxHp, P.hp);
    P.hp = Math.min(P.hp == null ? s.maxHp : P.hp, s.maxHp);
    if (P.energy != null) P.energy = Math.min(P.energy, s.maxEnergy);
    P.dashMax = s.dashCharges;
    if (P.dashCharges == null || P.dashCharges > P.dashMax) P.dashCharges = P.dashMax;
    P.shieldMax = s.shield;
    if (P.shieldHp == null) P.shieldHp = s.shield;
    G.combat && G.combat.syncOrbitals && G.combat.syncOrbitals();
  };
  P.addRelic = function (id) {
    const r = G.RELIC_BY_ID[id]; if (!r) return;
    P.relics.push(id);
    P.recompute();
    if (r.heal) P.heal(r.heal, true);
    if (r.stats.shield) P.shieldHp = P.stats.shield;
    if (r.stats.revive) P.revives += 1;
  };

  // ---------------- spawn / per-floor reset ----------------
  P.spawn = function (x, z) {
    P.padAim = null;
    P.alive = true;
    P.x = x; P.z = z; P.r = 0.55; P.vx = 0; P.vz = 0; P.kx = 0; P.kz = 0;
    P.facing = 0; P.aimX = x; P.aimZ = z + 5;
    P.dashBuffer=0; P.attackBuffer=0;
    P.dashT = 0; P.dashCdT = 0; P.iframes = 1.0; P.dashDirX = 0; P.dashDirZ = 1;
    P.swingT = -1; P.comboIdx = 0; P.comboWindow = 0; P.queued = false; P.hitDone = false; P.swingDur = 0.3; P.swingDir = 1;
    P.boltCd = 0; P.novaCdT = 0; P.flaskT = 0; P.hurtFlash = 0; P.stepT = 0; P.lastSafe = { x, z };
    P.shieldT = 0; P.dashTrailT = 0; P.walkPhase = 0; P.dashCharges = P.dashMax; P.dashRecharge = 0;
    if (P.root) { P.root.position.set(x, 0, z); P.root.setEnabled(true); }
  };

  // ---------------- update ----------------
  // Both runners use the same world units per second, including relics.
  P.runSpeed = () => 7.6 * (P.stats?.moveSpeed ?? 1);
  P.update = function (dt, L, I, cam) {
    if (!P.alive) return;
    const S = P.stats;
    // aim on the ground plane
    const pad = I.pad;
    if (pad?.active) {
      const aim = Math.hypot(pad.rx, pad.ry) > 0.01;
      const yaw = aim ? Math.atan2(pad.rx, -pad.ry)
        : pad.x || pad.z ? Math.atan2(pad.x, pad.z) : P.padAim ?? P.facing;
      P.padAim = yaw;
      P.aimX = P.x + Math.sin(yaw) * 7; P.aimZ = P.z + Math.cos(yaw) * 7;
    } else if (cam && I.mouse.inside) {
      const sc = G.scene;
      const ray = sc.createPickingRay(I.mouse.x * (sc.getEngine().getHardwareScalingLevel() ? 1 : 1), I.mouse.y, BABYLON.Matrix.Identity(), cam, false);
      if (Math.abs(ray.direction.y) > 1e-4) {
        const t = (1.0 - ray.origin.y) / ray.direction.y;
        if (t > 0) { P.aimX = ray.origin.x + ray.direction.x * t; P.aimZ = ray.origin.z + ray.direction.z * t; }
      }
    }
    const aimYaw = G.angTo(P.x, P.z, P.aimX, P.aimZ);
    // movement input (camera looks along +z)
    let mx = (pad?.x || 0) + (I.down('right') ? 1 : 0) - (I.down('left') ? 1 : 0);
    let mz = (pad?.z || 0) + (I.down('up') ? 1 : 0) - (I.down('down') ? 1 : 0);
    const ml = Math.hypot(mx, mz); if (ml > 0) { mx /= ml; mz /= ml; }

    // timers
    P.iframes = Math.max(0, P.iframes - dt);
    P.boltCd = Math.max(0, P.boltCd - dt);
    P.novaCdT = Math.max(0, P.novaCdT - dt);
    P.hurtFlash = Math.max(0, P.hurtFlash - dt);
    P.comboWindow = Math.max(0, P.comboWindow - dt);
    if (P.dashCharges < P.dashMax) {
      P.dashRecharge += dt;
      if (P.dashRecharge >= 0.9 * S.dashCd) { P.dashRecharge = 0; P.dashCharges++; }
    }
    P.energy = Math.min(S.maxEnergy, P.energy + 10 * S.energyRegen * dt);
    if (S.shield > 0 && P.shieldHp < S.shield) {
      P.shieldT += dt;
      if (P.shieldT >= 8) { P.shieldT = 0; P.shieldHp = S.shield; G.fx.ring(P.x, P.z, 0.5, 1.6, 0.4, G.hex('#7fdcff'), 0.8, 1); }
    }

    // Save only an actual tap near the end of a dash or recovery.
    P.dashBuffer=I.hit('dash') ? .115 : Math.max(0,P.dashBuffer-dt);
    P.attackBuffer=I.mouse.leftPressed || I.hit('attack') ? .135 : Math.max(0,P.attackBuffer-dt);
    if (P.dashBuffer > 0 && P.dashT <= 0 && P.dashCharges > 0) {
      P.dashBuffer=0; P.queued=false; P.attackBuffer=0;
      let dx = mx, dz = mz;
      if (!dx && !dz) { dx = Math.sin(aimYaw); dz = Math.cos(aimYaw); }
      P.dashDirX = dx; P.dashDirZ = dz;
      P.dashT = 0.17; P.iframes = Math.max(P.iframes, 0.26);
      P.dashCharges--; P.dashRecharge = 0;
      P.swingT = -1; P.arcMesh.setEnabled(false);
      G.audio.play('dash');
      G.fx.burst(P.x, 0.4, P.z, G.hex('#ffcf8a'), { n: 10, speed: 5, up: 0.2, life: 0.35, size: 0.35, grav: 0 });
      G.emit('dash');
    }
    let speed = P.runSpeed() * Math.min(1, ml);
    let vx = 0, vz = 0;
    if (P.dashT > 0) {
      P.dashT -= dt;
      if (P.dashT<=0) G.polish.land(P.x,P.z,.78);
      vx = P.dashDirX * 34; vz = P.dashDirZ * 34;
      P.dashTrailT -= dt;
      if (P.dashTrailT <= 0) {
        P.dashTrailT = 0.025;
        G.fx.spawn(P.x, 1, P.z, 0, 0.5, 0, 0.3, 1.2, 0.2, G.hex('#ff9a4a'), 0, 0);
        if (S.dashFire) G.combat.addHazard(P.x, P.z, 1.3, 2.2, 'fire', 8 + 4 * S.dashFire, 'player');
      }
      P.facing = Math.atan2(P.dashDirX, P.dashDirZ);
    } else {
      const attacking = P.swingT >= 0;
      if (attacking) speed *= 0.42;
      vx = mx * speed; vz = mz * speed;
      // smooth acceleration
      const acc=G.polish.response(P,vx,vz);
      P.vx = G.damp(P.vx, vx, acc, dt); P.vz = G.damp(P.vz, vz, acc, dt);
      vx = P.vx; vz = P.vz;
      const wantFace = attacking || I.mouse.left || I.mouse.right || I.down('bolt') || pad?.rx || pad?.ry ? aimYaw : ml > 0 ? Math.atan2(mx, mz) : aimYaw;
      P.facing += G.angDiff(P.facing, wantFace) * Math.min(1, dt * (attacking ? 30 : 16));
    }
    // knockback velocity
    vx += P.kx; vz += P.kz;
    P.kx = G.damp(P.kx, 0, 10, dt); P.kz = G.damp(P.kz, 0, 10, dt);
    G.world.move(L, P, vx * dt, vz * dt);

    // remember last safe spot
    if (!G.world.blockedAt(L, P.x, P.z)) { P.lastSafe.x = P.x; P.lastSafe.z = P.z; }

    // melee
    const W = P.weapon;
    const wantAttack = P.attackBuffer>0 || I.mouse.left || I.down('attack');
    if (P.swingT >= 0) {
      P.swingT += dt;
      const k = P.swingT / P.swingDur;
      if (!P.hitDone && k >= 0.38) {
        P.hitDone = true;
        const last = P.comboIdx === W.combo.length - 1;
        G.combat.playerMelee(P.facing, last);
      }
      if (wantAttack && k > 0.45) { P.queued=true; P.attackBuffer=0; }
      if (k >= 1) {
        P.swingT = -1; P.arcMesh.setEnabled(false);
        P.comboIdx = (P.comboIdx + 1) % W.combo.length;
        P.comboWindow = W.recover / S.atkSpeed + 0.35;
        if (P.queued) { P.queued = false; startSwing(); }
      }
    } else if (wantAttack && P.dashT <= 0) {
      if (P.comboWindow <= 0) P.comboIdx = 0;
      startSwing();
    }
    // bolt
    if ((I.mouse.right || I.down('bolt')) && P.boltCd <= 0 && P.dashT <= 0) {
      if (P.energy >= 20) { P.energy -= 20; P.boltCd = 0.2; G.combat.playerBolt(aimYaw); P.facing = aimYaw; }
      else if (I.mouse.rightPressed || I.hit('bolt')) { G.audio.play('deny'); G.ui && G.ui.toast('灯能不足'); P.boltCd = 0.3; }
    }
    // nova
    if (I.hit('nova')) {
      if (P.novaCdT <= 0) { P.novaCdT = 9 * S.novaCd; G.combat.nova(P.x, P.z, 6 * S.novaRadius, 40, 1); }
      else G.audio.play('deny');
    }
    // flask
    if (I.hit('flask')) P.drinkFlask();

    // ---- animate model ----
    if (!P.root) return;
    P.root.position.set(P.x, 0, P.z);
    P.root.rotation.y = P.facing;
    const moving = Math.hypot(vx, vz) > 0.5;
    P.walkPhase += dt * (moving ? 11 : 2.5);
    P.body.position.y = moving ? Math.abs(Math.sin(P.walkPhase)) * 0.09 : Math.sin(P.walkPhase) * 0.025;
    for (const part of P.mouthParts) part.isVisible = P.dashT > 0;
    P.body.rotation.x = P.dashT > 0 ? 0.35 : moving ? 0.1 : 0;
    P.tail.rotation.x = -0.2 + Math.sin(P.walkPhase * 0.8) * (moving ? 0.25 : 0.08) + (moving ? -0.3 : 0);
    P.lampArm.rotation.x = Math.sin(P.walkPhase * 0.9) * (moving ? 0.25 : 0.06);
    P.flame.scaling.setAll(0.9 + Math.sin(performance.now() * 0.02) * 0.08 + Math.random() * 0.05);
    P.light.position.set(P.x - Math.cos(P.facing) * 0.5, 2.0, P.z + Math.sin(P.facing) * 0.5);
    P.light.intensity = 1.2 + Math.sin(performance.now() * 0.013) * 0.06 + (P.hurtFlash > 0 ? 0.5 : 0);
    if (P.swingT >= 0) {
      const k = G.clamp(P.swingT / P.swingDur, 0, 1);
      const arc = ((P.comboIdx === W.combo.length - 1 ? W.arc3 : W.arc) * Math.PI) / 180;
      const e = G.easeInOut(Math.min(1, k * 1.25));
      P.pivot.rotation.y = P.swingDir * (-arc / 2 + arc * e) * 1.05;
      P.pivot.rotation.z = P.swingDir * 0.35;
      if (W.id === 'maul') P.pivot.rotation.x = (P.comboIdx === 1 ? -1.4 + 1.9 * e : -0.2);
      P.arcMesh.position.set(P.x, 1.0, P.z);
      P.arcMesh.rotation.y = P.facing + (P.swingDir < 0 ? Math.PI : 0) * 0;
      P.arcMesh.scaling.x = P.swingDir;
      const vis = k > 0.25 && k < 0.85;
      P.arcMesh.setEnabled(vis);
      if (vis) P.arcMesh.arcMat.alpha = 0.55 * Math.sin(((k - 0.25) / 0.6) * Math.PI);
      if (P.offhand) P.offhand.rotation.y = -P.swingDir * (arc / 2 - arc * e) * 0.8;
    } else {
      P.pivot.rotation.y = G.damp(P.pivot.rotation.y, 0.5, 8, dt);
      P.pivot.rotation.z = G.damp(P.pivot.rotation.z, 0, 8, dt);
      P.pivot.rotation.x = G.damp(P.pivot.rotation.x, W.id === 'maul' ? -0.9 : -0.25, 8, dt);
      if (P.offhand) P.offhand.rotation.y = G.damp(P.offhand.rotation.y, -0.5, 8, dt);
    }
    const flash = P.hurtFlash > 0 ? P.hurtFlash / 0.3 : 0;
    P.cloakMat.emissiveColor.set(P.furEm.r + flash * 0.9, P.furEm.g + flash * 0.15, P.furEm.b + flash * 0.1);
    const blink = P.iframes > 0 && P.dashT <= 0 && P.hurtFlash <= 0 && Math.floor(P.iframes * 20) % 2 === 0 && P.iframes < 0.9;
    for (const m of P.parts) m.visibility = blink ? 0.35 : m.name === 'pcage' ? 0.5 : 1;
    // footsteps
    if (moving && P.dashT <= 0) { P.stepT -= dt; if (P.stepT <= 0) { P.stepT = 0.32; G.audio.play('step'); } }
  };

  function startSwing() {
    const W = P.weapon, S = P.stats;
    P.swingDur = W.swing / S.atkSpeed;
    P.swingT = 0; P.hitDone = false; P.attackBuffer=0;
    if (G.polish) G.polish.kick(1.9);
    P.swingDir = P.comboIdx % 2 === 0 ? 1 : -1;
    const last = P.comboIdx === W.combo.length - 1;
    // small forward lunge
    const lunge = last && W.lunge ? 3.2 : last ? 1.3 : 0.6;
    P.kx += Math.sin(P.facing) * lunge * 5; P.kz += Math.cos(P.facing) * lunge * 5;
    G.audio.play(W.id === 'maul' ? 'heavySwing' : 'swing', last ? 1.3 : 1);
  }

  P.heal = function (amt, silent) {
    const before = P.hp;
    P.hp = Math.min(P.stats.maxHp, P.hp + amt);
    const got = Math.round(P.hp - before);
    if (got > 0 && !silent) G.fx.number(P.x, 2.4, P.z, '+' + got, 'heal');
    return got;
  };
  P.drinkFlask = function () {
    if (P.flasks <= 0) { G.audio.play('deny'); G.ui && G.ui.toast('灯油瓶已经用完'); return; }
    if (P.hp >= P.stats.maxHp) { G.ui && G.ui.toast('生命已满'); return; }
    P.flasks--;
    P.heal(Math.round(P.stats.maxHp * 0.4));
    G.audio.play('heal');
    G.fx.burst(P.x, 1, P.z, G.hex('#ffb35a'), { n: 24, speed: 4, up: 1.2, life: 0.8, size: 0.4, grav: -2 });
    G.fx.ring(P.x, P.z, 0.5, 2.5, 0.5, G.hex('#ffb35a'), 1);
  };

  P.hurt = function (dmg, sx, sz, opts) {
    if (!P.alive || P.iframes > 0 || G.game.godMode) return false;
    opts = opts || {};
    let d = dmg * P.stats.dmgTaken * (G.game.difficultyMul || 1);
    if (P.shieldHp > 0) {
      const a = Math.min(P.shieldHp, d);
      P.shieldHp -= a; d -= a; P.shieldT = 0;
      G.fx.ring(P.x, P.z, 1.4, 0.6, 0.3, G.hex('#7fdcff'), 1, 1);
      if (d <= 0) { P.iframes = 0.3; G.audio.play('zap'); return true; }
    }
    d = Math.max(1, Math.round(d));
    P.hp -= d;
    P.iframes = 0.7; P.hurtFlash = 0.3;
    G.fx.number(P.x, 2.2, P.z, '-' + d, 'hurt');
    G.fx.shake(0.45); G.fx.hitstop(0.06); G.fx.aberrate(0.55 + Math.min(0.45, d / Math.max(1, P.stats.maxHp) * 3));
    G.audio.play('hurt');
    G.fx.burst(P.x, 1.1, P.z, G.hex('#ff5a3a'), { n: 14, speed: 6, up: 0.6, life: 0.4, size: 0.3 });
    if (sx != null) {
      const a = Math.atan2(P.x - sx, P.z - sz), kb = opts.knock || 9;
      P.kx += Math.sin(a) * kb; P.kz += Math.cos(a) * kb;
    }
    if (opts.melee && P.stats.thorns && opts.source && opts.source.alive) G.combat.damageEnemy(opts.source, P.stats.thorns, { src: 'thorns', noProc: true });
    G.emit('playerHurt', d);
    if (P.hp <= 0) {
      if (P.revives > 0) {
        P.revives--;
        // consume an undying relic if that is what saved us
        const k = P.relics.indexOf('undying');
        if (k >= 0) { P.relics.splice(k, 1); P.recompute(); }
        P.hp = Math.round(P.stats.maxHp * 0.5); P.iframes = 2.5;
        G.combat.nova(P.x, P.z, 8, 60, 1.6);
        G.ui && G.ui.banner('一二抱抱', '一二把布布抱了起来', 2.2);
        G.audio.play('hug');
        if (G.buddy && G.buddy.root) G.buddy.hug(true);
      } else {
        P.hp = 0; P.alive = false;
        G.fx.burst(P.x, 1, P.z, G.hex('#ffb040'), { n: 60, speed: 9, up: 1, life: 1.2, size: 0.5, grav: 2 });
        G.emit('playerDeath');
      }
    }
    return true;
  };
})();
