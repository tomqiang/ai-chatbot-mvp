// 烬灯 ASHLIGHT — engine setup, game states, floors, rooms, waves, interactables, saving
(function () {
  const G = window.G;
  const V3 = BABYLON.Vector3, MB = BABYLON.MeshBuilder;
  const g = (G.game = {
    state: 'boot', floor: 0, biome: G.CAMP_BIOME, runSeed: 1, runStats: { time: 0, kills: 0, damage: 0, embers: 0, bossKills: 0 },
    roomCleared: false, difficultyMul: 1, difficultyHp: 1, godMode: false, zoom: 1, interact: [], nearInteract: null, portal: null,
    activeRoom: null, inCamp: false, transitioning: false,
  });
  let engine, scene, camera, hemi, sun, shadow = null, glow = null, canvas, pipeline = null;
  const camPos = new V3(0, 20, -12), camTarget = new V3(0, 0, 0);
  G.renderer = {};

  // ================================================================ boot
  g.boot = function (opts) {
    opts = opts || {};
    canvas = opts.canvas || document.getElementById('c');
    if (G.TEST) engine = new BABYLON.NullEngine({ renderWidth: 1280, renderHeight: 720, textureSize: 256, deterministicLockstep: false, lockstepMaxSteps: 1 });
    else {
      engine = new BABYLON.Engine(canvas, true, { stencil: true, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false }, false);
      if (!engine || !engine._gl) throw new Error('webgl');
    }
    scene = G.scene = new BABYLON.Scene(engine);
    scene.skipPointerMovePicking = true;
    scene.autoClear = true;
    scene.ambientColor = new BABYLON.Color3(0.25, 0.22, 0.2);
    camera = G.camera = new BABYLON.FreeCamera('cam', new V3(0, 20, -12), scene);
    camera.fov = 0.72; camera.minZ = 0.5; camera.maxZ = 1200;
    camera.setTarget(V3.Zero());
    hemi = new BABYLON.HemisphericLight('hemi', new V3(0.2, 1, -0.3), scene);
    sun = new BABYLON.DirectionalLight('sun', new V3(-0.45, -1, 0.35).normalize(), scene);
    sun.position = new V3(20, 60, -20);
    sun.shadowFrustumSize = 70; sun.autoUpdateExtends = false; sun.shadowMinZ = 1; sun.shadowMaxZ = 160;
    const ip = scene.imageProcessingConfiguration;
    ip.toneMappingEnabled = true; ip.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = 1.08; ip.contrast = 1.12;
    ip.vignetteEnabled = true; ip.vignetteWeight = 2.2; ip.vignetteColor = new BABYLON.Color4(0.16, 0.06, 0.2, 0.32); ip.vignetteStretch = 0.6; ip.vignetteCameraFov = 0.72;
    scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;

    G.fx.init(scene);
    G.polish.init(scene);
    G.combat.init(scene);
    G.enemies.init(scene);
    G.buddy.init(scene);
    G.foes.init(scene);
    G.ui.init(document.getElementById('ui'));
    G.input.attach(canvas);
    g.applyQuality();

    G.on('gesture', () => { G.audio.init(); G.audio.resume(); G.audio.applyVolumes(); g.updateMusic(); });
    G.on('blur', () => {
      if (g.state === 'run' && !G.ui.blocking() && G.player.alive) G.ui.showPause();
      if (g.state === 'souls' && !G.ui.blocking()) G.souls.pause();
    });
    G.on('playerDeath', onPlayerDeath);
    G.on('bossKilled', onBossKilled);
    G.on('enemyKilled', (e) => { if (e.elite) G.ui.toast('精英已击败', 'good'); });
    if (!G.TEST) {
      window.addEventListener('resize', () => engine.resize());
      engine.runRenderLoop(() => {
        const raw = engine.getDeltaTime() / 1000, dt = Math.min(raw, 0.05);
        g.step(dt);
        scene.render();
        adaptRes(raw);
      });
    }
    // the pastel kit loads before the first island is built; without it the game keeps its procedural look
    if (G.TEST || !G.kit || opts.noKit) { g.toTitle(); return Promise.resolve(false); }
    // kit and skeletons load in parallel (each falls back on its own): the title screen
    // used to wait for both packs serially, ~5.7MB of base64 plus 47 GLB imports
    const kitP = G.kit.load(scene, opts.kitIO || G.kit.browserIO(opts.onProgress))
      .catch((e) => { console.warn('kit not loaded, using the procedural look', e); G.kit.ready = false; return false; });
    const rigP = (G.rig ? G.rig.load(scene, opts.rigIO || G.rig.browserIO()) : Promise.resolve(false))
      .catch((e) => { console.warn('skeletons not loaded', e); G.rig.ready = false; return false; });
    return Promise.all([kitP, rigP]).then(([ok]) => { g.toTitle(); return ok; });
  };

  // dynamic resolution: when the frame rate stays low while playing, render fewer pixels (up to 3 steps), and give
  // them back once it has been smooth for a while
  const RES = { base: 1, step: 0, slow: 0, fast: 0, told: false };
  function adaptRes(raw) {
    if (G.save.settings.quality === 'low' || !['souls', 'soulsDead', 'run', 'camp'].includes(g.state) || G.ui.blocking() || document.hidden) { RES.slow = RES.fast = 0; return; }
    // a single huge hitch counts as a capped slice of slow time instead of resetting the
    // accumulator (a device that hitches every frame is exactly the one that needs the drop)
    const frame = Math.min(raw, 0.1);
    if (raw > 1 / 40) { RES.slow += frame; RES.fast = 0; }
    else if (raw < 1 / 56) { RES.fast += raw; RES.slow = Math.max(0, RES.slow - raw); }
    else { RES.slow = Math.max(0, RES.slow - raw * 0.5); RES.fast = Math.max(0, RES.fast - raw * 0.5); } // 40-56fps: neither earn nor keep credit
    if (RES.slow > 1.75 && RES.step < 3) {
      RES.step++; RES.slow = 0;
      engine.setHardwareScalingLevel(RES.base * Math.pow(1.18, RES.step));
      if (!RES.told) { RES.told = true; G.ui.toast('画面有点卡，已自动降低一点分辨率'); }
    } else if (RES.fast > 12 && RES.step > 0) {
      RES.step--; RES.fast = 0;
      engine.setHardwareScalingLevel(RES.base * Math.pow(1.18, RES.step));
    }
  }
  g.applyQuality = function () {
    const q = G.save.settings.quality;
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    RES.base = q === 'low' ? 1.35 : q === 'medium' ? 1 : 1 / Math.min(dpr, 2); RES.step = 0;
    if (!G.TEST) engine.setHardwareScalingLevel(RES.base);
    G.fx.quality = q === 'low' ? 0.5 : q === 'medium' ? 0.8 : 1;
    // shadows
    if (shadow) { shadow.dispose(); shadow = null; }
    if (q !== 'low' && !G.TEST) {
      shadow = new BABYLON.ShadowGenerator(q === 'high' ? 2048 : 1024, sun);
      shadow.usePercentageCloserFiltering = true;
      shadow.filteringQuality = q === 'high' ? BABYLON.ShadowGenerator.QUALITY_MEDIUM : BABYLON.ShadowGenerator.QUALITY_LOW;
      shadow.bias = 0.0025; shadow.normalBias = 0.02; shadow.darkness = 0.35;
    }
    G.renderer.shadow = shadow;
    // glow
    if (glow) { glow.dispose(); glow = null; }
    if (q !== 'low' && !G.TEST) {
      glow = new BABYLON.GlowLayer('glow', scene, { mainTextureRatio: .375, mainTextureSamples: q === 'high' ? 2 : 1, blurKernelSize: q === 'high' ? 48 : 32 });
      glow.intensity = 0.57;
      // only real light sources glow: lamps, crystals, sparks (materials made with G.glowMat or tagged glow)
      glow.customEmissiveColorSelector = (mesh, subMesh, mat, out) => {
        if (mat && mat.emissiveColor && (/_glow$/.test(mat.name) || (mat.metadata && mat.metadata.glow))) {
          const e = mat.emissiveColor; out.set(e.r, e.g, e.b, 1);
        } else out.set(0, 0, 0, 0);
      };
    }
    G.renderer.glow = glow;
    G.polish.setupPost(scene, camera, G.TEST ? 'low' : q);
    // post: FXAA, soft bloom on lamps and flames, a touch of sharpening, and the chromatic split used when Bubu is hit
    if (pipeline) { pipeline.dispose(); pipeline = null; }
    if (q !== 'low' && !G.TEST) {
      try {
        pipeline = new BABYLON.DefaultRenderingPipeline('pp', false, scene, [camera]);
        pipeline.samples = 1; pipeline.fxaaEnabled = true;
        pipeline.bloomEnabled = true; pipeline.bloomThreshold = 0.95; pipeline.bloomWeight = q === 'high' ? 0.26 : 0.2;
        pipeline.bloomKernel = q === 'high' ? 48 : 32; pipeline.bloomScale = 0.5;
        pipeline.sharpenEnabled = q === 'high'; if (pipeline.sharpenEnabled) pipeline.sharpen.edgeAmount = 0.22;
        pipeline.chromaticAberrationEnabled = false; pipeline.chromaticAberration.aberrationAmount = 0; // enabled only while fx.ab > 0 (see step) pipeline.chromaticAberration.radialIntensity = 1.2;
      } catch (e) { pipeline = null; }
    }
    G.renderer.pipeline = pipeline;
    if (G.souls.active) G.souls.refreshShadows(); else refreshShadowCasters();
  };
  // souls mode (souls.js) builds its level with the same pieces
  g._ = {
    setupLevel: (L) => setupLevel(L), applyBiome: (B) => applyBiome(B), clearLevel: () => clearLevel(),
    addInteract: (o) => addInteract(o), disposeInteract: (o) => disposeInteract(o), refreshShadowCasters: () => refreshShadowCasters(),
    snapCamera: () => snapCamera(), get scene() { return scene; }, get camera() { return camera; }, get sun() { return sun; }, get hemi() { return hemi; },
  };
  function refreshShadowCasters() {
    if (!shadow) return;
    const list = shadow.getShadowMap().renderList;
    list.length = 0;
    for (const m of G.world.shadowCasters || []) if (!m.isDisposed()) list.push(m);
    // Only the silhouette contributes at the resolution of the shadow map.
    const caster = /^(phead|ptorso|pear|plpaw|prpaw|pfoot|pshieldDisc|pblade|pcape|phat|yhead|ytorso|year|yfoot|yarm|ySunBag)$/;
    if (G.player.parts) for (const m of G.player.parts) if(caster.test(m.name)) list.push(m);
    if (G.buddy && G.buddy.parts && G.buddy.root) for (const m of G.buddy.parts) if(caster.test(m.name)) list.push(m);
    for (const e of G.enemies.list) if (e.parts) for (const m of e.parts) list.push(m);
    for (const it of g.interact) for (const m of it.meshes || []) list.push(m);
  }

  // ================================================================ level setup
  function applyBiome(B) {
    B = G.lookBiome ? G.lookBiome(B) : B;
    hemi.diffuse = G.hex(B.hemi); hemi.groundColor = G.hex(B.ground); hemi.intensity = B.hemiI;
    sun.diffuse = G.hex(B.sun); sun.intensity = B.sunI; sun.specular = G.hex(B.sun).scale(0.4);
    scene.fogColor = G.hex(B.fog); scene.fogDensity = B.fogDensity * 0.55;
    const c = G.hex(B.skyBottom);
    scene.clearColor = new BABYLON.Color4(c.r * 0.5, c.g * 0.5, c.b * 0.5, 1);
    if (pipeline) pipeline.bloomThreshold = G.world.kitOn ? 0.94 : 0.96;
    // cel shading needs to know how bright 'fully lit' is in this region
    const lum = (c) => c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
    G.polish.lightRef = Math.max(0.5, hemi.intensity * lum(hemi.diffuse) + sun.intensity * lum(sun.diffuse) * 0.9);
    // the pastel kit is light everywhere: a little more contrast keeps it crisp instead of milky
    scene.imageProcessingConfiguration.contrast = G.world.kitOn ? 1.3 : 1.12;
    scene.imageProcessingConfiguration.exposure = G.world.kitOn ? 1.02 : 1.08;
  }
  function clearLevel() {
    G.enemies.clear();
    G.combat.clear();
    G.fx.clear();
    for (const it of g.interact) disposeInteract(it);
    g.interact = []; g.portal = null; g.nearInteract = null; g.activeRoom = null;
    G.ui.setBoss(null);
  }
  function setupLevel(L) {
    clearLevel();
    g.biome = L.biome;
    G.world.build(L, scene, { low: G.save.settings.quality === 'low' });
    applyBiome(L.biome);
    G.polish.resetLevel();
    G.polish.restyleAll();
    G.player.spawn(L.start.x, L.start.z);
    G.combat.syncOrbitals();
    for (const r of L.rooms) {
      r.waves = null; r.active = false;
      const sp = G.world.freeSpot(L, G.world.toWorld(r.cx), G.world.toWorld(r.cy), r.id), cx = sp.x, cz = sp.z;
      if (r.type === 'treasure') addAltar(cx, cz, { title: '宝藏祭坛', rarity: 'treasure', room: r });
      if (r.type === 'shop') addShop(cx, cz, r);
      if (r.type === 'shrine') addShrine(cx, cz);
    }
    if (L.camp && g.state !== 'title') buildCamp(L);
    // 一二: by the campfire in camp, beside Bubu on a run
    if (L.camp) { const c = G.world.toWorld(15); G.buddy.campSpot = { x: c + 2.2, z: c - 1.6 }; G.buddy.place(c + 2.2, c - 1.6); }
    else { G.buddy.campSpot = null; const bs = G.world.freeSpot(L, L.start.x - 1.5, L.start.z - 1.2, -1); G.buddy.place(bs.x, bs.z); }
    snapCamera();
    refreshShadowCasters();
  }

  // ================================================================ states
  g.toTitle = function () {
    G.ui.closeAll();
    g.state = 'title'; g.inCamp = true;
    G.save.load();
    loadCamp();
    G.ui.showHud(false);
    G.ui.showTitle();
    g.updateMusic();
  };
  function loadCamp() {
    const meta = G.save.meta;
    if (!G.WEAPONS[meta.weapon] || !meta.unlocks[meta.weapon]) meta.weapon = 'blade';
    G.player.stats = null; G.player.hp = null; G.player.shieldHp = null; G.player.dashCharges = null;
    G.player.newRun(meta.weapon);
    G.player.disposeModel(); G.player.buildModel(scene, meta.weapon);
    g.floor = 0;
    setupLevel(G.world.generateCamp());
  }
  g.toCamp = function () {
    G.ui.closeAll();
    g.state = 'camp'; g.inCamp = true;
    loadCamp();
    G.ui.showHud(false);
    G.ui.setFloor('营地', '坠落群岛的边缘');
    g.updateMusic();
    G.ui.banner('营地', '星尘之树、武器架和下行之门都在这里', 2.2);
  };
  g.applyDifficulty = function () {
    const easy = G.save.settings.difficulty === 'easy';
    g.difficultyMul = easy ? 0.6 : 1; g.difficultyHp = easy ? 0.8 : 1;
  };
  g.equipCampWeapon = function (id) {
    G.player.disposeModel(); G.player.buildModel(scene, id);
    G.player.weapon = G.WEAPONS[id]; G.player.recompute();
    refreshShadowCasters();
  };

  g.startRun = function () {
    const meta = G.save.meta;
    const go = async () => {
      g.transitioning = true;
      await G.ui.fadeTo(true, 450);
      g.runSeed = G.newSeed();
      g.runStats = { time: 0, kills: 0, damage: 0, embers: 0, bossKills: 0 };
      G.player.stats = null; G.player.hp = null; G.player.shieldHp = null; G.player.dashCharges = null;
      G.player.newRun(meta.weapon);
      const bl = G.save.upg('blessing');
      if (bl > 0) {
        const id = rollRelics(1, { minRarity: bl >= 2 ? 'rare' : 'common', maxRarity: bl >= 2 ? 'rare' : 'common' })[0];
        if (id) { G.player.addRelic(id); setTimeout(() => G.ui.toast('启程祝福：' + G.RELIC_BY_ID[id].name, 'good'), 1200); }
      }
      G.save.stats.runs++;
      g.inCamp = false;
      g.applyDifficulty();
      loadFloor(1);
      setTimeout(() => G.buddy.say('start', true), G.TEST ? 0 : 1400);
      await G.ui.fadeTo(false, 450);
      g.transitioning = false;
    };
    if (!meta.seenIntro) G.ui.showIntro(() => { meta.seenIntro = true; G.save.write(); go(); });
    else go();
  };
  g.continueRun = function () {
    const r = G.save.data.run;
    if (!r || !G.save.validRun(r)) { g.toCamp(); return; }
    G.ui.closeAll();
    const P = G.player;
    g.runSeed = r.runSeed >>> 0;
    g.runStats = Object.assign({ time: 0, kills: 0, damage: 0, embers: 0, bossKills: 0 }, r.runStats || {});
    P.stats = null; P.hp = null; P.shieldHp = null; P.dashCharges = null;
    P.newRun(r.weapon);
    P.relics = r.relics.filter((id) => G.RELIC_BY_ID[id]);
    P.baseMaxHp = r.baseMaxHp || P.baseMaxHp;
    P.recompute();
    P.hp = Math.max(1, Math.min(P.stats.maxHp, r.hp || P.stats.maxHp));
    P.embers = r.embers | 0; P.flasks = r.flasks == null ? P.flasks : r.flasks; P.flasksMax = r.flasksMax || P.flasksMax;
    P.revives = r.revives | 0;
    if (P.stats.shield) P.shieldHp = P.stats.shield;
    g.inCamp = false;
    g.applyDifficulty();
    loadFloor(r.floor, true);
  };
  function snapshot() {
    const P = G.player;
    G.save.data.run = {
      floor: g.floor, runSeed: g.runSeed, weapon: P.weapon.id, relics: P.relics.slice(), hp: Math.ceil(P.hp), baseMaxHp: P.baseMaxHp,
      embers: P.embers, flasks: P.flasks, flasksMax: P.flasksMax, revives: P.revives, runStats: Object.assign({}, g.runStats),
    };
    G.save.write();
  }

  function loadFloor(floor, resumed) {
    g.floor = floor;
    const region = Math.floor((floor - 1) / G.FLOORS_PER_REGION);
    const biome = G.BIOMES[Math.min(region, G.BIOMES.length - 1)];
    const seed = (g.runSeed + floor * 7919) >>> 0;
    G.rng = G.makeRng(seed ^ 0x9e3779b9);
    const L = G.world.generate(floor, seed, biome);
    G.player.disposeModel(); G.player.buildModel(scene, G.player.weapon.id);
    setupLevel(L);
    g.state = 'run';
    G.player.model = true;
    if (G.player.stats.shield) G.player.shieldHp = G.player.stats.shield;
    G.ui.closeAll();
    G.ui.showHud(true);
    G.ui.refreshRelics();
    const inRegion = ((floor - 1) % G.FLOORS_PER_REGION) + 1;
    G.ui.setFloor(`第 ${floor} 层 · ${biome.name}`, L.isBoss ? '区域之主的巢穴' : `${biome.sub} · ${inRegion} / ${G.FLOORS_PER_REGION}`);
    if (L.isBoss) G.ui.banner(biome.name, '区域之主就在前方', 2.4);
    else if (inRegion === 1) G.ui.banner(biome.name, biome.sub, 2.4);
    else G.ui.banner(`第 ${floor} 层`, biome.name, 1.8);
    if (resumed) setTimeout(() => G.ui.toast('从本层开头继续'), 600);
    G.save.stats.bestFloor = Math.max(G.save.stats.bestFloor, floor);
    snapshot();
    g.updateMusic();
  }

  g.updateMusic = function () {
    if (!G.audio.ready) return;
    if (g.state === 'title' || g.state === 'camp') G.audio.setMusic(G.CAMP_BIOME, 'menu');
    else if (g.state === 'run') G.audio.setMusic(g.biome, G.enemies.boss && G.enemies.boss.alive ? 'boss' : 'explore');
  };

  // ================================================================ interactables
  function disposeInteract(it) { for (const m of it.meshes || []) m.dispose(); for (const m of it.extra || []) m.dispose(); it.meshes = []; it.extra = []; it.dead = true; }
  function mat(key, opts) { return G.stdMat(scene, key, opts); }
  function addInteract(o) { o.meshes = o.meshes || []; o.t = 0; g.interact.push(o); if (shadow) for (const m of o.meshes) shadow.addShadowCaster(m); return o; }
  function stoneMat() { const B = g.biome; return mat('it_stone_' + B.id, { diffuse: G.hex(B.wallTop).scale(1.3), specular: new BABYLON.Color3(0.1, 0.1, 0.1) }); }

  function addAltar(x, z, o) {
    const B = g.biome;
    const base = MB.CreateCylinder('altar', { diameterTop: 1.6, diameterBottom: 2.1, height: 1.0, tessellation: 8 }, scene);
    base.position.set(x, 0.5, z); base.material = stoneMat();
    const top = MB.CreateCylinder('altarTop', { diameter: 1.3, height: 0.08, tessellation: 24 }, scene);
    top.position.set(x, 1.04, z); top.material = G.glowMat(scene, 'altar_rune_' + B.id, G.hex(B.accent), 0.8);
    const col = o.rarity === 'boss' ? '#ffc94a' : o.rarity === 'rare' || o.rarity === 'treasure' ? '#5fc8ff' : B.accent2;
    const orb = MB.CreatePolyhedron('altarOrb', { type: 2, size: 0.36 }, scene);
    orb.position.set(x, 2.0, z); orb.material = G.glowMat(scene, 'altar_orb' + col, G.hex(col), 1.8);
    const ring = MB.CreateTorus('altarRing', { diameter: 1.2, thickness: 0.05, tessellation: 32 }, scene);
    ring.position.set(x, 2.0, z); ring.material = orb.material;
    for (const m of [base, top, orb, ring]) m.isPickable = false;
    return addInteract({
      kind: 'altar', x, z, r: 2.3, h: 3.2, label: o.title === '宝藏祭坛' ? '打开宝藏祭坛' : '拿取遗物', meshes: [base, top, orb, ring], orb, ring, col,
      update(it, dt) { if (!it.orb) return; it.orb.rotation.y += dt * 1.6; it.orb.position.y = 2.0 + Math.sin(it.t * 2.2) * 0.15; it.ring.rotation.x = it.t * 1.3; it.ring.rotation.z = it.t * 0.7;
        if (Math.random() < dt * 8) G.fx.spawn(x + (Math.random() - 0.5) * 0.8, 1.2, z + (Math.random() - 0.5) * 0.8, 0, 1.2, 0, 1, 0.25, 0, G.hex(it.col), 0, 0); },
      use(it) {
        const opt = o.rarity === 'boss' ? { minRarity: 'rare', legendBoost: 3 } : o.rarity === 'rare' ? { minRarity: 'rare' } : o.rarity === 'treasure' ? { guaranteeRare: true } : {};
        const roll = () => rollRelics(3, opt);
        G.ui.showChoice({
          title: o.rarity === 'boss' ? '区域之主的遗物' : o.title, ids: roll(), reroll: roll,
          onPick: (id) => { takeRelic(id); spent(it); if (o.room) o.room.looted = true; },
          onSkip: () => { G.combat.dropEmbers(x, z + 1.5, 30); spent(it); if (o.room) o.room.looted = true; },
        });
      },
    });
  }
  function spent(it) {
    it.used = true;
    G.fx.burst(it.x, 2, it.z, G.hex(it.col || '#ffd36b'), { n: 30, speed: 6, up: 0.6, life: 0.7, size: 0.45 });
    if (it.orb) { it.orb.dispose(); it.ring.dispose(); it.meshes = it.meshes.filter((m) => m !== it.orb && m !== it.ring); it.orb = it.ring = null; }
  }
  function takeRelic(id) {
    const r = G.RELIC_BY_ID[id];
    G.player.addRelic(id);
    G.ui.refreshRelics();
    G.audio.play('relic');
    G.ui.toast('获得 ' + r.name + '：' + r.desc, 'relic r-' + r.rarity);
    G.emit('relicPicked', { id });
    G.fx.ring(G.player.x, G.player.z, 0.4, 3, 0.6, G.hex(G.RARITY[r.rarity].color), 1, 1);
  }

  function addShop(x, z, room) {
    const B = g.biome, f = g.floor;
    const items = [];
    const ids = rollRelics(3, { guaranteeRare: f >= 2 });
    for (const id of ids) { const r = G.RELIC_BY_ID[id]; items.push({ kind: 'relic', id, price: Math.round(G.RARITY[r.rarity].price * (1 + 0.08 * (f - 1))) }); }
    items.push({ kind: 'heal', name: '灯芯修补', desc: '回复 40% 生命', icon: '愈', price: 35 + f * 4 });
    items.push({ kind: 'flask', name: '灯油补充', desc: '补充 1 瓶灯油（不超过上限）', icon: '油', price: 45 + f * 3 });
    const shop = { items };
    // merchant figure
    const cloth = mat('merchant_cloth', { diffuse: G.hex('#3a2c3e') });
    const body = MB.CreateCylinder('merchant', { diameterTop: 0.5, diameterBottom: 1.3, height: 1.9, tessellation: 8 }, scene);
    body.position.set(x, 0.95, z + 1.2); body.material = cloth;
    const hood = MB.CreateSphere('mhood', { diameter: 0.75, segments: 8 }, scene);
    hood.position.set(x, 2.05, z + 1.2); hood.material = cloth;
    const eye = MB.CreateBox('meye', { width: 0.32, height: 0.05, depth: 0.05 }, scene);
    eye.position.set(x, 2.05, z + 0.86); eye.material = G.glowMat(scene, 'merchant_eye', G.hex('#7dffb0'), 1.4);
    const pack = MB.CreateBox('mpack', { width: 1.0, height: 1.1, depth: 0.6 }, scene);
    pack.position.set(x, 1.3, z + 1.75); pack.material = mat('merchant_pack', { diffuse: G.hex('#5a4030') });
    const lantern = MB.CreateSphere('mlamp', { diameter: 0.4, segments: 6 }, scene);
    lantern.position.set(x + 0.8, 1.4, z + 0.9); lantern.material = G.glowMat(scene, 'merchant_lamp', G.hex('#7dffb0'), 1.6);
    const rug = MB.CreateDisc('rug', { radius: 1.8, tessellation: 6 }, scene);
    rug.rotation.x = Math.PI / 2; rug.position.set(x, 0.02, z + 0.6); rug.material = mat('merchant_rug', { diffuse: G.hex('#6a2a2a') });
    for (const m of [body, hood, eye, pack, lantern, rug]) m.isPickable = false;
    return addInteract({
      kind: 'shop', x, z: z + 0.4, r: 2.8, h: 3.0, label: '和灯商交易', meshes: [body, hood, eye, pack, lantern, rug], persistent: true, lantern,
      update(it) { it.lantern.position.y = 1.4 + Math.sin(it.t * 2) * 0.08; },
      use() { G.ui.showShop(shop); },
    });
  }
  g.buy = function (shop, i) {
    const it = shop.items[i], P = G.player;
    if (!it || it.sold) return false;
    if (P.embers < it.price) { G.audio.play('deny'); G.ui.toast('余烬不够'); return false; }
    if (it.kind === 'flask' && P.flasks >= P.flasksMax) { G.audio.play('deny'); G.ui.toast('灯油瓶已经满了'); return false; }
    if (it.kind === 'heal' && P.hp >= P.stats.maxHp) { G.audio.play('deny'); G.ui.toast('生命已满'); return false; }
    P.embers -= it.price; it.sold = true;
    if (it.kind === 'relic') takeRelic(it.id);
    else if (it.kind === 'heal') { P.heal(Math.round(P.stats.maxHp * 0.4)); G.audio.play('heal'); }
    else if (it.kind === 'flask') { P.flasks++; G.audio.play('heal'); G.ui.toast('灯油 +1'); }
    return true;
  };

  function addShrine(x, z) {
    const B = g.biome, f = g.floor;
    const ob = MB.CreateCylinder('shrine', { diameterTop: 0.3, diameterBottom: 1.3, height: 3.4, tessellation: 4 }, scene);
    ob.position.set(x, 1.7, z); ob.material = stoneMat(); ob.rotation.y = Math.PI / 4;
    const rune = MB.CreateTorus('shrineRune', { diameter: 0.8, thickness: 0.08, tessellation: 24 }, scene);
    rune.position.set(x, 2.1, z - 0.42); rune.rotation.x = Math.PI / 2; rune.material = G.glowMat(scene, 'shrine_rune', G.hex('#d46bff'), 1.6);
    const flame = MB.CreateSphere('shrineFlame', { diameter: 0.35, segments: 6 }, scene);
    flame.position.set(x, 3.6, z); flame.material = rune.material;
    for (const m of [ob, rune, flame]) m.isPickable = false;
    const emberCost = 60 + f * 6;
    const shrine = { options: [
      { name: '血之契约', desc: '永久失去 15 点最大生命，选择一件稀有以上的遗物', can: () => G.player.baseMaxHp > 60, fail: '你的生命已经太少了',
        run: () => { G.player.baseMaxHp -= 15; G.player.recompute(); G.audio.play('hurt'); offerShrine('rare', 2); } },
      { name: '余烬之契', desc: `支付 ${emberCost} 余烬，选择一件稀有以上的遗物`, can: () => G.player.embers >= emberCost, fail: '余烬不够',
        run: () => { G.player.embers -= emberCost; offerShrine('rare', 0); } },
      { name: '赌徒之火', desc: '支付 30 余烬。一半机会得到传说遗物，一半机会被灼伤 35% 生命', can: () => G.player.embers >= 30, fail: '余烬不够',
        run: () => {
          G.player.embers -= 30;
          if (G.rng.chance(0.5)) { const id = rollRelics(1, { minRarity: 'legendary' })[0] || rollRelics(1, { minRarity: 'rare' })[0]; if (id) takeRelic(id); G.ui.banner('火焰回应了你', '', 1.4); }
          else { const d = Math.round(G.player.stats.maxHp * 0.35); G.player.hp = Math.max(1, G.player.hp - d); G.fx.number(G.player.x, 2.2, G.player.z, '-' + d, 'hurt'); G.audio.play('hurt'); G.fx.shake(0.4); G.ui.toast('神龛吞下了你的一部分生命'); }
        } },
    ] };
    let itRef;
    function offerShrine(min, boost) {
      const roll = () => rollRelics(3, { minRarity: min, legendBoost: boost });
      const ids = roll();
      if (ids.length) G.ui.showChoice({ title: '神龛的回赠', ids, onPick: (id) => takeRelic(id) });
      else { G.combat.dropEmbers(x, z + 1.5, 60); G.ui.toast('遗物都收集齐了，神龛回赠了余烬', 'good'); }
      spentShrine();
    }
    function spentShrine() { itRef.used = true; rune.material = stoneMat(); flame.dispose(); itRef.meshes = itRef.meshes.filter((m) => m !== flame); G.fx.burst(x, 2.5, z, G.hex('#d46bff'), { n: 30, speed: 6, life: 0.7, size: 0.5 }); }
    itRef = addInteract({
      kind: 'shrine', x, z, r: 2.4, h: 4.2, label: '靠近神龛', meshes: [ob, rune, flame], col: '#d46bff',
      update(it, dt) { if (!it.used) { flame.position.y = 3.6 + Math.sin(it.t * 3) * 0.1; if (Math.random() < dt * 10) G.fx.spawn(x, 3.6, z, (Math.random() - 0.5), 1.5, (Math.random() - 0.5), 0.6, 0.3, 0, G.hex('#d46bff'), 0, 0); } },
      use() { G.ui.showShrine(shrine); },
    });
    // wrap the options so that spending the shrine also happens for the gamble
    const gamble = shrine.options[2], run = gamble.run;
    gamble.run = () => { run(); spentShrine(); };
    return itRef;
  }

  function addPortal(x, z, label, onUse) {
    const B = g.biome;
    const ring = MB.CreateTorus('portal', { diameter: 3.2, thickness: 0.22, tessellation: 48 }, scene);
    ring.position.set(x, 2.0, z); ring.rotation.x = Math.PI / 2; ring.rotation.z = 0;
    ring.material = G.glowMat(scene, 'portal_ring_' + B.id, G.hex(B.accent2), 1.8);
    const disc = MB.CreateDisc('portalDisc', { radius: 1.5, tessellation: 40 }, scene);
    disc.position.set(x, 2.0, z);
    const dm = new BABYLON.StandardMaterial('portalM_' + B.id + Math.random(), scene);
    dm.metadata = { glow: true }; dm.disableLighting = true; dm.emissiveColor = G.hex(B.accent).scale(0.9); dm.alpha = 0.55; dm.backFaceCulling = false;
    dm.opacityTexture = G.radialTexture(scene, 64); dm.opacityTexture.getAlphaFromRGB = true;
    disc.material = dm;
    const base = MB.CreateCylinder('portalBase', { diameter: 3.6, height: 0.2, tessellation: 32 }, scene);
    base.position.set(x, 0.1, z); base.material = stoneMat();
    for (const m of [ring, disc, base]) m.isPickable = false;
    ring.scaling.setAll(0.01); disc.scaling.setAll(0.01);
    G.audio.play('portal');
    G.fx.burst(x, 2, z, G.hex(B.accent2), { n: 50, speed: 8, up: 0.4, life: 1, size: 0.6 });
    const it = addInteract({
      kind: 'portal', x, z, r: 2.4, h: 4.2, label, meshes: [ring, disc, base], persistent: true, col: B.accent2,
      update(it, dt) {
        const s = Math.min(1, it.t * 1.5);
        ring.scaling.setAll(G.easeOut(s)); disc.scaling.setAll(G.easeOut(s));
        disc.rotation.z = it.t * 2; ring.rotation.y = Math.sin(it.t) * 0.15;
        // always face the camera a bit (billboard around y)
        if (Math.random() < dt * 30) { const a = Math.random() * 6.28, r = 1.4; G.fx.spawn(x + Math.cos(a) * r, 2 + Math.sin(a) * r, z, -Math.cos(a) * 1.4, -Math.sin(a) * 1.4, 0, 0.9, 0.35, 0, G.hex(B.accent2), 0, 0); }
      },
      use: onUse,
    });
    g.portal = it;
    return it;
  }
  function addFloorPortal(x, z) {
    return addPortal(x, z, g.floor >= G.TOTAL_FLOORS ? '走向光' : '进入下一层', () => {
      if (g.transitioning) return;
      if (g.floor >= G.TOTAL_FLOORS) { endRun(true); return; }
      nextFloor();
    });
  }
  async function nextFloor() {
    g.transitioning = true;
    G.audio.play('portal');
    await G.ui.fadeTo(true, 500);
    loadFloor(g.floor + 1);
    await G.ui.fadeTo(false, 500);
    g.transitioning = false;
  }

  // ---------------------------------------------------------------- camp scenery
  function buildCamp(L) {
    const cx = G.world.toWorld(15), cz = G.world.toWorld(15);
    // campfire
    const logs = [];
    for (let k = 0; k < 4; k++) {
      const l = MB.CreateCylinder('log', { diameter: 0.28, height: 1.6, tessellation: 6 }, scene);
      l.rotation.z = Math.PI / 2; l.rotation.y = k * 0.8; l.position.set(cx, 0.18, cz); l.material = mat('camp_log', { diffuse: G.hex('#6a4026') });
      logs.push(l);
    }
    const coal = MB.CreateSphere('coal', { diameter: 0.9, segments: 8 }, scene);
    coal.scaling.y = 0.35; coal.position.set(cx, 0.2, cz); coal.material = G.glowMat(scene, 'camp_coal', G.hex('#ff7a2a'), 1.8);
    addInteract({ kind: 'deco', x: cx, z: cz, r: 0, meshes: [...logs, coal], noUse: true,
      update(it, dt) { if (Math.random() < dt * 40 * G.fx.quality) G.fx.spawn(cx + (Math.random() - 0.5) * 0.7, 0.4, cz + (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.4, 1.8 + Math.random(), (Math.random() - 0.5) * 0.4, 0.9, 0.7, 0.1, G.hex(Math.random() < 0.5 ? '#ff8a3a' : '#ffd36b'), 0.5, -0.5); } });
    // star tree (meta upgrades)
    const tx = cx - 7, tz = cz + 4;
    const toon = (k, c) => G.stdMat(scene, k, { diffuse: G.hex(c).scale(0.4), emissive: G.hex(c).scale(0.55), specular: new BABYLON.Color3(0, 0, 0) });
    const trunk = MB.CreateCylinder('trunk', { diameterTop: 0.4, diameterBottom: 0.85, height: 3.4, tessellation: 10 }, scene);
    trunk.position.set(tx, 1.7, tz); trunk.material = toon('camp_trunk2', '#9a6a44');
    const leaves = [], stars = [];
    const leafM = toon('camp_leaf2', '#8db8f2'), leafM2 = toon('camp_leaf3', '#b4d0fb');
    for (let k = 0; k < 7; k++) {
      const a = k * 0.9, r = k === 0 ? 0 : 1.1;
      const s = MB.CreateSphere('leaf', { diameter: k === 0 ? 2.0 : 1.3, segments: 14 }, scene);
      s.position.set(tx + Math.cos(a) * r, 3.6 + (k % 3) * 0.35, tz + Math.sin(a) * r);
      s.material = k % 2 ? leafM2 : leafM;
      leaves.push(s);
    }
    const starM = G.glowMat(scene, 'camp_star', G.hex('#ffe27a'), 1.3);
    for (let k = 0; k < 9; k++) {
      const a = k * 0.7 + 0.3, r = 1.2 + (k % 3) * 0.25;
      const st = MB.CreatePolyhedron('treeStar', { type: 1, size: 0.16 }, scene);
      st.position.set(tx + Math.cos(a) * r, 3.0 + (k % 4) * 0.4, tz + Math.sin(a) * r);
      st.material = starM; stars.push(st);
    }
    if (!G.TEST) G.inkHull(trunk, '#3a2a2a', 0.045);
    addInteract({ kind: 'tree', x: tx, z: tz, r: 2.8, h: 5, label: '星尘之树：永久强化', meshes: [trunk, ...leaves, ...stars], persistent: true, col: '#8fb8ff',
      update(it, dt) { leaves.forEach((l, i) => (l.position.y = 3.6 + (i % 3) * 0.35 + Math.sin(it.t * 1.5 + i) * 0.08)); stars.forEach((st, i) => { st.position.y = 3.0 + (i % 4) * 0.4 + Math.sin(it.t * 2 + i * 1.7) * 0.12; st.rotation.y = it.t + i; }); if (Math.random() < dt * 6) G.fx.spawn(tx + (Math.random() - 0.5) * 3, 3 + Math.random(), tz + (Math.random() - 0.5) * 3, 0, -0.4, 0, 2.2, 0.22, 0, G.hex('#a8c8ff'), 0, 0); },
      use() { G.ui.showMeta(); } });
    // weapon rack
    const rx = cx + 7, rz = cz + 4;
    const rack = [];
    const wood = G.stdMat(scene, 'camp_rack2', { diffuse: G.hex('#b07a4a').scale(0.45), emissive: G.hex('#b07a4a').scale(0.5), specular: new BABYLON.Color3(0, 0, 0) });
    for (const s of [-1, 1]) { const p = MB.CreateBox('rackPost', { width: 0.2, height: 2.2, depth: 0.2 }, scene); p.position.set(rx + s * 1.1, 1.1, rz); p.material = wood; rack.push(p); }
    const bar = MB.CreateBox('rackBar', { width: 2.6, height: 0.16, depth: 0.16 }, scene); bar.position.set(rx, 2.0, rz); bar.material = wood; rack.push(bar);
    Object.keys(G.WEAPONS).forEach((id, i) => {
      const w = G.WEAPONS[id];
      const b = MB.CreateBox('rackW', { width: 0.12, height: w.len + 0.3, depth: 0.06 }, scene);
      b.position.set(rx - 0.7 + i * 0.7, 1.05 + (w.len - 1.5) * 0.3, rz - 0.15); b.rotation.z = 0.12;
      b.material = G.save.meta.unlocks[id] ? G.glowMat(scene, 'rack_' + id, G.hex(w.color), 0.9) : mat('rack_locked', { diffuse: G.hex('#333') });
      rack.push(b);
    });
    addInteract({ kind: 'rack', x: rx, z: rz - 0.6, r: 2.6, h: 3.2, label: '武器架：选择武器', meshes: rack, persistent: true, use() { G.ui.showWeapons(); } });
    // 一二 by the fire: talk, tips, story and the wardrobe
    addInteract({ kind: 'yier', x: cx + 2.2, z: cz - 1.6, r: 2.4, h: 2.2, label: '和一二说说话', meshes: [], persistent: true, col: '#ff9fb4',
      update(it) { const B = G.buddy; if (B.root) { it.x = B.x; it.z = B.z; } },
      use() { G.buddy.facePlayer = 1.5; G.audio.play('squeak'); G.ui.showYier(); } });
    // gate
    const gx = cx, gz = cz + 9;
    addPortal(gx, gz, '下行之门：开始旅程', () => { if (!g.transitioning) g.startRun(); });
    g.portal = null; // the camp gate is not shown on a minimap
    for (const it of g.interact) if (it.kind === 'portal') it.label = '下行之门：开始旅程';
  }

  // ================================================================ relic rolls
  function rollRelics(n, o) {
    o = o || {};
    const P = G.player, f = Math.max(1, g.floor);
    const out = [];
    const order = ['common', 'rare', 'legendary'];
    const minI = order.indexOf(o.minRarity || 'common'), maxI = o.maxRarity ? order.indexOf(o.maxRarity) : 2;
    for (let k = 0; k < n; k++) {
      let rarity;
      if (o.guaranteeRare && k === 0) rarity = G.rng.chance(0.18 + f * 0.01) ? 'legendary' : 'rare';
      else {
        const w = { common: G.RARITY.common.weight, rare: G.RARITY.rare.weight + f * 1.5, legendary: G.RARITY.legendary.weight + f * 0.8 + (o.legendBoost || 0) * 6 };
        const opts = order.filter((r, i) => i >= minI && i <= maxI);
        rarity = G.rng.weighted(opts, (r) => w[r]);
      }
      let pool = G.RELICS.filter((r) => r.rarity === rarity && !out.includes(r.id) && (r.stack || !P.has(r.id)));
      if (!pool.length) pool = G.RELICS.filter((r) => order.indexOf(r.rarity) >= minI && !out.includes(r.id) && (r.stack || !P.has(r.id)));
      if (!pool.length) break;
      out.push(G.rng.pick(pool).id);
    }
    return out;
  }
  g.rollRelics = rollRelics;

  // ================================================================ rooms and waves
  function planWaves(room) {
    const L = G.world.level, f = g.floor, B = L.biome;
    let budget = 6 + f * 2.5;
    if (room.type === 'elite') budget *= 1.5;
    if (room.type === 'exit') budget *= 1.15;
    const nWaves = f <= 1 ? 2 : f <= 4 ? 3 : 3 + (G.rng.chance(0.4) ? 1 : 0);
    const pool = B.pool.filter(([t]) => !(f <= 1 && t === 'bomber' && room.id < 2));
    const waves = [];
    for (let w = 0; w < nWaves; w++) {
      let b = budget / nWaves * (w === nWaves - 1 ? 1.2 : 1);
      const list = [];
      let guard = 0;
      while (b > 0.5 && guard++ < 40) {
        const [t] = G.rng.weighted(pool, (p) => p[1]);
        const def = G.ENEMIES[t];
        if (def.cost > b + 1) continue;
        list.push({ type: t }); b -= def.cost;
      }
      waves.push(list);
    }
    // elites
    const elites = room.type === 'elite' ? (f >= 5 ? 2 : 1) : f >= 4 && G.rng.chance(0.22) ? 1 : 0;
    for (let k = 0; k < elites; k++) {
      const w = waves[waves.length - 1 - (k % waves.length)];
      const cand = w.filter((q) => q.type !== 'mite' && !q.elite);
      const pick = cand.length ? G.rng.pick(cand) : w[0];
      if (pick) pick.elite = true;
    }
    return waves;
  }
  function activateRoom(room) {
    const L = G.world.level;
    room.active = true; g.activeRoom = room;
    G.world.setLocked(L, room, true);
    G.audio.play('door');
    G.fx.shake(0.15);
    room.waves = planWaves(room);
    room.waveIdx = 0; room.waveT = 0;
    spawnWave(room);
    if (room.type === 'elite') G.ui.toast('精英房间：敌人更强，奖励是稀有遗物', 'warn');
    G.audio.targetIntensity = 1;
    G.emit('roomActivated', { room });
  }
  function spawnWave(room) {
    const L = G.world.level, P = G.player;
    const list = room.waves[room.waveIdx];
    room.waveIdx++; room.waveT = 0;
    room.waveSize = list.length;
    for (const q of list) {
      const p = G.world.randomPointInRoom(L, room, G.rng, P.x, P.z, 6.5);
      const e = G.enemies.spawn(q.type, p.x + (Math.random() - 0.5), p.z + (Math.random() - 0.5), { roomId: room.id, elite: q.elite || false });
      if (e.elite) setTimeout(() => G.ui.toast(`精英 · ${e.elite.name}${e.def.name}`, 'warn'), 50);
    }
  }
  function updateRoom(room, dt) {
    const alive = G.enemies.aliveCount();
    room.waveT += dt;
    if (room.waveIdx < room.waves.length) {
      const threshold = Math.max(1, Math.floor(room.waveSize * 0.25));
      if (alive <= threshold - 1 || (alive <= threshold && room.waveT > 4) || room.waveT > 16) spawnWave(room);
    } else if (alive === 0) clearRoom(room);
  }
  function clearRoom(room) {
    const L = G.world.level;
    room.cleared = true; room.active = false; g.activeRoom = null;
    G.world.setLocked(L, room, false);
    G.audio.play('door'); G.audio.play('relic', 0.6);
    G.audio.targetIntensity = 0.2;
    const cx = G.world.toWorld(room.cx), cz = G.world.toWorld(room.cy);
    G.fx.ring(cx, cz, 1, 14, 1.0, G.hex(L.biome.accent2), 0.8, 0.2);
    g.roomCleared = true; g.clearMagnetT = 2.5;
    G.combat.clearEnemyShots && G.combat.clearEnemyShots();
    for (const s of G.combat.shots) if (s.owner === 'enemy') s.life = 0;
    const f = g.floor;
    const rs = G.world.freeSpot(L, room.type === 'exit' ? cx - 3 : cx, cz, room.id), rx = rs.x, rz = rs.z;
    if (room.reward === 'relic') { addAltar(rx, rz, { title: '选择一件遗物' }); G.ui.toast('房间已净化，祭坛出现了', 'good'); }
    else if (room.reward === 'relic_rare') { addAltar(rx, rz, { title: '精英的遗物', rarity: 'rare' }); G.ui.toast('精英房间已净化', 'good'); }
    else if (room.reward === 'embers') { G.combat.dropEmbers(rx, rz, 22 + f * 5); G.ui.toast('房间已净化，余烬散落一地', 'good'); }
    else { G.combat.dropHeart(rx - 1, rz, 18); G.combat.dropHeart(rx + 1, rz, 18); G.ui.toast('房间已净化，留下了生命之火', 'good'); }
    if (room.type === 'exit') { const ps = G.world.freeSpot(L, cx + 3.5, cz, room.id); addFloorPortal(ps.x, ps.z); G.ui.banner('传送门已开启', '准备好了就穿过它', 1.8); }
    if (shadow) refreshShadowCasters();
    G.audio.play('cheer');
    G.fx.burst(G.player.x, 2.2, G.player.z, G.hex('#ffd36b'), { n: 26, speed: 6, up: 5, life: 0.9, size: 0.35, grav: 9 });
    G.emit('roomCleared', { room });
  }
  function enterBossRoom(room) {
    const L = G.world.level;
    room.active = true; g.activeRoom = room;
    G.world.setLocked(L, room, true);
    G.audio.play('door');
    const type = L.biome.boss, def = G.BOSSES[type];
    G.ui.banner(def.name, def.title, 2.4);
    G.fx.shake(0.4);
    g.bossDelay = 1.6; g.bossRoom = room;
  }
  function onBossKilled(e) {
    const room = g.bossRoom, L = G.world.level;
    G.save.stats.bossKills++; g.runStats.bossKills++;
    for (const q of G.enemies.list) if (q.alive && !q.boss) G.enemies.kill(q, { src: 'boss' });
    for (const s of G.combat.shots) if (s.owner === 'enemy') s.life = 0;
    G.ui.setBoss(null);
    G.fx.shake(1); G.fx.hitstop(0.25);
    G.audio.targetIntensity = 0;
    const final = g.floor >= G.TOTAL_FLOORS;
    G.ui.banner(final ? '蚀日者陨落' : e.def.name + ' 倒下了', final ? '光从王座的裂缝里漏了出来' : '区域之主已被击败', 2.6);
    setTimeout(() => {
      if (g.state !== 'run') return;
      room.cleared = true; room.active = false; g.activeRoom = null;
      G.world.setLocked(L, room, false);
      const cx = G.world.toWorld(room.cx), cz = G.world.toWorld(room.cy);
      if (!final) addAltar(cx - 4, cz, { title: '区域之主的遗物', rarity: 'boss' });
      G.combat.dropHeart(cx, cz - 3, 30);
      addFloorPortal(cx + 4, cz);
      g.roomCleared = true; g.clearMagnetT = 3;
      g.updateMusic();
      if (shadow) refreshShadowCasters();
    }, G.TEST ? 0 : 1800);
  }

  function onPlayerDeath() {
    if (g.state !== 'run') return;
    g.state = 'dying'; g.deathT = 2.2;
    G.audio.play('die', 1.5);
    G.fx.shake(0.8);
    G.audio.targetIntensity = 0;
    G.audio.duckMusic(0.08); // death silence; restored when the camp menu music starts
    G.ui.banner('灯火熄灭', '', 1.8);
  }
  function endRun(win) {
    const P = G.player, st = G.save.stats, rs = g.runStats;
    const prevBest = st.bestFloor;
    const stardust = Math.round(g.floor * 9 + rs.kills / 4 + rs.bossKills * 30 + (win ? 150 : 0));
    st.kills += rs.kills; st.playTime += rs.time;
    if (win) { st.wins++; if (!st.fastestWin || rs.time < st.fastestWin) st.fastestWin = rs.time; }
    else st.deaths++;
    st.bestFloor = Math.max(st.bestFloor, g.floor);
    G.save.meta.stardust += stardust;
    G.save.data.run = null;
    G.save.write();
    g.state = 'end';
    if (win) G.audio.play('relic'); // losing already played 'die' in onPlayerDeath
    G.ui.showEnd(win, { floor: g.floor, biome: g.biome.name, time: rs.time, kills: rs.kills, damage: rs.damage, embers: rs.embers, relics: P.relics.length, stardust, newBest: g.floor > prevBest && !win });
    G.audio.restoreMusic();
    if (G.audio.ready) G.audio.setMusic(G.CAMP_BIOME, 'menu');
  }
  g.endRun = endRun;

  // ================================================================ per-frame
  g.step = function (realDt) {
    const I = G.input;
    I.pad?.poll(realDt);
    // menu keys
    const wasBlocking = G.ui.blocking();
    if (wasBlocking) G.ui.handleKeys(I);
    if (g.state === 'souls' || g.state === 'soulsDead') {
      G.souls.step(realDt);
      G.ui.update(realDt, realDt);
      I.endFrame();
      return;
    }
    if (wasBlocking) { /* menu keys handled above */ }
    else if (g.state === 'run' || g.state === 'camp') {
      if (I.hit('pause')) G.ui.showPause();
      else if (I.hit('relics') && g.state === 'run') G.ui.showRelics();
    }
    if (I.wheel) g.zoom = G.clamp(g.zoom + I.wheel * 0.08, 0.75, 1.3);

    const F = G.fx;
    const paused = G.ui.blocking() || g.transitioning;
    const dt = paused ? realDt : F.combatTime(realDt);
    const L = G.world.level;

    if (g.state === 'title') {
      g.titleT = (g.titleT || 0) + realDt;
      const cx = G.world.toWorld(15), cz = G.world.toWorld(15);
      // Frame both faces beside the menu. Keep the lantern in the foreground.
      const aspect = engine.getAspectRatio(camera);
      const portrait = aspect <= 1;
      const distance = portrait ? Math.max(6.8, 4.9 / aspect) : Math.max(4.92, 6.55 / aspect);
      const x = cx - 2.25 - (portrait ? 0 : 0.145 * distance * aspect);
      camera.position.set(x + 0.11 * Math.sin(g.titleT * 0.34), 1.56, cz - 3 - distance);
      camera.setTarget(new V3(x, portrait ? 1.02 - distance * 0.17 : 1.02, cz - 3));
      sun.position.set(cx + 24, 50, cz - 18);
      for (const it of g.interact) { it.t += realDt; it.update && it.update(it, realDt); }
      animateIdlePlayer(realDt);
      G.buddy.update(realDt, L);
      G.polish.update(realDt);
      F.update(realDt);
    } else if ((g.state === 'run' || g.state === 'camp' || g.state === 'dying') && L) {
      if (!paused) simulate(dt, realDt, L);
      if (!paused) G.polish.update(dt);
      updateCamera(realDt, paused);
      if (!paused) F.update(dt);
    } else if (g.state === 'end') {
      F.update(realDt);
    }
    F.updateAberration(realDt);
    // the chromatic pass costs a full-screen sample even at amount 0: keep it off unless Bubu was just hit
    if (pipeline) {
      const wantAberration = F.ab > 0.001;
      if (pipeline.chromaticAberrationEnabled !== wantAberration) pipeline.chromaticAberrationEnabled = wantAberration;
    }
    // low health: the music goes muffled, as if heard under water
    const P_ = G.player;
    const danger = (g.state === 'run' && P_.alive && P_.stats) ? G.clamp((0.35 - P_.hp / P_.stats.maxHp) / 0.3, 0, 1) : 0;
    G.audio.setDanger(danger);
    G.ui.update(dt, realDt);
    I.endFrame();
  };
  function animateIdlePlayer(dt) {
    const P = G.player;
    if (!P.root) return;
    const c = G.world.toWorld(15), t = g.titleT;
    P.x = c - 3.03; P.z = c - 3.15;
    P.root.position.set(P.x, 0, P.z);
    P.root.rotation.y = Math.PI + 0.1 + 0.055 * Math.sin(t * 0.84);
    P.body.position.y = 0.016 + Math.sin(t * 2.6) * 0.016;
    P.body.rotation.z = 0.018 * Math.sin(t * 1.3);
    const glance = Math.pow(Math.max(0, Math.cos(t * 0.85 - 3.8)), 6);
    P.neck.rotation.z = 0.036 * Math.sin(t * 1.35) - glance * 0.075;
    P.neck.rotation.y = -0.35 * glance;
    P.lampArm.position.y = 0.586 + 0.067 * glance;
    P.lampArm.position.x = -0.472 - 0.046 * glance;
    P.wpn.setEnabled(false);
    if (P.offhand) P.offhand.setEnabled(false);
    P.lampArm.rotation.z = -0.34 + 0.12 * Math.sin(t * 1.8);
    P.light.position.set(P.x + 0.6, 0.48, P.z - 0.4);
    P.light.intensity = 1.7 + 0.12 * Math.sin(t * 7);
    if (Math.random() < dt * 12) G.fx.spawn(P.x + Math.random() * 6 - 2, 0.06, P.z + Math.random() * 3,
      0.1, 0.3 + Math.random() * 0.5, 0, 3, 0.065, 0, G.hex('#ffce69'), 0, 0);
  }

  function simulate(dt, realDt, L) {
    const P = G.player, I = G.input;
    if (g.state === 'run') { g.runStats.time += dt; G.save.stats.playTime; }
    if (g.state === 'dying') {
      g.deathT -= realDt;
      G.enemies.update(dt, L); G.combat.update(dt, L); G.buddy.update(dt, L);
      if (g.deathT <= 0) endRun(false);
      return;
    }
    G.world.buildFlow(L, P.x, P.z);
    P.update(dt, L, I, camera);
    G.buddy.update(dt, L);
    if (g.state === 'run') {
      // rooms
      const rid = G.world.roomAt(L, P.x, P.z);
      if (rid >= 0) {
        const room = L.rooms[rid];
        if (!room.visited) { room.visited = true; for (const k of room.links) L.rooms[k].seen = true; }
        room.seen = true;
      }
      const deep = G.world.deepInRoom(L, P.x, P.z, 1);
      if (deep >= 0 && !g.activeRoom) {
        const room = L.rooms[deep];
        if (!room.cleared && !room.active) {
          if (room.type === 'boss') { if (G.world.deepInRoom(L, P.x, P.z, 3) >= 0) enterBossRoom(room); }
          else activateRoom(room);
        }
      }
      if (g.bossDelay > 0) {
        g.bossDelay -= dt;
        if (g.bossDelay <= 0) {
          const room = g.bossRoom;
          const bx = G.world.toWorld(room.cx + 5), bz = G.world.toWorld(room.cy);
          const b = G.enemies.spawnBoss(L.biome.boss, bx, bz);
          G.ui.setBoss(b);
          G.emit('bossSpawned', { boss: b });
          g.updateMusic();
          G.audio.targetIntensity = 1;
          refreshShadowCasters();
        }
      }
      if (g.activeRoom && g.activeRoom.type !== 'boss') updateRoom(g.activeRoom, dt);
      G.enemies.update(dt, L);
      G.combat.update(dt, L);
      if (g.clearMagnetT > 0) { g.clearMagnetT -= dt; if (g.clearMagnetT <= 0) g.roomCleared = false; }
      objective(L);
    }
    // interactables
    let best = null, bestD = 1e9;
    for (const it of g.interact) {
      it.t += dt;
      if (it.update) it.update(it, dt);
      if (it.used || it.noUse || it.dead) continue;
      const d = G.dist(P.x, P.z, it.x, it.z);
      if (d < it.r && d < bestD) { best = it; bestD = d; }
    }
    g.nearInteract = P.alive ? best : null;
    if (best && I.hit('interact') && !g.transitioning) { G.audio.play('ui'); best.use(best); }
    // ambient motes
    ambient(dt, L);
    // audio intensity
    G.audio.intensity = G.damp(G.audio.intensity || 0, G.audio.targetIntensity || 0, 1.5, dt);
  }

  function objective(L) {
    let t;
    if (L.isBoss) {
      const b = G.enemies.boss;
      t = b && b.alive ? '击败 ' + b.def.name : g.portal ? '穿过传送门' : '向前走，区域之主在等你';
    } else if (g.activeRoom) {
      const left = G.enemies.aliveCount() + g.activeRoom.waves.slice(g.activeRoom.waveIdx).reduce((a, w) => a + w.length, 0);
      t = '净化房间 · 剩余 ' + left;
    } else if (g.portal) t = '传送门已开启';
    else {
      const total = L.rooms.filter((r) => r.waves !== undefined && (r.type === 'combat' || r.type === 'elite' || r.type === 'exit')).length;
      const done = L.rooms.filter((r) => r.cleared && (r.type === 'combat' || r.type === 'elite' || r.type === 'exit')).length;
      t = `找到出口 · 已净化 ${done} / ${total}`;
    }
    G.ui.setObjective(t);
  }

  function ambient(dt, L) {
    const B = L.biome, P = G.player;
    const n = dt * 16 * G.fx.quality;
    const col = G.hex(B.moteColor);
    for (let k = 0; k < n + (Math.random() < n % 1 ? 1 : 0); k++) {
      const x = P.x + (Math.random() - 0.5) * 44, z = P.z + (Math.random() - 0.3) * 36;
      if (B.motes === 'down') G.fx.spawn(x, 9 + Math.random() * 4, z, (Math.random() - 0.5) * 0.6, -1.4, (Math.random() - 0.5) * 0.6, 6, 0.16, 0.12, col.scale(0.7), 0, 0);
      else G.fx.spawn(x, -2 + Math.random() * 3, z, (Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4, 5, 0.14, 0.02, col.scale(0.6), 0, 0);
    }
  }

  // camera presets: pitch (degrees down from horizontal) and distance from Bubu
  const VIEWS = { low: { pitch: 36, dist: 12 }, mid: { pitch: 46, dist: 14 }, high: { pitch: 58, dist: 18 } };
  g.VIEWS = VIEWS;
  let camZoom = 1;
  function camOffset(z) {
    const v = VIEWS[(G.save.settings.view) || 'mid'] || VIEWS.mid;
    const a = v.pitch * Math.PI / 180, d = v.dist * z;
    return { y: Math.sin(a) * d, back: Math.cos(a) * d };
  }
  function snapCamera() {
    const P = G.player;
    camZoom = g.zoom * (g.state === 'camp' ? 0.85 : 1);
    camTarget.set(P.x, 0.9, P.z + 0.8);
    const o = camOffset(camZoom);
    camPos.set(camTarget.x, camTarget.y + o.y, camTarget.z - o.back);
    camera.position.copyFrom(camPos);
    camera.setTarget(camTarget);
  }
  const tmpT = new V3();
  function updateCamera(dt, paused) {
    const P = G.player, F = G.fx;
    // a very small, slow lean toward the aim point (so the view never swims with the mouse)
    const ax = G.clamp((P.aimX - P.x) * 0.06, -1.2, 1.2), az = G.clamp((P.aimZ - P.z) * 0.06, -1, 1);
    const lx = P.alive ? G.polish.lookX + G.clamp((P.vx || 0) * 0.06, -0.6, 0.6) : 0, lz = P.alive ? G.polish.lookZ + G.clamp((P.vz || 0) * 0.05, -0.5, 0.5) : 0;
    const tx = P.x + (P.alive ? ax : 0) + lx, tz = P.z + 0.8 + (P.alive ? az : 0) + lz;
    const k = 1 - Math.exp(-4.2 * dt);
    camTarget.x += (tx - camTarget.x) * k; camTarget.z += (tz - camTarget.z) * k; camTarget.y = 0.9;
    const zt = g.zoom * (g.state === 'camp' ? 0.85 : 1);
    camZoom += (zt - camZoom) * (1 - Math.exp(-6 * dt));
    const o = camOffset(camZoom);
    camPos.set(camTarget.x, camTarget.y + o.y, camTarget.z - o.back);
    camera.position.copyFrom(camPos);
    if (!paused) F.moveCamera(camera.position,dt,1.55);
    tmpT.copyFrom(camTarget);
    camera.setTarget(tmpT);
    // keep the shadow frustum around the player
    sun.position.set(camTarget.x - sun.direction.x * 60, camTarget.y - sun.direction.y * 60, camTarget.z - sun.direction.z * 60);
  }

  // ================================================================ debug / test hooks
  g.debug = {
    killAll() { for (const e of G.enemies.list.slice()) if (e.alive) G.enemies.kill(e, { src: 'debug' }); },
    roomCenter(id) { const L = G.world.level, r = L.rooms[id]; return G.world.freeSpot(L, G.world.toWorld(r.cx), G.world.toWorld(r.cy), id); },
    teleport(x, z) { const P = G.player; P.x = x; P.z = z; P.kx = P.kz = 0; },
    nextFloor() { loadFloor(g.floor + 1); },
    loadFloor,
  };
})();
