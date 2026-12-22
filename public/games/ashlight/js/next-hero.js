// 烬灯 ASHLIGHT — M1 character polish: scarf cloth, signature lantern light, weapon skins, 一二 moods/lines.
(function () {
  const G = window.G;
  const N = G.next;
  const H = () => G.hero;
  let scarf = [], lanternLight = null, halo = null, spearMesh = null, daggerMesh = null;

  const _dress = G.heroCtl.dress;
  G.heroCtl.dress = function (scene) {
    _dress(scene);
    const P = H(), B = window.BABYLON;
    if (!P.body || !B || !B.MeshBuilder || G.TEST) return;
    const M = B.MeshBuilder;
    // scarf: three cloth segments trailing from the neck, animated in tick
    if (!scarf.length || scarf[0].isDisposed()) {
      scarf = [];
      const mat = G.stdMat(scene, 'p_scarf', { diffuse: G.hex('#ff8fae').scale(0.6), emissive: G.hex('#ff8fae').scale(0.34), specular: new B.Color3(0, 0, 0) });
      let parent = P.body, y = 0.78, z = -0.3;
      for (let i = 0; i < 3; i++) {
        const seg = M.CreateBox('pscarf' + i, { width: 0.3 - i * 0.05, height: 0.06, depth: 0.34 }, scene);
        seg.material = mat; seg.parent = parent; seg.position.set(0, i === 0 ? y : 0, i === 0 ? z : -0.32);
        seg.isPickable = false; P.parts.push(seg); scarf.push(seg); parent = seg;
      }
      const knot = M.CreateSphere('pscarfKnot', { diameter: 0.24, segments: 8 }, scene);
      knot.material = G.glowMat(scene, 'p_scarf_knot', G.hex('#ffd36b'), 0.9);
      knot.parent = P.body; knot.position.set(0.18, 0.72, 0.3); knot.isPickable = false; P.parts.push(knot);
    }
    // signature lantern: warm point light + halo that breathes and flares with oil/charm
    if (!lanternLight || lanternLight.isDisposed()) {
      lanternLight = new B.PointLight('bubuLantern', new B.Vector3(0, 1, 0), scene);
      lanternLight.diffuse = G.hex('#ffb35a'); lanternLight.intensity = 0.85; lanternLight.range = 11;
      halo = M.CreateSphere('planternHalo', { diameter: 1.15, segments: 12 }, scene);
      halo.material = G.glowMat(scene, 'p_lantern_halo', G.hex('#ffb35a'), 0.32);
      halo.material.alpha = 0.16; halo.isPickable = false; P.parts.push(halo);
    }
    // weapon skins: spear shaft+tip, off-hand dagger; toggled by equipped weapon
    if (!spearMesh || spearMesh.isDisposed()) {
      const steel = G.stdMat(scene, 'p_spear_steel', { diffuse: G.hex('#c9dcff').scale(0.6), emissive: G.hex('#8fd0ff').scale(0.4), specular: new B.Color3(0.8, 0.8, 0.9) });
      const wood = G.stdMat(scene, 'p_spear_wood', { diffuse: G.hex('#8a5a3a').scale(0.55), emissive: G.hex('#8a5a3a').scale(0.3), specular: new B.Color3(0, 0, 0) });
      spearMesh = new B.TransformNode('pspear', scene); spearMesh.parent = P.wpn;
      const shaft = M.CreateCylinder('pspearShaft', { height: 2.6, diameter: 0.07, tessellation: 6 }, scene);
      shaft.material = wood; shaft.parent = spearMesh; shaft.rotation.x = Math.PI / 2; shaft.position.z = 1.15; shaft.isPickable = false;
      const tip = M.CreateCylinder('pspearTip', { height: 0.55, diameterTop: 0.01, diameterBottom: 0.16, tessellation: 6 }, scene);
      tip.material = steel; tip.parent = spearMesh; tip.rotation.x = Math.PI / 2; tip.position.z = 2.7; tip.isPickable = false;
      const tassel = M.CreateSphere('pspearTassel', { diameter: 0.2, segments: 6 }, scene);
      tassel.material = G.glowMat(scene, 'p_tassel', G.hex('#ff8fae'), 0.9);
      tassel.parent = spearMesh; tassel.position.z = 2.35; tassel.isPickable = false;
      P.parts.push(shaft, tip, tassel);
      daggerMesh = new B.TransformNode('pdagger', scene); daggerMesh.parent = P.lampArm;
      const blade = M.CreateBox('pdaggerBlade', { width: 0.05, height: 0.14, depth: 0.72 }, scene);
      blade.material = steel; blade.parent = daggerMesh; blade.position.set(-0.05, -0.14, 0.45); blade.isPickable = false;
      P.parts.push(blade);
    }
    syncWeaponSkin();
  };
  function syncWeaponSkin() {
    const e = N.ext();
    if (spearMesh) spearMesh.setEnabled(e.weapon === 'spear');
    if (daggerMesh) daggerMesh.setEnabled(e.weapon === 'daggers');
    const P = H();
    for (const m of P.parts || []) {
      if (m.name === 'pblade' || m.name === 'pblade2' || m.name === 'pbladeTip') m.setEnabled(e.weapon === 'blade');
    }
  }
  N.syncWeaponSkin = syncWeaponSkin;
  const _apply = N.applyWeapon;
  N.applyWeapon = function () { _apply(); syncWeaponSkin(); };

  // 一二 region lines + moods
  const REGION_LINES = {
    forest: ['雾好大…布布，灯别灭哦', '树都在看着我们', '石灯点亮了，暖和多了'],
    bell: ['钟声好大！耳朵嗡嗡的', '守望者以前是敲钟的人呀'],
    dark: ['黑黑的…我牵着你', '影子怕光，点石灯吧'],
  };
  let moodT = 0;
  const _tick = N.tick;
  N.tick = function (dt, L) {
    _tick(dt, L);
    const P = H(), t = performance.now() / 1000;
    // scarf cloth sway from movement
    const speed = Math.hypot(P.vx || 0, P.vz || 0);
    scarf.forEach((seg, i) => {
      if (seg.isDisposed()) return;
      seg.rotation.x = -0.14 + Math.sin(t * 3.2 - i * 0.9) * 0.12 + speed * 0.06;
      seg.rotation.y = Math.sin(t * 2.1 - i * 0.7) * 0.14;
    });
    // lantern light follows belt lantern, breathes; oil/charm widen it
    if (lanternLight && !lanternLight.isDisposed() && P.root) {
      const e = N.ext(), fx = N.charmFx(e.charmsEq);
      const flare = (N.oilT > 0 ? 1.7 : 1) * (fx.lampRadius || 1);
      lanternLight.position.set(P.x - Math.sin(P.facing) * 0.3, 1.05, P.z - Math.cos(P.facing) * 0.3);
      lanternLight.intensity = (0.8 + Math.sin(t * 5.3) * 0.09) * flare;
      lanternLight.range = 11 * flare;
      if (halo && !halo.isDisposed()) {
        halo.position.copyFrom(lanternLight.position);
        const s = flare * (1 + Math.sin(t * 5.3) * 0.07);
        halo.scaling.setAll(s);
      }
    }
    // 一二 mood lines in region 2 / darkness
    moodT -= dt;
    if (moodT <= 0 && G.buddy && G.buddy.say && P.alive) {
      moodT = 26 + Math.random() * 20;
      const rid = G.world.roomAt(L, P.x, P.z);
      if (N.DARK_ROOMS.includes(rid)) G.buddy.say(REGION_LINES.dark[Math.floor(Math.random() * REGION_LINES.dark.length)], false);
      else if (rid >= 12) G.buddy.say(REGION_LINES.forest[Math.floor(Math.random() * REGION_LINES.forest.length)], false);
    }
  };
})();
