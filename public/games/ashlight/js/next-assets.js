// 烬灯 ASHLIGHT — expansion asset pack loader: icons (game-icons.net CC BY), ambient loop
// (OpenGameArt Dark Cavern Ambient CC0, re-encoded), sampled SFX and GLB models when present.
// Everything is optional: missing packs leave the procedural look/sound untouched.
(function () {
  const G = window.G;
  const N = G.next;
  const A = (N.assets = { icons: {}, models: {}, ready: false });
  const base = 'assets/next/';

  async function fetchJson(name) {
    try {
      const r = await fetch(base + name);
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { return null; }
  }
  A.icon = function (key, size) {
    const it = A.icons[key];
    if (!it) return '';
    return '<span class="nxicon" title="' + it.file + ' by ' + it.author + ' (CC BY 3.0)" style="display:inline-block;width:' + (size || 20) + 'px;height:' + (size || 20) + 'px;vertical-align:-4px">' + it.svg + '</span>';
  };

  // ambient loop through the existing WebAudio context, low under the generative music
  let ambientSrc = null, ambientGain = null;
  A.startAmbient = async function () {
    if (ambientSrc || !G.audio.ctx) return;
    const pack = await fetchJson('ambient.json');
    if (!pack || !pack.dark_cavern) return;
    try {
      const bin = atob(pack.dark_cavern);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const audioBuf = await G.audio.ctx.decodeAudioData(buf.buffer);
      ambientGain = G.audio.ctx.createGain();
      ambientGain.gain.value = 0;
      ambientGain.connect(G.audio.ctx.destination);
      ambientSrc = G.audio.ctx.createBufferSource();
      ambientSrc.buffer = audioBuf; ambientSrc.loop = true;
      ambientSrc.connect(ambientGain); ambientSrc.start();
    } catch (e) { /* ambient is decoration */ }
  };
  A.setAmbient = function (level) {
    if (!ambientGain || !G.audio.ctx) return;
    ambientGain.gain.setTargetAtTime(level, G.audio.ctx.currentTime, 1.2);
  };

  // sampled SFX (Kenney CC0 subset) layered over the synth
  A.sfx = {};
  A.playSample = function (name, vol) {
    const buf = A.sfx[name];
    if (!buf || !G.audio.ctx) return false;
    try {
      const src = G.audio.ctx.createBufferSource();
      src.buffer = buf;
      const g = G.audio.ctx.createGain(); g.gain.value = vol || 0.5;
      src.connect(g); g.connect(G.audio.ctx.destination); src.start();
      return true;
    } catch (e) { return false; }
  };

  A.load = async function () {
    if (G.TEST) return;
    if (!A.ready) {
      A.ready = true;
      const icons = await fetchJson('icons.json');
      if (icons) A.icons = icons;
      const models = await fetchJson('models.json');
      if (models) A.models = models;
    }
    // sampled SFX need the audio context, which only exists after the first gesture's
    // audio.init — retry on later gestures instead of giving up for the whole session
    if (!A._sfxDone && G.audio.ctx) {
      A._sfxDone = true;
      const sfxPack = await fetchJson('sfx.json');
      if (sfxPack) {
        for (const name in sfxPack) {
          try {
            const bin = atob(sfxPack[name]);
            const buf = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
            A.sfx[name] = await G.audio.ctx.decodeAudioData(buf.buffer);
          } catch (e) { /* skip bad sample */ }
        }
      }
    }
  };
  // GLB subset (KayKit Adventurers NPCs + Kenney props + Quaternius monsters), pastel-tinted.
  // Scale/rotY from the round-2 GLB audit (bind-pose bounding boxes vs TILE=2, hero 1.76):
  // NPCs/monsters were 1.4-2x too tall, Kenney props (1-unit grid) a size too small, and
  // plane props (banner/gate/fence) showed edge-on. rotY follows the foes facing convention
  // (0 = facing +z, toward the room centre) after the loader-mirror correction in spawnModel.
  A.spawned = false;
  A.roots = [];
  A.disposeProps = function () {
    for (const e of A.roots) {
      for (const g of e.groups || []) { try { g.stop(); g.dispose(); } catch (err) {} }
      if (e.borrowed) { try { e.borrowed.stop(); e.borrowed.dispose(); } catch (err) {} }
      try { e.root.dispose(false, false); } catch (err) {}
    }
    A.roots = []; A.spawned = false;
  };
  A.spawnModel = async function (key, x, z, scale, rotY) {
    const b64 = A.models[key];
    if (!b64 || !window.BABYLON || !BABYLON.ImportMeshAsync || !G.scene) return null;
    try {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const res = await BABYLON.ImportMeshAsync(bytes, G.scene, { pluginExtension: '.glb' });
      const root = new BABYLON.TransformNode('nxmodel_' + key, G.scene);
      // glTF fronts face +z; Babylon's loader mirrors z, so without the +PI the model faces
      // -z (same correction rig.js applies to skeletons)
      root.position.set(x, 0, z); root.rotation.y = (rotY || 0) + Math.PI; root.scaling.setAll(scale || 1);
      const nodes = new Map();
      for (const m of res.meshes) {
        if (!m.parent) m.parent = root;
        m.isPickable = false;
        if (m.getTotalVertices && m.getTotalVertices() > 0) {
          m.receiveShadows = true;
          if (G.renderer && G.renderer.shadow) G.renderer.shadow.addShadowCaster(m);
        }
        if (m.material && m.material.emissiveColor && m.material.diffuseColor) {
          m.material = m.material.clone(m.material.name + '_nx');
          m.material.emissiveColor = m.material.diffuseColor.scale(0.45);
        }
      }
      for (const n of root.getDescendants(false)) nodes.set(n.name, n);
      const entry = { key, root, groups: res.animationGroups || [], meshes: res.meshes, nodes, x, z };
      // idle animation if the GLB carries one
      if (entry.groups.length) {
        const idle = entry.groups.find((g) => /idle/i.test(g.name)) || entry.groups[0];
        idle.start(true);
        entry.playing = idle;
      } else if (/^npc_/.test(key) && G.rig && G.rig.lib && G.rig.lib.Idle) {
        // Adventurers GLBs carry no animation (T-pose statues); they share Rig_Medium with
        // the skeletons, so borrow the skeleton Idle clip by bone name like rig.make does
        const g = G.rig.lib.Idle.clone(key + '_idle', (t) => nodes.get(t.name) || null);
        g.targetedAnimations.slice().forEach((ta) => { if (!ta.target) g.removeTargetedAnimation(ta.animation); });
        g.enableBlending = true; g.blendingSpeed = 0.14;
        g.start(true);
        entry.borrowed = g; entry.playing = g;
      } else {
        // static prop: freeze matrices so it costs no per-frame transform work
        root.computeWorldMatrix(true);
        for (const m of res.meshes) if (m.freezeWorldMatrix) m.freezeWorldMatrix();
      }
      A.roots.push(entry);
      return entry;
    } catch (e) { return null; }
  };
  A.placeProps = async function () {
    if (A.spawned || !A.models.npc_knight || !G.world.level || !G.souls.active) return;
    A.spawned = true;
    const L = G.world.level, tw = (t) => G.world.toWorld(t);
    const at = (room, dx, dy) => { const r = L.rooms[room]; return r ? [tw(r.cx + dx), tw(r.cy + dy)] : null; };
    const jobs = [
      ['npc_mage', at(0, -3.2, -3.5), 0.68, 0.74],      // 铁匠老炉旁的学徒法师
      ['npc_rogue', at(12, 3.2, -3), 0.8, -0.82],       // 游商阿雾的护卫
      ['npc_knight', at(16, -4, -3), 0.72, 0.93],       // 钟塔前庭的守望骑士
      ['coffin', at(15, -5, 3), 2.2, 0.5],
      ['crypt', at(15, 5, 3.5), 2.0, -0.4],
      ['candles', at(17, -4.5, -4.5), 2.5, 0],
      ['altar', at(11, 0, -4), 1.8, 0],
      ['banner', at(16, 4.5, -4), 1.2, 1.57],
      ['gate', at(20, 0, -4.5), 3.2, 1.57],
      ['rocks', at(13, -5, 4), 1.2, 1.1],
      ['cart', at(12, -5, 3.5), 1.6, 0.8],
      ['fence', at(14, 5, -4.46), 2.0, 1.57],           // dy compensates the off-centre origin
      ['kenney_ghost', at(18, 4, 3), 2.4, -2.21],
      ['monster_ghost', at(13, 5, -4), 0.58, -0.9],
      ['monster_demon', at(17, 4.5, -4.5), 0.68, -0.79],
      ['monster_mushroom', at(14, -5, 4), 0.55, 2.25],
      ['bridge_stone', at(20, -3, 2), 1.92, 0],
      ['bridge_stone', at(20, 3, 2), 1.92, 0.4],
    ];
    // stagger imports a few per frame instead of one 18-model hitch
    let i = 0;
    const step = () => {
      for (let n = 0; n < 3 && i < jobs.length; n++, i++) {
        const [key, pos, scale, rot] = jobs[i];
        if (pos) A.spawnModel(key, pos[0], pos[1], scale, rot);
      }
      if (i < jobs.length) setTimeout(step, 50);
    };
    step();
  };
  G.on('gesture', () => { A.load(); A.startAmbient(); });
  // the level (and its meshes) is rebuilt on every souls entry: props must respawn with it
  const _start = G.souls.start;
  G.souls.start = function (newGame, trialPhase, owl) {
    A.disposeProps();
    _start(newGame, trialPhase, owl);
    A.load();
  };
  G.on('parry', () => A.playSample('impactMetal_heavy_000', 0.5));
  G.on('foeKilled', () => A.playSample('impactPunch_heavy_000', 0.35));
  G.on('roomCleared', () => A.playSample('confirm_001', 0.5));
  G.on('relicPicked', () => A.playSample('handleCoins', 0.45));

  // ambient follows darkness / region 2
  const _tick = N.tick;
  N.tick = function (dt, L) {
    _tick(dt, L);
    N._ambT = (N._ambT || 0) + dt;
    if (N._ambT > 1) {
      N._ambT = 0;
      const rid = L ? G.world.roomAt(L, G.hero.x, G.hero.z) : -1;
      A.setAmbient(G.souls.active && rid >= 12 ? 0.16 : G.souls.active ? 0.05 : 0);
      A.placeProps();
      for (const e of A.roots) {
        if (!e.playing) continue;
        const near = Math.hypot(G.hero.x - e.x, G.hero.z - e.z) < 42;
        if (near && e._paused) { e.playing.play(); e._paused = false; }
        else if (!near && !e._paused) { e.playing.pause(); e._paused = true; }
      }
    }
  };
})();
