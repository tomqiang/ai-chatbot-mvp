// 烬灯 ASHLIGHT — new foes for 雾林钟塔: charger / spitter plant / ghost / summoner / bellkeeper boss.
// State machines are pure logic (step function) so headless tests can drive them; bodies are procedural
// pastel Babylon meshes, replaced by Quaternius GLBs when the next asset pack is present.
(function () {
  const G = window.G;
  const N = (G.next = G.next || {});
  const NF = (N.foes = {});

  // ---------------------------------------------------------------- pure brain
  // f: foe state; env: {px,pz,dist,los,safe,wallAhead,dt,rand}
  // returns intent {move:'chase'|'strafe'|'charge'|'dive'|'none', speed, attack:'charge'|'spit'|'dive'|'summon'|'bolt'|'bite'|'bell'|null, telegraph:bool}
  NF.step = function (f, env) {
    const def = f.def, dt = env.dt;
    f.t += dt; f.cd = Math.max(0, (f.cd || 0) - dt);
    const out = { move: 'none', speed: 0, attack: null, telegraph: false };
    if (!f.alive) { f.state = 'dead'; return out; }
    if (f.state === 'stagger' || f.state === 'parried' || f.state === 'broken' || f.state === 'flinch') {
      if (f.t >= (f.stunDur || 1)) { f.state = 'chase'; f.t = 0; }
      return out;
    }
    const sees = env.dist < def.sight && env.los && !env.safe;
    if (!f.aggro) {
      if (sees && env.dist < def.sight * 0.8) { f.aggro = true; f.state = 'chase'; f.t = 0; }
      else { f.state = 'idle'; return out; }
    }
    if (env.safe) { f.aggro = false; f.state = 'idle'; return out; }

    // windup states: telegraph, then release
    if (f.state === 'windup') {
      out.telegraph = true;
      const w = f.windup || 0.6;
      if (f.t >= w) {
        f.state = f.pending === 'charge' || f.pending === 'dive' ? f.pending : 'recover';
        f.t = 0; out.attack = f.pending; f.pending = null;
        if (f.state === 'charge') f.chargeDir = env.ang;
        if (f.state === 'dive') f.chargeDir = env.ang;
      }
      return out;
    }
    if (f.state === 'charge') {
      out.move = 'charge'; out.speed = def.charge.speed;
      if (env.wallAhead) { f.state = 'stagger'; f.t = 0; f.stunDur = def.charge.stunWall; out.crashed = true; f.cd = def.charge.cd; return out; }
      if (f.t >= def.charge.dur) { f.state = 'recover'; f.t = 0; f.cd = def.charge.cd; }
      return out;
    }
    if (f.state === 'dive') {
      out.move = 'dive'; out.speed = def.dive.speed;
      if (f.t >= 0.55) { f.state = 'recover'; f.t = 0; f.cd = def.dive.cd; }
      return out;
    }
    if (f.state === 'recover') {
      if (f.t >= (f.recoverDur || 0.9)) { f.state = 'chase'; f.t = 0; }
      return out;
    }

    // chase / decide
    f.state = 'chase';
    const d = env.dist;
    switch (f.type) {
      case 'charger':
        if (d > 4.5 && d < 13 && f.cd <= 0 && env.los) { f.state = 'windup'; f.pending = 'charge'; f.windup = def.charge.windup; f.t = 0; out.telegraph = true; }
        else if (d <= def.bite.reach && f.cd <= 0) { out.attack = 'bite'; f.cd = 1.4; f.state = 'recover'; f.recoverDur = 0.7; f.t = 0; }
        else { out.move = 'chase'; out.speed = d > 6 ? def.run : def.walk; }
        break;
      case 'spitterPlant':
        if (d < def.sight && env.los && f.cd <= 0) { f.state = 'windup'; f.pending = 'spit'; f.windup = def.spit.windup; f.t = 0; f.cd = def.spit.cd; out.telegraph = true; }
        break;
      case 'ghost':
        if (d > 3.5 && d < 11 && f.cd <= 0 && env.los) { f.state = 'windup'; f.pending = 'dive'; f.windup = def.dive.windup; f.t = 0; out.telegraph = true; }
        else { out.move = d < 3 ? 'strafe' : 'chase'; out.speed = def.run; }
        break;
      case 'summoner':
        f.summonT = (f.summonT || 4) - dt;
        if (f.summonT <= 0 && (env.summonedAlive || 0) < def.summon.cap) { out.attack = 'summon'; f.summonT = def.summon.every; f.state = 'recover'; f.recoverDur = 1.1; f.t = 0; }
        else if (d > 6 && d < def.sight && env.los && f.cd <= 0) { f.state = 'windup'; f.pending = 'bolt'; f.windup = 0.55; f.t = 0; f.cd = def.bolt.cd; out.telegraph = true; }
        else { out.move = d < 7 ? 'strafe' : 'chase'; out.speed = def.walk; }
        break;
      case 'bellkeeper': {
        const phase2 = f.hp <= f.maxHp * 0.5;
        f.phase = phase2 ? 2 : 1;
        f.bellT = (f.bellT || 6) - dt;
        if (f.bellT <= 0) { out.attack = 'bell'; f.bellT = phase2 ? 7 : 10; f.state = 'recover'; f.recoverDur = 1.4; f.t = 0; }
        // sweep and slam wind up first (a readable tell), then land on the frame the windup ends
        else if (d <= 4.6 && f.cd <= 0) { f.state = 'windup'; f.pending = env.rand < 0.5 ? 'sweep' : 'slam'; f.windup = phase2 ? 0.72 : 0.88; f.recoverDur = 1.0; f.t = 0; f.cd = phase2 ? 1.6 : 2.2; out.telegraph = true; }
        // the leap is a real jump (about 1 s in the air) that the runtime flies; recover covers the flight and the landing
        else if (d > 7 && f.cd <= 0) { out.attack = 'leap'; f.cd = 3.2; f.state = 'recover'; f.recoverDur = 1.75; f.t = 0; }
        else { out.move = 'chase'; out.speed = phase2 ? def.run : def.walk + 0.8; }
        break;
      }
      default:
        out.move = 'chase'; out.speed = def.run || def.walk || 3;
    }
    return out;
  };

  // ---------------------------------------------------------------- bodies (procedural pastel)
  const PALETTES = {
    charger: ['#b8a6d9', '#8a76b8', '#ffe3ec'], spitterPlant: ['#9ad8a8', '#5fae7a', '#ffb3c6'],
    ghost: ['#e6e2ff', '#b7a2ff', '#8fd0ff'], summoner: ['#7a6aae', '#4e3c7a', '#ffd36b'],
    bellkeeper: ['#c9b8a8', '#8a6a52', '#ffc552'],
  };
  NF.makeBody = function (scene, type, scale) {
    const B = window.BABYLON;
    if (!B || !B.MeshBuilder || G.TEST) return null;
    const [main, dark, accent] = PALETTES[type] || PALETTES.charger;
    const M = B.MeshBuilder;
    const root = new B.TransformNode('nf_' + type, scene);
    const meshes = [];
    const mat = (key, hex, glow) => glow ? G.glowMat(scene, key, G.hex(hex), 1.1)
      : G.stdMat(scene, key, { diffuse: G.hex(hex).scale(0.55), emissive: G.hex(hex).scale(0.38), specular: new B.Color3(0.08, 0.08, 0.08) });
    const add = (mesh, hex, x, y, z, glow) => {
      mesh.material = mat('nf_' + type + '_' + hex, hex, glow);
      mesh.position.set(x, y, z); mesh.parent = root; mesh.isPickable = false; meshes.push(mesh); return mesh;
    };
    if (type === 'charger') {
      add(M.CreateSphere('body', { diameter: 1.5, segments: 10 }, scene), main, 0, 0.85, 0).scaling.set(1, 0.85, 1.35);
      add(M.CreateSphere('head', { diameter: 0.95, segments: 10 }, scene), dark, 0, 0.95, 0.95);
      for (const s of [-1, 1]) {
        const horn = add(M.CreateCylinder('horn', { height: 0.85, diameterTop: 0.02, diameterBottom: 0.22, tessellation: 6 }, scene), accent, s * 0.42, 1.35, 0.95);
        horn.rotation.z = s * 0.7; horn.rotation.x = -0.5;
        add(M.CreateSphere('eye', { diameter: 0.14, segments: 6 }, scene), '#ff5a7a', s * 0.24, 1.1, 1.38, true);
        for (const zz of [-0.55, 0.55]) add(M.CreateCylinder('leg', { height: 0.7, diameter: 0.3, tessellation: 6 }, scene), dark, s * 0.45, 0.35, zz);
      }
    } else if (type === 'spitterPlant') {
      add(M.CreateCylinder('stem', { height: 1.5, diameterTop: 0.35, diameterBottom: 0.6, tessellation: 8 }, scene), dark, 0, 0.75, 0);
      add(M.CreateSphere('bulb', { diameter: 1.15, segments: 10 }, scene), main, 0, 1.85, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const petal = add(M.CreateSphere('petal', { diameter: 0.62, segments: 8 }, scene), accent, Math.sin(a) * 0.62, 2.25, Math.cos(a) * 0.62);
        petal.scaling.set(0.7, 0.35, 1);
      }
      add(M.CreateSphere('mouth', { diameter: 0.42, segments: 8 }, scene), '#ff7aa8', 0, 2.3, 0, true);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; add(M.CreateCylinder('root', { height: 0.5, diameterTop: 0.08, diameterBottom: 0.22, tessellation: 5 }, scene), dark, Math.sin(a) * 0.5, 0.2, Math.cos(a) * 0.5); }
    } else if (type === 'ghost') {
      const body = add(M.CreateSphere('body', { diameter: 1.25, segments: 12 }, scene), main, 0, 1.7, 0);
      body.scaling.set(1, 1.25, 1); body.material.alpha = 0.82;
      add(M.CreateCylinder('tail', { height: 1.1, diameterTop: 0.95, diameterBottom: 0.12, tessellation: 10 }, scene), main, 0, 0.75, 0).material.alpha = 0.7;
      for (const s of [-1, 1]) {
        add(M.CreateSphere('eye', { diameter: 0.17, segments: 6 }, scene), '#3a2a5e', s * 0.24, 1.95, 0.55, true);
        const arm = add(M.CreateCylinder('arm', { height: 0.95, diameterTop: 0.1, diameterBottom: 0.26, tessellation: 6 }, scene), dark, s * 0.78, 1.55, 0.1);
        arm.rotation.z = s * 0.9;
      }
      add(M.CreateSphere('core', { diameter: 0.34, segments: 8 }, scene), accent, 0, 1.45, 0.42, true);
    } else if (type === 'summoner') {
      add(M.CreateCylinder('robe', { height: 1.7, diameterTop: 0.62, diameterBottom: 1.05, tessellation: 10 }, scene), main, 0, 0.85, 0);
      add(M.CreateSphere('head', { diameter: 0.72, segments: 10 }, scene), '#f2e2d0', 0, 2.0, 0);
      add(M.CreateCylinder('hood', { height: 0.85, diameterTop: 0.12, diameterBottom: 0.85, tessellation: 10 }, scene), dark, 0, 2.35, -0.05);
      for (const s of [-1, 1]) add(M.CreateSphere('eye', { diameter: 0.12, segments: 6 }, scene), accent, s * 0.17, 2.05, 0.33, true);
      const staff = add(M.CreateCylinder('staff', { height: 2.3, diameter: 0.09, tessellation: 6 }, scene), '#7a4a30', 0.62, 1.25, 0.15);
      staff.rotation.z = 0.16;
      add(M.CreateSphere('orb', { diameter: 0.42, segments: 8 }, scene), accent, 0.8, 2.45, 0.15, true);
    } else if (type === 'bellkeeper') {
      add(M.CreateCylinder('robe', { height: 2.6, diameterTop: 1.0, diameterBottom: 1.7, tessellation: 12 }, scene), dark, 0, 1.3, 0);
      add(M.CreateSphere('chest', { diameter: 1.55, segments: 12 }, scene), main, 0, 2.75, 0).scaling.set(1.15, 0.95, 0.9);
      add(M.CreateSphere('head', { diameter: 0.95, segments: 12 }, scene), '#e8dcc8', 0, 3.85, 0);
      for (const s of [-1, 1]) {
        add(M.CreateSphere('eye', { diameter: 0.16, segments: 6 }, scene), '#ffb35a', s * 0.22, 3.95, 0.44, true);
        const arm = add(M.CreateCylinder('arm', { height: 1.9, diameterTop: 0.34, diameterBottom: 0.46, tessellation: 8 }, scene), main, s * 1.05, 2.5, 0);
        arm.rotation.z = s * 0.35;
      }
      // the great bell on his back
      const bell = add(M.CreateCylinder('bell', { height: 1.7, diameterTop: 0.75, diameterBottom: 1.55, tessellation: 14 }, scene), accent, 0, 3.1, -0.95);
      bell.rotation.x = 0.22;
      add(M.CreateSphere('clapper', { diameter: 0.42, segments: 8 }, scene), '#8a6a2a', 0, 2.2, -1.12, true);
      const hammer = add(M.CreateCylinder('hammer', { height: 2.6, diameter: 0.14, tessellation: 6 }, scene), '#7a4a30', 1.45, 1.9, 0.3);
      hammer.rotation.z = -0.5;
      add(M.CreateBox('hammerHead', { width: 0.85, height: 0.6, depth: 0.6 }, scene), accent, 2.05, 3.0, 0.3);
    }
    root.scaling.setAll(scale || 1);
    let flashT = 0;
    return {
      root, meshes, nodes: new Map(),
      play() {}, speed() {},
      update(dt) { flashT = Math.max(0, flashT - dt); },
      flash() { flashT = 0.15; },
      dispose() { root.dispose(); },
    };
  };
})();
