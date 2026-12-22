// 烬灯 ASHLIGHT — rigged, animated characters: KayKit Character Pack Skeletons (CC0, Kay Lousberg)
// The four skeleton bodies share one rig. Only Skeleton_Warrior.glb carries the animations (trimmed to the ones the game
// uses by tools/trim_skel.mjs); every other body borrows them by cloning a clip onto its own bones, matched by name.
// The .glb files sit base64-encoded in assets/skel/skel.json because the artifact cannot serve .glb.
// Headless tests (G.TEST) load nothing: make() returns a stand-in with the same API, and all game logic runs on the
// clip lengths in CLIPS, never on the animation itself.
(function () {
  const G = window.G;
  const R = (G.rig = { ready: false, base: 'assets/skel/', containers: {}, lib: {}, weapons: {}, mat: null });

  // clip length in seconds (from the files), used by AI timing in every mode
  R.CLIPS = {
    Idle: 1.07, Idle_Combat: 4.27, Walking_B: 1.07, Walking_D_Skeletons: 1.6, Walking_Backwards: 1.07, Running_A: 0.8, Running_C: 0.8,
    Running_Strafe_Left: 0.8, Running_Strafe_Right: 0.8, '1H_Melee_Attack_Chop': 1.07, '1H_Melee_Attack_Slice_Diagonal': 1.0,
    '1H_Melee_Attack_Slice_Horizontal': 1.07, '1H_Melee_Attack_Stab': 1.6, '1H_Melee_Attack_Jump_Chop': 1.33, '2H_Melee_Attack_Chop': 1.63,
    '2H_Melee_Attack_Spin': 2.4, '2H_Melee_Attack_Slice': 1.1, '2H_Melee_Attack_Stab': 1.6, Block: 1.07, Block_Hit: 1.07, Blocking: 1.07,
    Block_Attack: 1.07, Hit_A: 0.67, Hit_B: 0.87, Death_A: 0.8, Death_B: 2.63, Dodge_Backward: 0.4, Dodge_Left: 0.4, Dodge_Right: 0.4,
    Skeletons_Awaken_Floor: 2.3, Skeletons_Awaken_Standing: 1.0, Spellcast_Shoot: 0.93, Spellcast_Summon: 4.3, Spellcast_Raise: 2.1,
    '1H_Ranged_Shoot': 1.07, '1H_Ranged_Aiming': 1.07, '1H_Ranged_Reload': 1.17, Taunt: 1.03, Unarmed_Melee_Attack_Kick: 0.93,
    // round-2 animation pack (KayKit Character Animations + UAL, assets/next/animations.json)
    Idle_A: 1.067, Idle_B: 2.133, Interact: 1.3, PickUp: 1.3, Throw: 1.367, Use_Item: 1.6,
    Walking_A: 1.067, Walking_B: 1.067, Waving: 2.133, Cheering: 1.667, Sit_Chair_Idle: 3.6,
    Hammering: 2.667, Working_A: 1.5, Holding_A: 1.0, Skeletons_Death_Resurrect: 2.7,
    Skeletons_Taunt_Longer: 3.0, Melee_Dualwield_Attack_Slice: 1.167,
    Melee_Unarmed_Attack_Punch_A: 1.167, Melee_2H_Attack_Spin: 2.4,
    Ranged_Bow_Draw: 1.333, Ranged_Bow_Release: 1.333,
    Zombie_Idle_Loop: 1.333, Zombie_Walk_Fwd_Loop: 1.333, Zombie_Scratch: 1.8,
    Sword_Regular_A: 0.433, Sword_Regular_B: 0.533, Sword_Regular_C: 2.0,
    Idle_Lantern_Loop: 2.5, Roll: 1.467,
  };
  R.BODIES = ['Skeleton_Warrior', 'Skeleton_Minion', 'Skeleton_Rogue', 'Skeleton_Mage'];
  R.WEAPONS = ['Skeleton_Axe', 'Skeleton_Blade', 'Skeleton_Crossbow', 'Skeleton_Shield_Large_A', 'Skeleton_Shield_Small_A', 'Skeleton_Staff', 'Skeleton_Arrow'];

  const opts = { pluginExtension: '.glb', pluginOptions: { gltf: { skipMaterials: true } } };
  R.load = async function (scene, io) {
    if (G.TEST || !BABYLON.LoadAssetContainerAsync) return false;
    const m = new BABYLON.StandardMaterial('e_skel', scene);
    try {
      const tex = await io.texture(scene);
      m.diffuseTexture = tex; m.emissiveTexture = tex;
    } catch (e) { console.warn('skeleton texture missing, using flat material', e); }
    m.emissiveColor = new BABYLON.Color3(0.34, 0.33, 0.36); m.diffuseColor = new BABYLON.Color3(0.92, 0.9, 0.95);
    m.specularColor = new BABYLON.Color3(0.06, 0.06, 0.06);
    R.mat = m;
    const missing = [];
    const one = async (name) => {
      const c = await BABYLON.LoadAssetContainerAsync(await io.read(name), scene, opts);
      for (const mesh of c.meshes) if (mesh.getTotalVertices && mesh.getTotalVertices() > 0) mesh.material = m;
      if (name === 'Skeleton_Warrior') {
        for (const g of c.animationGroups) R.lib[g.name] = g;
        c.animationGroups.length = 0; // instances borrow the clips one at a time instead of copying all of them
      }
      R.containers[name] = c;
    };
    try {
      // each body/weapon settles on its own: one missing model must not sink the whole pack
      // (make() already falls back to a stand-in for a body that is not there)
      const names = R.BODIES.concat(R.WEAPONS);
      const settled = await Promise.allSettled(names.map(one));
      settled.forEach((r, i) => { if (r.status === 'rejected') { missing.push(names[i]); console.warn('skeleton model skipped:', names[i], r.reason); } });
    } finally {
      R._pack = null; // release the base64 pack once containers are built
    }
    R.ready = R.BODIES.some((name) => R.containers[name]);
    if (missing.length) console.warn('skeletons loaded without:', missing.join(', '));
    return R.ready;
  };

  R.browserIO = function () {
    return {
      read: async (name) => {
        if (!R._pack) R._pack = fetch(R.base + 'skel.json').then((r) => { if (!r.ok) throw new Error('skel pack ' + r.status); return r.json(); });
        const b64 = (await R._pack)[name];
        if (!b64) throw new Error('skel ' + name + ' missing');
        return G.kit.fromB64(b64);
      },
      texture: (scene) => new Promise((resolve, reject) => {
        const t = new BABYLON.Texture(R.base + 'skeleton_texture.png', scene, false, false, BABYLON.Texture.BILINEAR_SAMPLINGMODE,
          () => resolve(t), (msg) => reject(new Error('skel texture ' + msg)));
      }),
    };
  };

  // ---------------------------------------------------------------- one character
  // make({ body, scale, right, left }) -> { root, meshes, play(clip, o), update(dt), flash(k), dispose() }
  R.make = function (o) {
    const scene = G.scene;
    const root = new BABYLON.TransformNode('foe', scene);
    const inst = { root, meshes: [], cur: null, clip: null, groups: {}, nodes: new Map(), flashK: 0, fade: 1 };
    if (!R.ready || !R.containers[o.body]) {
      // stand-in (tests, or the pack failed): a capsule so the game still shows something
      if (!G.TEST) {
        const cap = BABYLON.MeshBuilder.CreateCapsule('foeCap', { height: 1.9 * (o.scale || 1), radius: 0.42 * (o.scale || 1) }, scene);
        cap.position.y = 0.95 * (o.scale || 1); cap.parent = root;
        cap.material = G.stdMat(scene, 'foe_stub', { diffuse: G.hex('#e8e0d0'), emissive: G.hex('#5a5040') });
        inst.meshes.push(cap);
      }
    } else {
      const res = R.containers[o.body].instantiateModelsToScene((n) => n, false, { doNotInstantiate: true });
      const top = res.rootNodes[0];
      top.parent = root;
      // the loader's root mirrors z (right- to left-handed); keep that, add our scale, and turn the model to face +z
      top.rotationQuaternion = null; top.rotation.set(0, Math.PI, 0);
      const s = o.scale || 1; top.scaling.set(s, s, -s);
      for (const n of top.getDescendants(false)) {
        inst.nodes.set(n.name, n);
        if (n.getTotalVertices && n.getTotalVertices() > 0) { inst.meshes.push(n); n.isPickable = false; n.receiveShadows = true; }
      }
      for (const g of res.animationGroups || []) g.dispose();
      const hold = (slot, wname) => {
        const hand = inst.nodes.get(slot); if (!hand || !wname || !R.containers[wname]) return;
        const w = R.containers[wname].instantiateModelsToScene((n) => n + '_w', false, { doNotInstantiate: true });
        const wr = w.rootNodes[0];
        wr.parent = hand; wr.rotationQuaternion = null; wr.rotation.set(0, 0, 0); wr.scaling.set(1, 1, 1); wr.position.set(0, 0, 0);
        for (const n of wr.getDescendants(false)) if (n.getTotalVertices && n.getTotalVertices() > 0) { inst.meshes.push(n); n.isPickable = false; }
        inst[slot === 'handslot.r' ? 'weaponR' : 'weaponL'] = wr;
      };
      hold('handslot.r', o.right); hold('handslot.l', o.left);
      if (o.hide) for (const m of inst.meshes) if (o.hide.test(m.name)) m.setEnabled(false);
      if (G.renderer.shadow) for (const m of inst.meshes) G.renderer.shadow.addShadowCaster(m);
    }
    // borrow a clip from the library onto this body's bones
    const clip = (name) => {
      if (inst.groups[name] !== undefined) return inst.groups[name];
      const src = R.lib[name];
      let g = null;
      if (src) {
        g = src.clone(name + '_i', (t) => inst.nodes.get(t.name) || null);
        // drop channels whose bone this body lacks
        g.targetedAnimations.slice().forEach((ta) => { if (!ta.target) g.removeTargetedAnimation(ta.animation); });
        g.enableBlending = true; g.blendingSpeed = 0.14;
      }
      inst.groups[name] = g;
      return g;
    };
    // play(name, { loop, speed, from }) — crossfades from whatever was playing
    inst.play = function (name, p) {
      p = p || {};
      inst.clip = name; inst.clipT = 0; inst.clipLen = (R.CLIPS[name] || 1) / (p.speed || 1);
      const g = clip(name);
      if (!g) return;
      if (inst.cur && inst.cur !== g) inst.cur.stop();
      g.enableBlending = p.blend !== 0; g.blendingSpeed = p.blend || 0.14;
      g.start(!!p.loop, p.speed || 1, g.from + (g.to - g.from) * (p.from || 0), g.to);
      inst.cur = g;
    };
    inst.speed = function (s) { if (inst.cur) inst.cur.speedRatio = s; };
    inst.update = function (dt) {
      inst.clipT += dt;
      if (inst.flashK > 0) {
        inst.flashK = Math.max(0, inst.flashK - dt * 7);
        for (const m of inst.meshes) { m.renderOverlay = inst.flashK > 0; m.overlayAlpha = inst.flashK * 0.85; }
      }
    };
    inst.flash = function (k, col) {
      inst.flashK = Math.max(inst.flashK, k);
      const c = col || BABYLON.Color3.White();
      for (const m of inst.meshes) { m.overlayColor = c; m.renderOverlay = true; m.overlayAlpha = inst.flashK * 0.85; }
    };
    inst.setVisibility = function (v) { for (const m of inst.meshes) m.visibility = v; };
    inst.dispose = function () {
      for (const k in inst.groups) if (inst.groups[k]) inst.groups[k].dispose();
      inst.groups = {}; inst.cur = null;
      root.dispose(false, false);
    };
    return inst;
  };
})();
