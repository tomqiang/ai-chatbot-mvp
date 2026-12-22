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
    if (G.TEST || A.ready) return;
    A.ready = true;
    const icons = await fetchJson('icons.json');
    if (icons) A.icons = icons;
    const models = await fetchJson('models.json');
    if (models) A.models = models;
    const sfxPack = await fetchJson('sfx.json');
    if (sfxPack && G.audio.ctx) {
      for (const name in sfxPack) {
        try {
          const bin = atob(sfxPack[name]);
          const buf = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
          A.sfx[name] = await G.audio.ctx.decodeAudioData(buf.buffer);
        } catch (e) { /* skip bad sample */ }
      }
    }
  };
  // GLB subset (KayKit Adventurers NPCs + Kenney props), pastel-tinted, placed in region 2 / camp.
  A.spawned = false;
  A.spawnModel = async function (key, x, z, scale, rotY) {
    const b64 = A.models[key];
    if (!b64 || !window.BABYLON || !BABYLON.ImportMeshAsync || !G.scene) return null;
    try {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const res = await BABYLON.ImportMeshAsync(bytes, G.scene, { pluginExtension: '.glb' });
      const root = new BABYLON.TransformNode('nxmodel_' + key, G.scene);
      root.position.set(x, 0, z); root.rotation.y = rotY || 0; root.scaling.setAll(scale || 1);
      for (const m of res.meshes) {
        if (!m.parent) m.parent = root;
        m.isPickable = false;
        if (m.material && m.material.emissiveColor && m.material.diffuseColor) {
          m.material = m.material.clone(m.material.name + '_nx');
          m.material.emissiveColor = m.material.diffuseColor.scale(0.45);
        }
      }
      // idle animation if the GLB carries one
      if (res.animationGroups && res.animationGroups.length) {
        const idle = res.animationGroups.find((g) => /idle/i.test(g.name)) || res.animationGroups[0];
        idle.start(true);
      }
      return root;
    } catch (e) { return null; }
  };
  A.placeProps = async function () {
    if (A.spawned || !A.models.npc_knight || !G.world.level || !G.souls.active) return;
    A.spawned = true;
    const L = G.world.level, tw = (t) => G.world.toWorld(t);
    const at = (room, dx, dy) => { const r = L.rooms[room]; return r ? [tw(r.cx + dx), tw(r.cy + dy)] : null; };
    const jobs = [
      ['npc_mage', at(0, -3.2, -3.5), 1.0, 0.6],      // 铁匠老炉旁的学徒法师
      ['npc_rogue', at(12, 3.2, -3), 1.0, -0.6],       // 游商阿雾的护卫
      ['npc_knight', at(16, -4, -3), 1.05, 0.4],       // 钟塔前庭的守望骑士像
      ['coffin', at(15, -5, 3), 1.4, 0.5],
      ['crypt', at(15, 5, 3.5), 1.6, -0.4],
      ['candles', at(17, -4.5, -4.5), 1.6, 0],
      ['altar', at(11, 0, -4), 1.5, 0],
      ['banner', at(16, 4.5, -4), 1.4, 0],
      ['gate', at(20, 0, -4.5), 1.3, 0],
      ['rocks', at(13, -5, 4), 1.2, 1.1],
      ['cart', at(12, -5, 3.5), 1.2, 0.8],
      ['fence', at(14, 5, -4), 1.4, 0.3],
      ['kenney_ghost', at(18, 4, 3), 1.1, -0.8],
      ['monster_ghost', at(13, 5, -4), 1.0, -0.5],
      ['monster_demon', at(17, 4.5, -4.5), 1.1, -0.6],
      ['monster_mushroom', at(14, -5, 4), 1.0, 0.7],
    ];
    for (const [key, pos, scale, rot] of jobs) if (pos) A.spawnModel(key, pos[0], pos[1], scale, rot);
  };
  G.on('gesture', () => { A.load(); A.startAmbient(); });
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
    }
  };
})();
