// 烬灯 ASHLIGHT — souls mode: the 灯火墓园 level, bonfires, shortcut gate, fog gate and boss, dropped embers,
// levelling, third-person camera, HUD and the death screen. Uses game.js internals through G.game._.
(function () {
  const G = window.G;
  const V3 = BABYLON.Vector3;
  const SO = (G.souls = { active: false, hoverLook: true }); // hoverLook: drag-to-look allowed unless a control scheme turns it off
  const g = () => G.game;
  const H = () => G.hero;
  const W = () => G.world;
  const tw = (t) => G.world.toWorld(t);

  // ---------------------------------------------------------------- what lives where
  // [room, type, dx, dy (tiles from the room's centre), ambush]
  const SPAWNS = [
    [1, 'minion', 0, 1, 1], [1, 'minion', 4, -3, 0],
    [2, 'warrior', 1, 0, 0], [2, 'minion', -4, 4, 0], [2, 'minion', 4, -4, 1],
    [3, 'rogue', 4, 3, 0], [3, 'rogue', -4, 3, 0], [3, 'minion', 0, -1, 1],
    [5, 'mage', 0, 3, 0], [5, 'minion', -3, -1, 1], [5, 'minion', 3, -1, 1],
    [6, 'warrior', 0, 3, 0], [6, 'warrior', -4, -3, 0], [6, 'mage', 2, -6, 0], [6, 'minion', -5, 5, 1], [6, 'minion', 5, -2, 1],
    [7, 'warrior', 0, 0, 0],
    [9, 'rogue', 0, 2, 0],
    // 熔火回廊 / 余烬祭坛: the new enemy kinds mixed with the old guard.
    // The 6th field marks an elite (tougher, triple embers): the brute holding the altar.
    [10, 'exploder', -3, 3, 1], [10, 'assassin', 4, -2, 0], [10, 'minion', -1, -4, 0], [10, 'mage', 5, 3, 0],
    [11, 'brute', 3, 0, 0, 1], [11, 'assassin', -3, 3, 1], [11, 'exploder', -4, -3, 0],
  ];
  // Until a foe kind exists in foes.js, stand a close cousin in its place rather than crash the level.
  const SPAWN_FALLBACK = { brute: 'warrior', assassin: 'rogue', exploder: 'minion' };
  const ITEMS = [
    { id: 'note', room: 1, dx: -5, dy: -4, name: '一二的小纸条', text: '「布布加油！打不过就翻滚，翻滚的时候不会受伤哦。」纸条边上画了一只举着小旗子的布布。' },
    { id: 'shard', room: 5, dx: 0, dy: -3, name: '原素瓶碎片', text: '原素瓶上限 +1。碎片还带着上一任守灯人掌心的温度，拼回去时瓶身轻轻响了一声。' },
    { id: 'bag', room: 7, dx: 3, dy: 2, name: '一袋余烬', text: '获得 400 余烬。袋口系着一根褪色的红绳，不知道是谁在雾门前留下的盘缠。' },
    { id: 'ring', room: 9, dx: 0, dy: -2, name: '灯芯戒指', text: '攻击力 +15%。戒面是一小截永不熄灭的灯芯，挥剑时会在空中拖出细细的火线。' },
    { id: 'note2', room: 4, dx: 3, dy: -3, name: '一二的第二张纸条', text: '「前面的骷髅王很凶。看到它武器闪光，就是要打过来了！」下面还补了一行小字：「广场西边有条熔火回廊，尽头是祭坛，累了就去那里烤烤火。」' },
    { id: 'note3', room: 10, dx: -5, dy: -3, name: '一二的第三张纸条', text: '「熔火回廊的骷髅会自爆，看到它肚子发红就快跑！祭坛的大块头守着一颗熔火之心，打不过就先点篝火。祭坛南边有桥，能绕回侧室哦。」' },
    { id: 'emberheart', room: 11, dx: -4, dy: 0, name: '熔火之心', text: '原素瓶上限 +1。祭坛之火的心脏，握在掌心像握着一小颗太阳——布布把它嵌进瓶底，瓶子从此多装一口。' },
  ];
  const BONFIRES = [{ room: 0, name: '灯火营地' }, { room: 4, name: '钟楼篝火' },
    { room: 11, name: '余烬祭坛篝火' }, { room: 8, name: '守灯人之庭', afterBoss: true }];

  // ---------------------------------------------------------------- save
  function fresh() { return { v: 1, bonfire: 0, lit: [0], gate: false, items: [], bossDead: false, souls: 0, lv: { vit: 0, end: 0, str: 0 }, drop: null, flasksMax: 3, deaths: 0, kills: 0, time: 0, seen: [0] }; }
  SO.data = function () {
    if (SO.trial) return SO.trial;
    const d = G.save.data;
    // A record from another version (or a hand-edited one) is migrated/cleaned
    // field by field by save.js, never silently replaced with a fresh game.
    if (!d.souls || d.souls.v !== 1 || !Array.isArray(d.souls.lit) || !Array.isArray(d.souls.items))
      d.souls = G.save.cleanSouls ? G.save.cleanSouls(d.souls) : fresh();
    return d.souls;
  };
  SO.hasSave = function () { const d = G.save.data.souls; return !!(d && d.v === 1 && (d.time > 5 || (Array.isArray(d.lit) && d.lit.length > 1))); };
  let saveTimer = null;
  function save() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; } if (!SO.trial) G.save.write(); }
  // Kill rewards etc. land in memory first; flush them ~2s later so a crash
  // or a closed tab right after a fight does not eat the embers.
  function saveSoon() {
    if (SO.trial || saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; if (SO.active) save(); }, 2000);
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', () => { if (SO.active) save(); });
    if (typeof document !== 'undefined' && document.addEventListener)
      document.addEventListener('visibilitychange', () => { if (document.hidden && SO.active) save(); });
  }
  // Level stats with soft caps. hero.js recomputeSouls() is linear
  // (vit +14/level, str +8%/level); past 20 points the gain halves
  // (vit +7, str +4%). Applied here, after every recompute, so the bonfire
  // menu preview and the real numbers always agree.
  const softVit = (vit) => 100 + Math.min(vit, 20) * 14 + Math.max(0, vit - 20) * 7;
  const softStr = (str) => 1 + Math.min(str, 20) * 0.08 + Math.max(0, str - 20) * 0.04;
  function applyStats() {
    const P = H(), D = SO.data();
    P.recomputeSouls();
    P.maxHp = softVit(D.lv.vit);
    P.dmgMul = softStr(D.lv.str) * (D.items.includes('ring') ? 1.15 : 1);
    if (P.stats) P.stats.maxHp = P.maxHp;
    if (P.hp > P.maxHp) P.hp = P.maxHp;
  }

  // ---------------------------------------------------------------- start
  SO.start = function (newGame, trialPhase, owl = false) {
    // A trial has its own ephemeral progression, including the death/drop state.
    // a later region can add its own boss trial (SO.TRIALS[kind]); the kind is handed over in SO.nextTrial
    const kind = trialPhase && !owl && SO.nextTrial && SO.TRIALS[SO.nextTrial] ? SO.nextTrial : null; SO.nextTrial = null;
    SO.trial = trialPhase ? Object.assign(fresh(), {trialPhase,owl,kind}) : null;
    SO.dropIt = null; SO.inBoss = false;
    const gm = g(), _ = gm._;
    G.ui.closeAll();
    if (newGame && !SO.trial) { G.save.data.souls = fresh(); G.save.write(); } // a new game hits disk at once
    const D = SO.data();
    gm.state = 'souls'; gm.inCamp = false; SO.active = true;
    gm.applyDifficulty();
    gm.floor = 1;
    gm.runStats = { time: D.time, kills: D.kills, damage: 0, embers: 0, bossKills: D.bossDead ? 1 : 0 };
    const P = H();
    P.newRun('blade');
    P.disposeModel(); P.buildModel(_.scene, 'blade');
    P.shield = null;
    const L = owl ? G.world.generateAstral() : G.world.generateSouls();
    SO.clearOcclusion(); SO.clearGuide(); _.setupLevel(L);
    G.heroCtl.dress(_.scene);
    SO.level = L;
    SO.grade();
    if (owl) {
      SO.fireKey=null; SO.flameMats=null; SO.bonfires=[]; SO.extraCasters=[]; SO.lastRoom=0;
      G.scene.fogColor=G.hex('#ab7894'); G.scene.fogDensity=0.0075;
      P.lv=D.lv; P.soulsSpawn(L.start.x,L.start.z,0);
      P.flasks=P.flasksMax=D.flasksMax;
      G.buddy.root.setEnabled(false);
    } else {
      buildInteractables(L);
      respawn(true);
    }
    G.ui.showHud(false);
    SO.hud(true);
    G.ui.setBoss(null);
    gm.updateMusic && (G.audio.ready && G.audio.setMusic(L.biome, 'explore'));
    if (SO.trial) {
      if (owl) {
        SO.inBoss=true; gm.transitioning=false;
        SO.cam.yaw=0; SO.cam.pitch=0.17; SO.cam.snap=true;
        const b=G.foes.spawn({type:'owl',x:L.center,z:L.center+5,room:0,facing:Math.PI});
        b.aggro=true; b.state='intro';
        b.hp=b.maxHp=Math.round(b.maxHp*(gm.difficultyHp || 1));
        if (trialPhase===2) { b.hp=Math.floor(b.maxHp*0.5); b.phase=2; }
        P.lock=b;
        SO.refreshShadows(); G.ui.setBoss(b);
        if (G.audio.ready) G.audio.setMusic(L.biome,'boss');
        G.audio.play('roar',1.2);
      } else if (!SO.trial.kind) enterBoss(); // other kinds are started by the region that owns the boss
      return;
    }
    if (!D.time) { if (G.TEST) SO.showControls(true); else setTimeout(() => { if (SO.active && SO.level === L && !G.ui.blocking()) SO.showControls(true); }, 600); }
    else G.ui.banner(L.rooms[D.bonfire].name, '篝火', 1.8);
  };
  // put Bubu at the last bonfire, refill him, and bring every foe back
  function respawn(first) {
    const L = SO.level, D = SO.data(), P = H();
    const bf = SO.bonfires.find((b) => b.room === D.bonfire) || SO.bonfires[0];
    const a = bf.room === 0 ? 0 : G.angTo(bf.x, bf.z, tw(L.rooms[bf.room].cx), tw(L.rooms[bf.room].cy));
    const sp = W().freeSpot(L, bf.x, bf.z - 2.2, bf.room);
    P.lv = D.lv;
    P.soulsSpawn(sp.x + (bf.room === 0 ? 1.35 : 0), sp.z, 0);
    P.flasks = P.flasksMax = D.flasksMax;
    applyStats(); P.hp = P.maxHp; P.st = P.maxSt;
    SO.cam.yaw = 0; SO.cam.pitch = 0.155; SO.cam.snap = true;
    resetFoes();
    placeBuddy(bf);
    SO.lastRoom = -1;
    if (D.bossDead && SO.bossRoom) W().setLocked(L, SO.bossRoom, false);
  }
  function placeBuddy(bf) {
    const B = G.buddy;
    if (!B || !B.root) return;
    B.campSpot = { x: bf.x + 4.12, z: bf.z + 0.25 };
    B.place(B.campSpot.x, B.campSpot.z);
  }
  function resetFoes() {
    const L = SO.level, D = SO.data();
    if (G.next && G.next.endBossRush) G.next.endBossRush(); // resting or respawning ends a running rush
    G.foes.clear();
    const mul = g().difficultyHp || 1;
    for (const [rid, type0, dx, dy, ambush, elite] of SPAWNS) {
      const type = G.foes.DEFS[type0] ? type0 : (SPAWN_FALLBACK[type0] || 'minion');
      const r = L.rooms[rid];
      const sp = W().freeSpot(L, tw(r.cx + dx), tw(r.cy + dy), rid);
      const back = r.links.length ? L.rooms[Math.min(...r.links)] : r;
      const f = G.foes.spawn({ type, x: sp.x, z: sp.z, facing: G.angTo(sp.x, sp.z, tw(back.cx), tw(back.cy)), room: rid, ambush: !!ambush });
      f.hp = f.maxHp = Math.round(f.maxHp * mul * (elite ? 1.8 : 1));
      if (elite) { f.elite = true; f.poise = Math.round(f.poise * 1.6); }
    }
    SO.refreshShadows();
  }
  SO.refreshShadows = function () {
    g()._.refreshShadowCasters();
    const sh = G.renderer.shadow;
    if (!sh) return;
    const list = sh.getShadowMap().renderList;
    for (const f of G.foes.list) for (const m of f.inst.meshes) list.push(m);
    for (const m of SO.extraCasters || []) if (!m.isDisposed()) list.push(m);
  };
  SO.safeAt = function (x, z) {
    const L = SO.level; if (!L || L.astral) return false;
    const rid = W().roomAt(L, x, z);
    return rid === 0 || rid === 4 || (rid === 11 && SO.data().lit.includes(11)) || (rid === 8 && SO.data().bossDead);
  };

  // ---------------------------------------------------------------- dusk grade (Tom's pick: B 暮色卡通)
  SO.grade = function () {
    const sc = G.scene, ip = sc.imageProcessingConfiguration;
    const hemi = sc.getLightByName('hemi'), sun = sc.getLightByName('sun');
    hemi.intensity *= 0.62; hemi.diffuse = new BABYLON.Color3(0.62, 0.66, 0.95); hemi.groundColor = new BABYLON.Color3(0.22, 0.16, 0.3);
    sun.intensity *= 0.75; sun.diffuse = G.hex(SO.level.astral ? '#ffc799' : '#acc6ff');
    sc.fogMode = BABYLON.Scene.FOGMODE_EXP2;
    sc.fogColor = G.hex('#484367'); sc.fogDensity = 0.022; sc.clearColor = new BABYLON.Color4(0.12, 0.1, 0.2, 1);
    for (const m of sc.materials) {
      if (!m.emissiveColor || /_glow$/.test(m.name) || (m.metadata && m.metadata.glow) || m.disableLighting || /^(p_|y_|e_skel|foe_|bf_|item_|drop_|gate_)/.test(m.name)) continue;
      if (m.metadata && m.metadata.duskFrom) continue;
      m.metadata = Object.assign(m.metadata || {}, { duskFrom: m.emissiveColor.clone() });
      m.emissiveColor = m.emissiveColor.scale(0.6);
    }
    ip.exposure = 1.04; ip.contrast = 1.09; ip.vignetteEnabled = true; ip.vignetteWeight = 2.15; ip.vignetteColor = new BABYLON.Color4(0.08, 0.02, 0.12, 0.7);
    if (W().barrierMat) { W().barrierMat.emissiveColor = G.hex('#ffe6b8'); W().barrierMat.alpha = 0.42; }
    G.polish.lightRef = Math.max(0.35, hemi.intensity * 0.6 + sun.intensity * 0.6);
  };
  SO.ungrade = function () {
    for (const m of G.scene.materials) if (m.metadata && m.metadata.duskFrom) { m.emissiveColor = m.metadata.duskFrom; delete m.metadata.duskFrom; }
    const ip = G.scene.imageProcessingConfiguration; ip.vignetteWeight = 2.2; ip.vignetteColor = new BABYLON.Color4(0.16, 0.06, 0.2, 0.32);
  };

  // ---------------------------------------------------------------- interactables: bonfires, items, gate, fog, dropped embers
  function M(key, o) { return G.stdMat(G.scene, key, o); }
  function buildInteractables(L) {
    const _ = g()._, D = SO.data(), sc = G.scene;
    SO.bonfires = []; SO.extraCasters = [];
    // The fourth slot belongs to the hand lantern. Share the fifth light
    // between all lit braziers and let the first interactable own its lifetime.
    const key = SO.fireKey = new BABYLON.PointLight('bfLight', new V3(0,1.38,0), sc);
    key.diffuse = G.hex('#ff923a'); key.specular = G.hex('#ffb44e').scale(.44);
    key.range = 9; key.intensity = 0;
    SO.flameMats=G.TEST ? [] : [fireMaterial(sc,false), fireMaterial(sc,true)];
    SO.bossRoom = L.rooms[8];
    for (const b of BONFIRES) {
      const r = L.rooms[b.room];
      const x = tw(r.cx), z = tw(r.cy) + (b.room === 8 ? 0 : 0);
      const bf = { room: b.room, name: b.name, x, z, afterBoss: b.afterBoss };
      SO.bonfires.push(bf);
      if (b.afterBoss && !D.bossDead) continue;
      makeBonfire(bf);
    }
    for (const it of ITEMS) if (!D.items.includes(it.id)) makeItem(L, it);
    makeGate(L);
    makeFog(L);
    if (D.drop) makeDrop(D.drop);
  }
  // Object-space heat gradient follows the animated tongues. Share the
  // two programs and their glow colours across all fires in this level.
  function fireMaterial(scene,outer) {
    const mat=new BABYLON.ShaderMaterial('bfHeat_glow',scene,{
      vertexSource:`
        precision highp float;
        attribute vec3 position, normal;
        uniform mat4 worldViewProjection, worldView;
        varying vec2 heat;
        void main() {
          vec3 n=normalize(mat3(worldView)*normal);
          heat=vec2(position.y+.5,abs(n.z));
          gl_Position=worldViewProjection*vec4(position,1.);
        }`,
      fragmentSource:`
        precision highp float;
        varying vec2 heat;
        uniform float outer;
        void main(){
          float h=clamp(heat.x,0.,1.);
          float core=(.51+.49*heat.y)*(1.-smoothstep(.1,1.12,h));
          float t=clamp(core+.34-.53*outer,0.,1.);
          vec3 c=mix(vec3(1.,.21,.047),vec3(1.,.64,.056),smoothstep(.0,.62,t));
          c=mix(c,vec3(1.,.982,.69),smoothstep(.58,1.,t));
          gl_FragColor=vec4(c*vec3(.97,.81,.66),1.);
        }`,
    },{attributes:['position','normal'],uniforms:['worldViewProjection','worldView','outer']});
    mat.setFloat('outer',outer ? 1 : 0);
    mat.emissiveColor=G.hex(outer ? '#e05312' : '#ffab37');
    return mat;
  }
  function makeBonfire(bf) {
    const _ = g()._, sc = G.scene, D = SO.data();
    const stone = M('bf_stone', { diffuse: G.hex('#5a5360'), emissive: G.hex('#201728'), specular: new BABYLON.Color3(0.05, 0.05, 0.05) });
    const iron = M('bf_iron', { diffuse: G.hex('#3a3236'), emissive: G.hex('#2a2024'), specular: new BABYLON.Color3(0.3, 0.25, 0.2) });
    const meshes = [];
    const MB = BABYLON.MeshBuilder;
    const put = (m, mat, x,y,z) => {
      m.position.set(bf.x+x,y,bf.z+z); m.material = mat; m.isPickable = false;
      meshes.push(m); return m;
    };
    const brass = M('bf_brass', { diffuse: G.hex('#c08344'), specular: G.hex('#f1b97a') });
    const base = put(MB.CreateCylinder('bfBase',{ diameterTop:1.58,diameterBottom:1.92,height:0.26,tessellation:12 },sc),iron,0,0.14,0);
    const rim = put(MB.CreateTorus('bfRim',{diameter:1.55,thickness:0.065,tessellation:36},sc),brass,0,0.29,0);
    const blocks = [];
    for (let k=0;k<12;k++) {
      const a=k*Math.PI/6;
      const rock=MB.CreateBox('bfStone',{width:0.42,height:0.24+(k%3)*0.045,depth:0.28},sc);
      rock.position.set(Math.sin(a)*0.85,0.23,Math.cos(a)*0.85); rock.rotation.y=a;
      blocks.push(rock);
    }
    put(BABYLON.Mesh.MergeMeshes(blocks,true),stone,0,0,0);
    const bowl = put(MB.CreateCylinder('bfBowl',{diameterTop:1.25,diameterBottom:0.65,height:0.39,tessellation:10},sc),iron,0,0.49,0);
    put(MB.CreateTorus('bfCrown',{diameter:1.23,thickness:0.085,tessellation:32},sc),brass,0,0.69,0);
    // A narrow cast shadow and brass bands break up the base silhouette.
    put(MB.CreateTorus('bfBand',{diameter:.83,thickness:.042,tessellation:32},sc),brass,0,.4,0);
    put(MB.CreateTorus('bfFoot',{diameter:1.47,thickness:.084,tessellation:32},sc),iron,0,.31,0);
    const hot = SO.flameMats[0] || G.glowMat(sc,'bf_flame',G.hex('#ff9b30'),1.27);
    const red = G.glowMat(sc,'bf_coals',G.hex('#ff551c'),.95);
    const flame = put(MB.CreateSphere('bfEmber',{diameter:1.12,segments:12},sc),red,0,0.66,0);
    flame.scaling.y=0.32;
    const tongues = [];
    for (let k=0;k<9;k++) {
      const a=k*2.4, r=k===0 ? 0 : k<4 ? 0.2 : 0.396;
      // The cross-section swells above the coals and curls at the tip.
      const path = Array.from({length:11},(_,j) => {
        const t=j/10;
        return new V3((0.12*Math.sin(t*6+k)+0.1)*t*t,t-0.5,0.08*t*t*Math.cos(t*5));
      });
      const m=put(MB.CreateTube('bfFlame',{path, tessellation:9, radiusFunction: j => {
        const t=j/10;
        return (k===0 ? 0.33 : 0.206)*(1-t)*(0.94+0.42*Math.sin(t*6));
      }},sc),
        k<4 ? hot : SO.flameMats[1] || red,Math.sin(a)*r,1,Math.cos(a)*r);
      m.rotation.y=a; tongues.push(m);
    }
    bf.flame = flame;
    const spark = G.hex('#ffb45c'), gold = G.hex('#ffdf94');
    let emission = 0;
    const it = _.addInteract({
      kind: 'bonfire', x: bf.x, z: bf.z, r: 2.6, h: 2.5, shadowR: 1.0, meshes, extra: bf === SO.bonfires[0] ? [SO.fireKey,...SO.flameMats] : [], persistent: true,
      get label() { return SO.data().lit.includes(bf.room) ? '在篝火旁休息' : '点燃篝火'; },
      update: (it, dt) => {
        const lit = SO.data().lit.includes(bf.room);
        flame.setEnabled(lit);
        if (G.polish.hearth === bf) {
          const t = it.t, key = SO.fireKey;
          key.position.set(bf.x+.09*Math.sin(5*t),1.32+.06*Math.cos(8*t),bf.z+.06*Math.cos(6*t));
          key.intensity = (1.45+.12*Math.sin(7*t)+.08*Math.sin(13.1*t)+.045*Math.sin(22*t))*bf.fade;
        }
        for (let k=0;k<tongues.length;k++) {
          const m = tongues[k], a=it.t*6.3+k*2.4;
          m.setEnabled(lit);
          m.scaling.y=(k===0 ? 1.25 : k<4 ? 0.94 : 0.58) + 0.19*Math.sin(a) + 0.13*Math.sin(2.2*a);
          m.position.y=0.64+m.scaling.y*0.5;
          m.rotation.z=0.28*Math.sin(a); m.rotation.x=0.23*Math.cos(a*0.74);
        }
        if (lit && G.dist2(bf.x,bf.z,H().x,H().z)<900) {
          emission += dt * 27 * G.fx.quality;
          while (emission >= 1) {
            emission--;
            const u = Math.random(), a = Math.random()*6.283;
            G.fx.spawn(bf.x+.34*Math.cos(a),.84+u*.59,bf.z+.34*Math.sin(a),
              .19+.32*Math.cos(a),1.1+u*1.56,.28*Math.sin(a),.78+u*1.28,.054+.088*u,0,
              u>.76 ? gold : spark,.34,.36);
          }
        }
      },
      use: () => useBonfire(bf),
    });
    bf.it = it;
    SO.extraCasters.push(base, rim, bowl);
  }
  function useBonfire(bf) {
    const D = SO.data();
    if (!D.lit.includes(bf.room)) {
      D.lit.push(bf.room); D.bonfire = bf.room; save();
      G.fx.burst(bf.x, 2.5, bf.z, G.hex('#ffb35a'), { n: 60, speed: 6, up: 2, life: 1.2, size: 0.45, grav: -1 });
      G.fx.ring(bf.x, bf.z, 0.5, 5, 0.8, G.hex('#ffcf7a'), 1);
      G.audio.play('relic');
      SO.bigText('灯火已点燃', 'lit');
      rest(bf); // lighting a bonfire is also resting at it: heal, refill, open the menu
      return;
    }
    rest(bf);
  }
  function rest(bf) {
    const D = SO.data(), P = H();
    D.bonfire = bf.room;
    G.input.unlock && G.input.unlock();
    // resting: refill, foes come back
    respawnKeepPos(bf);
    save();
    G.audio.play('heal');
    SO.openBonfire(bf);
  }
  function respawnKeepPos(bf) {
    const P = H(), D = SO.data();
    applyStats();
    P.hp = P.maxHp; P.st = P.maxSt; P.flasks = P.flasksMax = D.flasksMax;
    resetFoes(); placeBuddy(bf);
    G.fx.ring(P.x, P.z, 0.4, 2.6, 0.6, G.hex('#ffb35a'), 1);
  }
  SO.levelCost = (lvl) => Math.round(90 * Math.pow(1.13, lvl - 1));
  SO.openBonfire = function (bf) {
    const U = G.ui, h = U.h, D = SO.data();
    G.input.unlock();
    U.open('bonfire', (p, o) => {
      const draw = () => {
        const P = H(), lvl = P.level(), cost = SO.levelCost(lvl);
        const buddyLine = D.bossDead ? '一二靠在布布肩上：「灯都找回来啦，接下来去哪儿都行。」'
          : D.lit.includes(11) ? '一二把手伸向祭坛的火：「这里的火好暖，像一颗小太阳。」'
          : D.lit.includes(4) ? '一二望着广场方向：「钟楼的火点着了，守灯人就在前面不远。」'
          : D.deaths > 2 ? '一二拍拍布布的头：「倒下几次没关系，余烬捡回来就好，我陪你。」'
          : '一二在火边陪着他，小声哼着没有词的歌。';
        p.innerHTML = `<h2>${h.esc(bf.name)}</h2>
          <div class="bfinfo">布布已经休息好了。生命和原素瓶都补满了，骷髅们也回来了。<br>${buddyLine}</div>
          <div class="bfstats"><div><span>等级</span><b>${lvl}</b></div><div><span>余烬</span><b>${D.souls}</b></div><div><span>升级需要</span><b class="${D.souls >= cost ? 'ok' : 'no'}">${cost}</b></div></div>
          <div class="bflv"></div><div class="menu"></div>`;
        const box = h.$('.bflv', p);
        const row = (key, name, desc, val, next) => {
          const r = h.el('div', 'lvrow', `<div><b>${name}</b> <em>${D.lv[key]}</em><small>${desc} · ${val} → ${next}</small></div>`);
          const b = h.btn('+1', D.souls >= cost ? 'small primary' : 'small off', () => {
            if (D.souls < cost) { G.audio.play('deny'); U.toast('余烬不够'); return; }
            D.souls -= cost; D.lv[key]++; P.lv = D.lv; respawnStats(); save(); G.audio.play('relic'); draw();
          });
          r.appendChild(b); box.appendChild(r);
        };
        const ringMul = D.items.includes('ring') ? 1.15 : 1;
        row('vit', '体力', '生命上限' + (D.lv.vit >= 20 ? '（20点后 +7/级）' : '（+14/级）'), P.maxHp, softVit(D.lv.vit + 1));
        row('end', '耐力', '耐力上限（+9/级）', Math.round(P.maxSt), Math.round(P.maxSt) + 9);
        row('str', '力量', '攻击力' + (D.lv.str >= 20 ? '（20点后 +4%/级）' : '（+8%/级）'),
          '×' + P.dmgMul.toFixed(2), '×' + (softStr(D.lv.str + 1) * ringMul).toFixed(2));
        const m = h.$('.menu', p);
        const others = SO.bonfires.filter((b) => b !== bf && D.lit.includes(b.room) && b.it);
        for (const b of others) m.appendChild(h.btn('传送到 ' + h.esc(b.name), '', () => { U.close(o); travel(b); }));
        m.appendChild(h.btn('离开篝火', 'primary', () => U.close(o)));
      };
      draw();
    }, { cls: 'bonfire', onClose: () => { G.heroCtl.swallowClick(); } });
  };
  function respawnStats() { const P = H(); applyStats(); P.hp = P.maxHp; P.st = P.maxSt; }
  SO.respawnStats = respawnStats;
  // fade back to the last bonfire (Boss Rush ends in an arena that may be locked)
  SO.toBonfire = () => { const b = SO.bonfires.find((x) => x.room === SO.data().bonfire) || SO.bonfires[0]; return travel(b); };
  async function travel(b) {
    const gm = g();
    gm.transitioning = true;
    await G.ui.fadeTo(true, 450);
    const D = SO.data(); D.bonfire = b.room; save();
    respawn();
    await G.ui.fadeTo(false, 450);
    gm.transitioning = false;
    G.ui.banner(b.name, '篝火', 1.6);
  }

  function makeItem(L, it) {
    const _ = g()._, sc = G.scene, r = L.rooms[it.room];
    const sp = W().freeSpot(L, tw(r.cx + it.dx), tw(r.cy + it.dy), it.room);
    const orb = BABYLON.MeshBuilder.CreateSphere('itemOrb', { diameter: 0.34, segments: 8 }, sc);
    orb.material = G.glowMat(sc, 'item_orb', G.hex(it.id.startsWith('note') ? '#ffc6dc' : '#ffe3a0'), 1.8); orb.isPickable = false;
    orb.position.set(sp.x, 0.6, sp.z);
    _.addInteract({
      kind: 'item', x: sp.x, z: sp.z, r: 1.8, h: 1.6, label: '拾取', meshes: [orb],
      update: (o, dt) => {
        orb.position.y = 0.55 + Math.sin(o.t * 2.5) * 0.1;
        if (Math.random() < dt * 10) G.fx.spawn(sp.x + (Math.random() - 0.5) * 0.4, 0.3, sp.z + (Math.random() - 0.5) * 0.4, 0, 1.2, 0, 0.9, 0.18, 0, G.hex('#ffe3a0'), 0, 0);
      },
      use: (o) => {
        const D = SO.data();
        D.items.push(it.id);
        if (it.id === 'shard' || it.id === 'emberheart') { D.flasksMax = Math.min(8, D.flasksMax + 1); H().flasksMax = D.flasksMax; H().flasks++; }
        if (it.id === 'bag') D.souls += Math.round(400 * G.heroCtl.charm('soulsMul'));
        if (it.id === 'ring') H().dmgMul *= 1.15;
        save();
        g()._.disposeInteract(o);
        G.audio.play('relic');
        G.fx.burst(sp.x, 0.8, sp.z, G.hex('#ffe3a0'), { n: 30, speed: 4, up: 1.5, life: 0.8, size: 0.35, grav: -1 });
        SO.itemCard(it);
      },
    });
  }
  // the shortcut: an iron gate on the bridge from 侧室 back to 墓园前庭, opened only from the 侧室 side
  function makeGate(L) {
    const tiles = (L.bridges && L.bridges['5-1']) || [];
    if (!tiles.length) return;
    let y0 = 1e9, y1 = -1e9;
    for (const i of tiles) { const y = (i / L.W) | 0; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const gy = Math.round((y0 + y1) / 2);
    const row = tiles.filter((i) => ((i / L.W) | 0) === gy);
    const xs = row.map((i) => i % L.W);
    const gx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const x = tw(gx), z = tw(gy), wid = row.length * G.TILE;
    const D = SO.data(), sc = G.scene;
    SO.gate = { tiles: row, x, z };
    const iron = M('gate_iron', { diffuse: G.hex('#4a4048'), emissive: G.hex('#241c22'), specular: new BABYLON.Color3(0.3, 0.3, 0.3) });
    const root = new BABYLON.TransformNode('gate', sc); root.position.set(x, 0, z);
    const meshes = [];
    const nb = Math.round(wid / 0.5);
    for (let k = 0; k <= nb; k++) {
      const b = BABYLON.MeshBuilder.CreateCylinder('gateBar', { diameter: 0.12, height: 3.4, tessellation: 6 }, sc);
      b.parent = root; b.position.set(-wid / 2 + (k / nb) * wid, 1.7, 0); b.material = iron; meshes.push(b);
      const tip = BABYLON.MeshBuilder.CreateCylinder('gateTip', { diameterTop: 0, diameterBottom: 0.2, height: 0.3, tessellation: 4 }, sc);
      tip.parent = root; tip.position.set(-wid / 2 + (k / nb) * wid, 3.5, 0); tip.material = iron; meshes.push(tip);
    }
    for (const y of [0.6, 2.2, 3.1]) { const h = BABYLON.MeshBuilder.CreateBox('gateRail', { width: wid + 0.3, height: 0.16, depth: 0.16 }, sc); h.parent = root; h.position.y = y; h.material = iron; meshes.push(h); }
    for (const s of [-1, 1]) { const p = BABYLON.MeshBuilder.CreateBox('gatePost', { width: 0.5, height: 4.2, depth: 0.6 }, sc); p.position.set(x + s * (wid / 2 + 0.3), 2.1, z); p.material = M('bf_stone', {}); meshes.push(p); }
    for (const m of meshes) m.isPickable = false;
    SO.extraCasters.push(...meshes);
    const open = () => { root.position.y = 3.6; for (const i of row) L.locked[i] = 0; L.flowFrom = -1; };
    if (D.gate) open(); else for (const i of row) L.locked[i] = 1;
    g()._.addInteract({
      kind: 'gate', x, z, r: 3.2, h: 3.6, meshes, extra: [root], persistent: true,
      get label() { return H().z < z ? '拉开铁门' : '铁门（这一边打不开）'; },
      update: (o, dt) => { if (o.opening) { o.ot += dt; root.position.y = Math.min(3.6, G.easeInOut(Math.min(1, o.ot / 1.6)) * 3.6); if (o.ot > 1.6) o.opening = false; } o.noUse = SO.data().gate; },
      use: (o) => {
        if (H().z >= z) { G.audio.play('deny'); G.ui.toast('铁门从另一边锁住了'); return; }
        const D2 = SO.data(); D2.gate = true; save();
        o.opening = true; o.ot = 0;
        for (const i of row) L.locked[i] = 0;
        L.flowFrom = -1;
        G.audio.play('door'); G.fx.shake(0.3);
        G.ui.toast('捷径打开了：可以直接回到墓园前庭', 'good');
      },
    });
  }
  // the fog gate in front of the boss: pass through it to start the fight
  function makeFog(L) {
    const r = L.rooms[8], D = SO.data(), sc = G.scene;
    if (!r.doors || !r.doors.length) return;
    W().setLocked(L, r, !D.bossDead);
    // the door tiles' middle, and the side of it that leads in
    let sx = 0, sz = 0;
    for (const d of r.doors) { sx += tw(d.i % L.W); sz += tw((d.i / L.W) | 0); }
    sx /= r.doors.length; sz /= r.doors.length;
    const inA = G.angTo(sx, sz, tw(r.cx), tw(r.cy));
    SO.fog = { x: sx, z: sz, inA };
    g()._.addInteract({
      kind: 'fog', x: sx, z: sz, r: 3, h: 2.8, label: '穿过雾门', meshes: [], persistent: true,
      update: (o, dt) => {
        o.noUse = SO.data().bossDead || SO.inBoss || !!(G.next && G.next.bossRush);
        if (!o.noUse && Math.random() < dt * 22) G.fx.spawn(sx + (Math.random() - 0.5) * 6, Math.random() * 2.6, sz + (Math.random() - 0.5) * 6 * 0, (Math.random() - 0.5) * 0.3, 0.4, (Math.random() - 0.5) * 0.3, 1.4, 0.6, 1.2, G.hex('#d8c8ff').scale(0.35), 0, 0);
      },
      use: () => enterBoss(),
    });
  }
  async function enterBoss() {
    const L = SO.level, r = L.rooms[8], P = H(), gm = g();
    if (SO.inBoss) return;
    // walk through the fog
    gm.transitioning = true;
    const tx = SO.fog.x + Math.sin(SO.fog.inA) * 4.5, tz = SO.fog.z + Math.cos(SO.fog.inA) * 4.5;
    P.x = tx; P.z = tz; P.facing = SO.fog.inA; P.vx = P.vz = P.kx = P.kz = 0;
    SO.cam.yaw = SO.fog.inA; SO.cam.snap = true;
    gm.transitioning = false;
    SO.inBoss = true;
    const bx = tw(r.cx) + Math.sin(SO.fog.inA) * 6, bz = tw(r.cy) + Math.cos(SO.fog.inA) * 6;
    const b = G.foes.spawn({ type: 'boss', x: bx, z: bz, facing: SO.fog.inA + Math.PI, room: 8 });
    b.hp = b.maxHp = Math.round(b.maxHp * (gm.difficultyHp || 1));
    b.aggro = true; b.state = 'roar'; b.t = 0; b.fired = true;
    if (SO.trial) {
      P.x=bx-Math.sin(P.facing)*10; P.z=bz-Math.cos(P.facing)*10;
      P.root.position.set(P.x,0,P.z); P.root.rotation.y=P.facing;
      P.lock=b;
      if (SO.trial.trialPhase===2) {
        b.hp=Math.floor(b.maxHp*0.55); b.phase=2; b.cd.vigil=0;
      }
    }
    b.inst.play('Taunt', { speed: 0.7 });
    SO.refreshShadows();
    G.ui.setBoss(b);
    if (G.audio.ready) G.audio.setMusic(L.biome, 'boss');
    G.audio.play('roar', 1.4); G.fx.shake(0.6);
    SO.lastRoom = r.id; r.visited = r.seen = true;
    if (!SO.data().seen.includes(r.id)) SO.data().seen.push(r.id);
  }
  function makeDrop(d) {
    const sc = G.scene;
    const orb = BABYLON.MeshBuilder.CreateSphere('dropOrb', { diameter: 0.42, segments: 8 }, sc);
    orb.material = G.glowMat(sc, 'drop_orb', G.hex('#7dffcf'), 2); orb.isPickable = false; orb.position.set(d.x, 0.7, d.z);
    const pickup = (o) => {
      const D = SO.data();
      if (!D.drop || o.taken) return;
      o.taken = true;
      D.souls += D.drop.n; G.ui.toast('拾回了 ' + D.drop.n + ' 余烬', 'good'); D.drop = null; save();
      g()._.disposeInteract(o); SO.dropIt = null;
      G.audio.play('relic'); G.fx.burst(d.x, 0.8, d.z, G.hex('#7dffcf'), { n: 40, speed: 5, up: 2, life: 1, size: 0.4, grav: -1 });
    };
    SO.dropIt = g()._.addInteract({
      kind: 'drop', x: d.x, z: d.z, r: 2.2, h: 1.8, label: '拾回余烬', meshes: [orb],
      update: (o, dt) => {
        orb.position.y = 0.7 + Math.sin(o.t * 3) * 0.12;
        if (Math.random() < dt * 20) G.fx.spawn(d.x + (Math.random() - 0.5) * 0.5, 0.3, d.z + (Math.random() - 0.5) * 0.5, 0, 1.6, 0, 1, 0.22, 0, G.hex('#7dffcf'), 0, 0);
        // walking over the pile picks it up — no button press needed
        const P = H();
        if (P.alive && g().state === 'souls' && Math.hypot(P.x - d.x, P.z - d.z) < 2.2) pickup(o);
      },
      use: pickup,
    });
  }

  // ---------------------------------------------------------------- events
  G.on('foeKilled', (f) => {
    if (!SO.active) return;
    const D = SO.data(), n = Math.round((f.summoned ? f.def.souls * 0.3 : f.def.souls) * (f.elite ? 3 : 1) * G.heroCtl.charm('soulsMul'));
    D.souls += n; D.kills++;
    SO.soulsGain(n);
    if (f.elite) G.ui.toast('祭坛守卫倒下了', 'good');
    saveSoon();
    if (H().lock === f) H().lock = null;
    // only 守灯人 (or a trial's boss) runs the graveyard's boss ending; later regions' bosses handle their own
    if (f.def.boss && (f.type === 'boss' || SO.trial)) bossDown(f);
  });
  function bossDown(f) {
    const D = SO.data(), L = SO.level;
    // a Boss Rush win is practice: the story boss, his gate, bonfire and the respawn point stay as they were
    if (f.rush) {
      G.ui.setBoss(null);
      for (const q of G.foes.list) if (q.alive && q.summoned) G.foes.damage(q, 9999, {});
      return;
    }
    D.bossDead = true;
    if (SO.trial) { save(); SO.inBoss=false; trialResult(true); return; }
    SO.inBoss = false;
    G.ui.setBoss(null);
    for (const q of G.foes.list) if (q.alive && q.summoned) G.foes.damage(q, 9999, {});
    // The boss bonfire lights at once and becomes the respawn point — dying to
    // a leftover summon (or closing the tab) must not send Bubu back across the map.
    W().setLocked(L, L.rooms[8], false);
    const bf = SO.bonfires.find((b) => b.room === 8);
    if (bf && !bf.it) { makeBonfire(bf); SO.refreshShadows(); }
    if (!D.lit.includes(8)) D.lit.push(8);
    D.bonfire = 8;
    save();
    SO.bigText('灯火重燃', 'win');
    if (G.audio.ready) G.audio.setMusic(L.biome, 'explore');
  }
  G.on('heroDeath', () => {
    if (!SO.active) return;
    const gm = g(), D = SO.data(), P = H();
    gm.state = 'soulsDead'; SO.deadT = 0;
    D.deaths++;
    if (SO.trial) { G.audio.play('die',1.4); trialResult(false); return; }
    // the embers stay where Bubu fell; an older pile is lost
    if (SO.dropIt) { g()._.disposeInteract(SO.dropIt); SO.dropIt = null; }
    // (falling in Boss Rush drops them where the rush was started: its arenas can still be locked)
    const at = (G.next && G.next.bossRush && G.next.bossRush.from) || P;
    D.drop = D.souls > 0 ? { x: at.x, z: at.z, n: D.souls } : null;
    D.souls = 0;
    save();
    G.audio.play('die', 1.4);
    // death silence: pull the music away, it comes back at the bonfire
    if (G.audio.duckMusic) G.audio.duckMusic(0.08);
    setTimeout(() => SO.bigText('灯火熄灭', 'dead'), G.TEST ? 0 : 900);
  });
  function trialResult(won) {
    const trial=SO.trial;
    const boss=G.foes.boss, remaining=Math.ceil(100*boss.hp/boss.maxHp);
    setTimeout(() => {
      if (SO.trial!==trial) return;
      G.ui.closeAll();
      showTrial(won ? (trial.kind ? SO.TRIALS[trial.kind].win : trial.owl ? '长夜破晓' : '灯火重燃') : '灯火熄灭', '用时 ' + G.fmtTime(trial.time) + ' · ' + boss.def.name + '剩余生命 ' + remaining + '%');
    }, 1050);
  }
  SO.trials = () => showTrial('守灯人试炼','练习不消耗余烬，也不会改变冒险进度。');
  SO.owlTrials = () => showTrial('蚀月天鸮','星陨天坛 · 独立试炼，不影响冒险进度。',true);
  SO.TRIALS = {};
  SO.showTrial = (...a) => showTrial(...a);
  function showTrial(title, sub, owl = !!SO.trial?.owl, kind = SO.trial?.kind || null) {
    const U=G.ui, h=U.h, phase=SO.trial?.trialPhase;
    G.input.unlock();
    U.open('trial',(p,o)=>{
      p.innerHTML='<h2>'+title+'</h2><div class="sub">'+sub+'</div>'
        +(kind ? '<p>' + SO.TRIALS[kind].tip + '</p>' : owl ? '<p>天鸮抬翼时准备弹反，俯冲时滚出落点。半血后迎着月蚀波翻滚，趁它收翼时反击。</p>'
        : '<p>留意斧刃的闪光，翻滚避开重劈。第二阶段连续躲开三盏魂灯，趁灯灭时反击。</p>');
      const begin = n => {
        U.closeAll();
        if (SO.active) SO.leave();
        SO.nextTrial = kind;
        SO.start(false,n,owl);
      };
      if (phase) p.appendChild(h.btn('再试一次','primary',()=>begin(phase)));
      if (phase!==1) p.appendChild(h.btn('完整挑战',phase ? '' : 'primary',()=>begin(1)));
      if (phase!==2) p.appendChild(h.btn('只练第二阶段','',()=>begin(2)));
      p.appendChild(h.btn('回到标题','',()=>{
        if (!phase) { U.close(o); return; }
        U.closeAll(); SO.leave(); g().toTitle();
      }));
    },{closable:!phase});
  }
  async function afterDeath() {
    const gm = g(), D = SO.data(), L = SO.level;
    gm.transitioning = true;
    await G.ui.fadeTo(true, 700);
    SO.inBoss = false; G.ui.setBoss(null);
    if (!D.bossDead) W().setLocked(L, L.rooms[8], true);
    if (SO.dropIt) { g()._.disposeInteract(SO.dropIt); SO.dropIt = null; }
    if (D.drop) makeDrop(D.drop);
    gm.state = 'souls';
    if (G.audio.restoreMusic) G.audio.restoreMusic();
    if (G.audio.ready) G.audio.setMusic(SO.level.biome, 'explore');
    respawn();
    await G.ui.fadeTo(false, 700);
    gm.transitioning = false;
  }
  G.on('unlock', () => { if (SO.active && g().state === 'souls' && !G.ui.blocking()) SO.pause(); });
  G.on('canvasDown', () => {
    if (!SO.active || G.ui.blocking() || G.input.locked || G.TEST) return;
    if (G.save.settings.mouseLook === false) return;
    G.input.lock();
    G.heroCtl.swallowClick();
  });

  // ---------------------------------------------------------------- the camera
  SO.cam = { yaw: 0, pitch: 0.38, dist: 7.25, fx: 0, fy: 1.5, fz: 0, snap: true, lockedT: 0 };
  const camPos = new V3(), camTgt = new V3();
  function updateCamera(dt) {
    const C = SO.cam, P = H(), I = G.input, cam = G.camera, L = SO.level;
    const sens = G.save.settings.mouseSens || 1;
    const look = I.locked || I.mouse.drag;
    const pad = I.pad;
    if (pad?.active && !P.lock && !G.ui.blocking()) {
      C.yaw += pad.rx * dt * 3.1 * sens;
      C.pitch = G.clamp(C.pitch + pad.ry * dt * 1.95 * sens, -0.15, 1.05);
    }
    if (look) { C.yaw += I.mouse.dx * 0.0024 * sens; C.pitch = G.clamp(C.pitch + I.mouse.dy * 0.0019 * sens, -0.15, 1.05); }
    if (I.code('ArrowLeft')) C.yaw -= 2.2 * dt;
    if (I.code('ArrowRight')) C.yaw += 2.2 * dt;
    if (I.code('ArrowUp')) C.pitch = G.clamp(C.pitch - 1.2 * dt, -0.15, 1.05);
    if (I.code('ArrowDown')) C.pitch = G.clamp(C.pitch + 1.2 * dt, -0.15, 1.05);
    // lock-on frames Bubu and his target
    const T = P.lock;
    if (T && T.alive && P.alive) {
      const a = G.angTo(P.x, P.z, T.x, T.z);
      C.yaw = G.lerpAngle(C.yaw, a, 1 - Math.exp(-7 * dt));
      const d = Math.hypot(T.x - P.x, T.z - P.z);
      const wantP = L.astral ? G.clamp(0.39-d*0.015,0.16,0.34) : G.clamp(0.42 - d * 0.012 + (T.def.boss ? 0.08 : 0), 0.22, 0.5);
      C.pitch = G.damp(C.pitch, wantP, 4, dt);
      // flick the mouse sideways to switch target
      if (I.locked) { C.flick = (C.flick || 0) * Math.exp(-8 * dt) + I.mouse.dx; if (Math.abs(C.flick) > 90) { G.heroCtl.lockSwitch(C.yaw, Math.sign(C.flick)); C.flick = 0; } }
    } else if (!look && !pad?.active && P.alive && Math.hypot(P.vx, P.vz) > 2 && G.save.settings.autoCam !== false) {
      // without mouse look, the camera slowly swings behind Bubu as he runs
      const a = Math.atan2(P.vx, P.vz), off = Math.abs(G.angDiff(C.yaw, a));
      if (off < 2.4) C.yaw = G.lerpAngle(C.yaw, a, 1 - Math.exp(-0.9 * dt));
    }
    const boss = T && T.def.boss;
    const dist = C.dist * (boss ? (L.astral ? 1.72 : 1.46) : 1) * (g().zoom || 1);
    const k = C.snap ? 1 : 1 - Math.exp(-12 * dt);
    C.fx += (P.x - C.fx) * k; C.fz += (P.z - C.fz) * k; C.fy = 1.55;
    // look a little toward the target
    // aim a little past Bubu so he sits low in the frame, over-the-shoulder
    const ahead = 3.2;
    let lx = C.fx + Math.sin(C.yaw) * ahead, lz = C.fz + Math.cos(C.yaw) * ahead, ly = 1.05;
    if (T && T.alive) { lx = G.lerp(C.fx, T.x, 0.45); lz = G.lerp(C.fz, T.z, 0.45); ly = boss ? (L.astral ? 3.08 : 2.02) : G.lerp(1.05, 1.1 * T.def.scale, 0.35); }
    const cp = Math.cos(C.pitch), spch = Math.sin(C.pitch);
    let d = dist;
    // pull in when a wall is behind
    const bx = -Math.sin(C.yaw) * cp, bz = -Math.cos(C.yaw) * cp;
    for (let s = 0.6; s <= dist; s += 0.25) {
      const x = C.fx + bx * s, z = C.fz + bz * s, tx = Math.floor(x / G.TILE), tz = Math.floor(z / G.TILE);
      const i = tz * L.W + tx, y = C.fy + spch * s;
      if (tx < 0 || tz < 0 || tx >= L.W || tz >= L.H) break;
      if (L.tiles[i] === W().WALL && (L.wallH[i] || 3) * 1.0 + 0.4 > y) { d = Math.max(1.4, s - 0.45); break; }
    }
    C.d = C.snap ? d : G.damp(C.d || d, d, d < (C.d || d) ? 30 : 4, dt);
    camPos.set(C.fx + bx * C.d, Math.max(0.5, C.fy + spch * C.d), C.fz + bz * C.d);
    camTgt.set(lx, ly, lz);
    const F = G.fx;
    if (!G.ui.blocking()) F.moveCamera(camPos,dt,1);
    cam.position.copyFrom(camPos);
    cam.setTarget(camTgt);
    updateOcclusion(dt, camPos);
    cam.fov = G.damp(cam.fov, T && T.def.boss ? 0.9 : 0.84, 3, dt);
    C.snap = false;
    const sun = G.scene.getLightByName('sun');
    if (sun) sun.position.set(P.x - sun.direction.x * 60, 1 - sun.direction.y * 60, P.z - sun.direction.z * 60);
  }

  // ---------------------------------------------------------------- where to go next (settings.soulsGuide)
  // pillar: a tall warm beam over the next goal, seen from anywhere; wisp: an ember that flies ahead along the path when
  // Bubu stands still; trail: glowing embers on the ground for the next stretch of the path. The goal is the next unlit
  // bonfire, then the fog gate; once the boss is down there is none.
  SO.GUIDES = { pillar: '光柱', wisp: '引路火苗', trail: '地上余烬', off: '关闭' };
  const guideStyle = () => (SO.GUIDES[G.save.settings.soulsGuide] ? G.save.settings.soulsGuide : 'wisp');
  function guideGoal() {
    const D = SO.data();
    if (SO.trial || !SO.level || SO.level.astral) return null; // boss trials and the sky arena need no guide
    if (D.drop) return { x: D.drop.x, z: D.drop.z, y: 1.2 }; // recovering lost embers comes first
    for (const bf of SO.bonfires) if (bf.room !== 8 && !D.lit.includes(bf.room)) return { x: bf.x, z: bf.z, y: 3.2 };
    if (!D.bossDead && SO.fog) return { x: SO.fog.x, z: SO.fog.z, y: 1.5 };
    return null;
  }
  function pathTo(L, fx, fz, gx, gz) {
    const w = W(), sx = w.toTile(fx), sy = w.toTile(fz), tx = w.toTile(gx), ty = w.toTile(gz);
    const N = L.W * L.H, prev = new Int32Array(N).fill(-1), start = sy * L.W + sx, goal = ty * L.W + tx;
    const q = [start]; prev[start] = start;
    let end = -1;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % L.W, y = (i / L.W) | 0;
      if (Math.abs(x - tx) + Math.abs(y - ty) <= 1) { end = i; break; }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy, j = yy * L.W + xx;
        if (xx < 0 || yy < 0 || xx >= L.W || yy >= L.H || prev[j] !== -1 || w.solid(L, xx, yy)) continue;
        prev[j] = i; q.push(j);
      }
    }
    if (end < 0) return null;
    const pts = [{ x: gx, z: gz }];
    for (let i = end; i !== start; i = prev[i]) pts.push({ x: w.toWorld(i % L.W), z: w.toWorld((i / L.W) | 0) });
    pts.push({ x: fx, z: fz });
    pts.reverse();
    // smooth the stair-steps a little
    for (let k = 0; k < 2; k++) for (let i = 1; i < pts.length - 1; i++) { pts[i].x = (pts[i - 1].x + pts[i].x * 2 + pts[i + 1].x) / 4; pts[i].z = (pts[i - 1].z + pts[i].z * 2 + pts[i + 1].z) / 4; }
    return pts;
  }
  function along(pts, dist) { // the point dist metres along a path
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], l = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist <= l) { const t = l ? dist / l : 0; return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, a: Math.atan2(b.x - a.x, b.z - a.z) }; }
      dist -= l;
    }
    const e = pts[pts.length - 1]; return { x: e.x, z: e.z, a: 0, end: true };
  }
  SO._goal = () => guideGoal(); SO._path = pathTo; SO._along = along;
  SO.clearGuide = function () { const gd = SO.guide; if (gd) for (const m of gd.meshes) m.dispose(); SO.guide = null; };
  function makeGuide() {
    const sc = G.scene, gd = { meshes: [], t: 0, still: 0, wispD: -1, path: null, pathAt: null };
    // the beam: two open cylinders whose glow fades out toward the top
    const tex = new BABYLON.DynamicTexture('guideFade', { width: 4, height: 128 }, sc, false);
    const cx = tex.getContext(), grd = cx.createLinearGradient(0, 0, 0, 128);
    grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(255,255,255,1)');
    cx.fillStyle = grd; cx.fillRect(0, 0, 4, 128); tex.update(); tex.hasAlpha = true;
    const beam = (d, col, a, name) => {
      const m = BABYLON.MeshBuilder.CreateCylinder(name, { diameter: d, height: 34, tessellation: 18, cap: BABYLON.Mesh.NO_CAP }, sc);
      const mt = new BABYLON.StandardMaterial(name + 'M', sc);
      mt.disableLighting = true; mt.emissiveColor = G.hex(col); mt.diffuseColor = BABYLON.Color3.Black(); mt.specularColor = BABYLON.Color3.Black();
      mt.opacityTexture = tex; mt.alpha = a; mt.backFaceCulling = false; mt.alphaMode = BABYLON.Engine.ALPHA_ADD; mt.disableDepthWrite = true;
      m.material = mt; m.isPickable = false; m.applyFog = false; gd.meshes.push(m); return m;
    };
    gd.beamO = beam(3.2, '#ff9a4a', 0.42, 'guideBeamO'); gd.beamI = beam(0.8, '#ffe2a8', 0.9, 'guideBeamI');
    // the wisp: a bright ember with a soft halo
    gd.wisp = BABYLON.MeshBuilder.CreateSphere('guideWisp', { diameter: 0.4, segments: 10 }, sc);
    gd.wisp.material = G.glowMat(sc, 'guide_wisp', G.hex('#ffe2a8'), 3.2); gd.wisp.isPickable = false; gd.meshes.push(gd.wisp);
    const halo = BABYLON.MeshBuilder.CreateSphere('guideHalo', { diameter: 1.25, segments: 10 }, sc);
    const hm = new BABYLON.StandardMaterial('guideHaloM', sc);
    hm.disableLighting = true; hm.emissiveColor = G.hex('#ff9a4a'); hm.diffuseColor = BABYLON.Color3.Black(); hm.specularColor = BABYLON.Color3.Black();
    hm.alpha = 0.28; hm.alphaMode = BABYLON.Engine.ALPHA_ADD; hm.disableDepthWrite = true;
    halo.material = hm; halo.isPickable = false; halo.parent = gd.wisp; gd.meshes.push(halo);
    // the trail: ember dots on the ground (thin instances)
    gd.dot = BABYLON.MeshBuilder.CreateDisc('guideDot', { radius: 0.3, tessellation: 14 }, sc);
    gd.dot.rotation.x = Math.PI / 2; gd.dot.bakeCurrentTransformIntoVertices();
    const dm = new BABYLON.StandardMaterial('guideDotM', sc);
    dm.disableLighting = true; dm.emissiveColor = G.hex('#ff9a3a').scale(1.25); dm.diffuseColor = BABYLON.Color3.Black(); dm.alphaMode = BABYLON.Engine.ALPHA_ADD; dm.alpha = 0.95;
    gd.dot.material = dm; gd.dot.isPickable = false; gd.meshes.push(gd.dot);
    gd.dotBuf = new Float32Array(24 * 16); gd.dotCol = new Float32Array(24 * 4);
    gd.dot.thinInstanceSetBuffer('matrix', gd.dotBuf, 16, false); gd.dot.thinInstanceSetBuffer('color', gd.dotCol, 4, false);
    gd.dot.thinInstanceCount = 0;
    return gd;
  }
  function updateGuide(dt, fighting) {
    if (G.TEST) return;
    const P = H(), L = SO.level, style = guideStyle(), goal = guideGoal();
    const gd = SO.guide || (SO.guide = makeGuide());
    gd.t += dt;
    const show = (st) => style === st && goal;
    // beam
    gd.beamO.setEnabled(!!show('pillar')); gd.beamI.setEnabled(!!show('pillar'));
    if (show('pillar')) {
      const near = Math.hypot(goal.x - P.x, goal.z - P.z);
      const a = G.clamp((near - 4) / 10, 0, 1); // fades when Bubu gets close
      const wide = G.clamp(near / 22, 1, 3.2); // keeps its width on screen from far away
      for (const [m, k] of [[gd.beamO, 0.42], [gd.beamI, 0.9]]) { m.position.set(goal.x, 17 + 0.2, goal.z); m.scaling.x = m.scaling.z = wide; m.material.alpha = k * a * (0.85 + Math.sin(gd.t * 2.2) * 0.15); }
    }
    // a path for the wisp and the trail, refreshed when Bubu has moved
    const needPath = (style === 'wisp' || style === 'trail') && goal;
    if (needPath && (!gd.path || !gd.pathAt || Math.hypot(gd.pathAt.x - P.x, gd.pathAt.z - P.z) > 1.5 || gd.pathGoal !== goal.x + ',' + goal.z)) {
      gd.path = pathTo(L, P.x, P.z, goal.x, goal.z); gd.pathAt = { x: P.x, z: P.z }; gd.pathGoal = goal.x + ',' + goal.z;
    }
    // wisp: after a few still seconds out of a fight, an ember rises from Bubu and flies ahead
    const moving = Math.hypot(P.vx || 0, P.vz || 0) > 0.5;
    gd.still = moving || fighting ? 0 : gd.still + dt;
    if (style === 'wisp' && goal && gd.path && gd.wispD < 0 && (gd.still > 3 || gd.force)) { gd.wispD = 0; gd.wispPath = gd.path; gd.force = false; G.audio.play('pickup', 3); }
    gd.wisp.setEnabled(style === 'wisp' && gd.wispD >= 0);
    if (gd.wispD >= 0) {
      gd.wispD += dt * (gd.wispD < 1 ? 2.5 : 6.5);
      const p = along(gd.wispPath, gd.wispD), rise = Math.min(1, gd.wispD / 1.2);
      const y = 0.9 + rise * 0.7 + Math.sin(gd.t * 6) * 0.12;
      gd.wisp.position.set(p.x, y, p.z);
      if (Math.random() < dt * 60) G.fx.spawn(p.x, y, p.z, (Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4, 0.7, 0.14, 0, G.hex('#ffb35a'), 0, -0.4);
      if (p.end || gd.wispD > 26) { gd.wispD = -1; gd.still = -2; }
    }
    // trail: dots for the next ~16 m, a soft wave running along them toward the goal
    let n = 0;
    if (style === 'trail' && goal && gd.path && !fighting) {
      for (let d = 1.6; d < 17 && n < 24; d += 1.35) {
        const p = along(gd.path, d); if (p.end) break;
        const wave = 0.55 + 0.45 * Math.max(0, Math.sin(d * 0.9 - gd.t * 4.5));
        const s = (0.75 + 0.35 * wave) * G.clamp(1.4 - d / 14, 0.25, 1);
        const o = n * 16;
        gd.dotBuf.set([s, 0, 0, 0, 0, 1, 0, 0, 0, 0, s, 0, p.x, 0.14, p.z, 1], o);
        gd.dotCol.set([wave, wave * 0.8, wave * 0.55, 1], n * 4);
        n++;
      }
    }
    gd.dot.thinInstanceCount = n;
    if (n) { gd.dot.thinInstanceBufferUpdated('matrix'); gd.dot.thinInstanceBufferUpdated('color'); }
    gd.dot.setEnabled(n > 0);
  }

  // ---------------------------------------------------------------- props between the camera and Bubu fade out
  // Kit props are thin instances, so an occluding one is hidden in its buffer and a see-through copy stands in for it.
  SO.occluders = new Map();
  function setThinVisible(e, on) {
    const m = e.mesh, st = m._thinInstanceDataStorage, data = st && st.matrixData;
    if (!data) return;
    const o = e.i * 16;
    if (!on) { e.saved = Array.prototype.slice.call(data, o, o + 16); for (let k = 0; k < 16; k++) data[o + k] = 0; }
    else if (e.saved) { for (let k = 0; k < 16; k++) data[o + k] = e.saved[k]; }
    m.thinInstanceBufferUpdated('matrix');
    if (m.inkHull && m.inkHull._thinInstanceDataStorage && m.inkHull._thinInstanceDataStorage.matrixData !== data) { /* separate copy: leave it */ } else if (m.inkHull) m.inkHull.thinInstanceBufferUpdated('matrix');
  }
  SO.clearOcclusion = function () {
    for (const [e, p] of SO.occluders) { if (!e.mesh.isDisposed()) setThinVisible(e, true); p.dispose(); }
    SO.occluders.clear();
  };
  function updateOcclusion(dt, cp) {
    const P = H(), list = W().occ || [];
    if (G.TEST || SO.occStyle === 'off') return;
    const tx = P.x, tz = P.z, ty = 0.95;
    const dx = tx - cp.x, dz = tz - cp.z, len2 = dx * dx + dz * dz || 1;
    const want = new Set();
    for (const e of list) {
      if (Math.abs(e.x - cp.x) > 14 || Math.abs(e.z - cp.z) > 14) continue;
      let t = ((e.x - cp.x) * dx + (e.z - cp.z) * dz) / len2;
      if (t > 0.97) continue;
      t = Math.max(0, t);
      const px = cp.x + dx * t, pz = cp.z + dz * t, d = Math.hypot(e.x - px, e.z - pz);
      const y = cp.y + (ty - cp.y) * t;
      if (d < e.r + 0.35 && y < e.h + 0.15) want.add(e);
    }
    for (const e of want) if (!SO.occluders.has(e)) {
      const K = G.kit, m = K.clone(e.name, e.mesh.material);
      if (!m) continue;
      m.freezeWorldMatrix(BABYLON.Matrix.FromArray(e.mesh._thinInstanceDataStorage.matrixData, e.i * 16));
      m.alwaysSelectAsActiveMesh = true; m.receiveShadows = true; m.visibility = 1; m.fade = 1;
      setThinVisible(e, false);
      SO.occluders.set(e, m);
    }
    for (const [e, m] of SO.occluders) {
      const on = want.has(e);
      m.fade = G.damp(m.fade, on ? 0.22 : 1, on ? 14 : 8, dt);
      m.visibility = m.fade;
      if (!on && m.fade > 0.97) { setThinVisible(e, true); m.dispose(); SO.occluders.delete(e); }
    }
    // 一二 too: she fades when the camera is right on top of her or she stands between it and Bubu
    const B = G.buddy;
    if (B && B.root) {
      const bd = Math.hypot(B.x - cp.x, B.z - cp.z);
      let t = ((B.x - cp.x) * dx + (B.z - cp.z) * dz) / len2, block = false;
      if (t > 0 && t < 0.9) block = Math.hypot(B.x - (cp.x + dx * t), B.z - (cp.z + dz * t)) < 0.6;
      const v = bd < 2.4 || block ? 0.25 : 1;
      B.fade = G.damp(B.fade == null ? 1 : B.fade, v, 10, dt);
      if (Math.abs((B.lastFade || 1) - B.fade) > 0.01) { B.lastFade = B.fade; for (const m of B.root.getChildMeshes()) m.visibility = B.fade; }
    }
  }

  // ---------------------------------------------------------------- per frame
  SO.step = function (realDt) {
    const gm = g(), I = G.input, F = G.fx, L = SO.level;
    if (!L) return;
    if (!G.ui.blocking() && gm.state === 'souls' && I.hit('pause')) SO.pause();
    const paused = G.ui.blocking() || gm.transitioning;
    I.mouse.drag = !I.locked && I.mouse.inside && G.save.settings.mouseLook !== false && !paused && !G.TEST && SO.hoverLook !== false;
    const dt = paused ? 0 : F.combatTime(realDt)*G.heroCtl.updateTime(realDt);
    if (!paused) {
      gm.runStats.time += realDt;
      SO.data().time += realDt;
      const P = H();
      if (gm.state === 'souls' && P.alive) {
        if (I.codeHit('KeyQ') || I.codeHit('Tab') || I.mouse.middlePressed) G.heroCtl.lockToggle(SO.cam.yaw);
        if (P.lock && (I.codeHit('KeyZ') || I.wheel < 0)) G.heroCtl.lockSwitch(SO.cam.yaw, -1);
        if (P.lock && (I.codeHit('KeyC') || I.wheel > 0)) G.heroCtl.lockSwitch(SO.cam.yaw, 1);
      }
      G.heroCtl.update(dt, L, SO.cam);
      G.foes.update(dt, L);
      if (!L.astral) G.buddy.update(dt, L);
      G.polish.update(dt);
      interactables(dt);
      rooms();
      if (gm.state === 'soulsDead') { SO.deadT += realDt; if (SO.deadT > 3.6 && !gm.transitioning) afterDeath(); }
      ambient(dt);
      updateGuide(dt, G.foes.list.some((f) => f.alive && f.aggro && f.state !== 'home' && f.state !== 'buried' && Math.hypot(f.x - P.x, f.z - P.z) < 14));
      G.audio.intensity = G.damp(G.audio.intensity || 0, SO.inBoss ? 1 : G.foes.list.some((f) => f.alive && f.aggro && f.state !== 'home') ? 0.7 : 0.2, 1.5, dt);
      F.update(dt);
    }
    updateCamera(realDt);
    F.updateAberration(realDt);
    const P = H();
    G.audio.setDanger(P.alive ? G.clamp((0.3 - P.hp / P.maxHp) / 0.25, 0, 1) : 0);
    SO.updateHud(realDt);
  };
  function interactables(dt) {
    const gm = g(), P = H(), I = G.input;
    let best = null, bd = 1e9;
    for (const it of gm.interact) {
      it.t += dt;
      if (it.update) it.update(it, dt);
      if (it.used || it.noUse || it.dead) continue;
      const d = Math.hypot(P.x - it.x, P.z - it.z);
      if (d < it.r && d < bd) { best = it; bd = d; }
    }
    const fighting = G.foes.list.some((f) => f.alive && f.aggro && (f.state === 'attack' || Math.hypot(f.x - P.x, f.z - P.z) < 6) && f.state !== 'home');
    gm.nearInteract = P.alive && gm.state === 'souls' && P.act === 'free' ? best : null;
    if (best && best.kind === 'bonfire' && fighting) gm.nearInteract = null;
    if (gm.nearInteract && (I.codeHit('KeyE')) && !gm.transitioning) { G.audio.play('ui'); gm.nearInteract.use(gm.nearInteract); }
  }
  function rooms() {
    const L = SO.level, P = H(), D = SO.data();
    const rid = W().roomAt(L, P.x, P.z);
    if (rid >= 0 && rid !== SO.lastRoom) {
      SO.lastRoom = rid;
      const r = L.rooms[rid];
      if (!r.visited) { r.visited = true; for (const k of r.links) L.rooms[k].seen = true; }
      r.seen = true;
      if (!D.seen.includes(rid)) { D.seen.push(rid); save(); SO.areaName(r.name); }
    }
  }
  const mistTint=G.hex('#99a6d4'), silverMote=G.hex('#96c4ff').scale(.7), cinder=G.hex('#ffb070').scale(.5);
  function ambient(dt) {
    const P=H(), q=G.fx.quality, courtyard=!SO.level.astral;
    // Stochastic rounding keeps the emission rate independent of refresh.
    const count=Math.floor(dt*(courtyard ? 29 : 48)*q+Math.random());
    for (let k=0; k<count; k++) {
      const x=P.x+(Math.random()-.5)*32, z=P.z+(Math.random()-.5)*32;
      G.fx.spawn(x,.22+Math.random()*4,z,.21,.1+Math.random()*.29,.05,5,.052+Math.random()*.086,0,
        courtyard && Math.random()<.72 ? silverMote : cinder,0,0);
    }
    // Wisps use the existing depth-tested soft particle batch, never a
    // full-screen pass. Keep the close combat area and telegraphs clear.
    if (courtyard && !SO.inBoss && q>.5 && !G.TEST && Math.random()<dt*4) {
      const a=Math.random()*6.283, d=4+Math.random()*12;
      const x=P.x+d*Math.cos(a), z=P.z+d*Math.sin(a);
      G.polish.puff(x,.15+Math.random()*.49,z,.34,.024,.11,7.4,4.1,9.3,mistTint,.21,.04,0,.074,.23);
    }
  }

  // ---------------------------------------------------------------- menus
  SO.pause = function () {
    const U = G.ui, h = U.h, D = SO.data();
    G.input.unlock();
    U.open('pause', (p, o) => {
      p.innerHTML = `<h2>暂停</h2><div class="pinfo">${h.esc(SO.level.rooms[Math.max(0, SO.lastRoom)].name)} · 用时 ${G.fmtTime(D.time)} · 击败 ${D.kills} · 倒下 ${D.deaths} 次</div>${U.statSummary(true)}<div class="menu"></div>`;
      const m = h.$('.menu', p);
      m.appendChild(h.btn('继续', 'primary', () => U.close(o)));
      m.appendChild(h.btn('操作说明', '', () => SO.showControls()));
      m.appendChild(h.btn('设置', '', () => U.showSettings()));
      m.appendChild(h.btn('回到标题', '', () => { U.closeAll(); SO.leave(); g().toTitle(); }));
    }, { onClose: () => G.heroCtl.swallowClick() });
  };
  SO.leave = function () {
    if (SO.active) save(); // progress (time, embers, drop) lands before we tear down
    SO.fireKey = null; SO.flameMats = null;
    SO.active = false; SO.inBoss = false; SO.trial = null; SO.clearOcclusion(); SO.clearGuide();
    SO.ungrade(); G.camera.fov = 0.72;
    G.foes.clear();
    SO.hud(false);
    G.input.unlock();
    G.input.mouse.drag = false;
    if (G.buddy) G.buddy.campSpot = null;
  };
  SO.showControls = function (first, fromTitle) {
    const U = G.ui, h = U.h;
    G.input.unlock();
    U.open('help', (p, o) => {
      p.innerHTML = `<h2>${first ? '灯火墓园' : '操作说明'}</h2>
        ${first ? '<p class="intro">太阳睡着了，骷髅们占领了墓园。布布要一路点亮篝火，打倒守灯人，把灯火找回来。<br>这里的敌人很强：看准它们武器闪光的时机，翻滚或者弹反。</p>' : ''}
        ${U.padHelp(true)}
        <div class="keys keyboard-keys">
          <div><b>W A S D</b><span>移动（按住 Shift 奔跑）</span></div>
          <div><b>鼠标</b><span>转动镜头（点一下画面锁定鼠标，Esc 解锁）</span></div>
          <div><b>左键 / J</b><span>轻攻击，连按三连击</span></div>
          <div><b>F / K</b><span>重攻击</span></div>
          <div><b>右键 / L</b><span>举盾防御；敌人打中前一瞬间举盾 = 弹反</span></div>
          <div><b>空格</b><span>翻滚（有无敌时间）；原地按是后跳</span></div>
          <div><b>Q / 中键 / Tab</b><span>锁定敌人；Z、C 或滚轮切换目标</span></div>
          <div><b>R</b><span>喝原素瓶回血</span></div>
          <div><b>E</b><span>互动：篝火、拾取、开门</span></div>
          <div><b>方向键</b><span>也可以转动镜头</span></div>
        </div>
        <p class="muted">攻击、翻滚、举盾都消耗绿色的耐力条。敌人被弹反或失去平衡时，靠近按攻击可以处决。倒下会把身上的余烬留在原地，回去捡起来就不会丢。</p>`;
      if (fromTitle) { p.querySelector('h2').textContent = '操作说明 · 灯火墓园'; p.appendChild(h.btn('看经典模式的操作', 'small', () => { U.close(o); U.showHelp(); })); }
      p.appendChild(h.btn(first ? '出发' : '知道了', 'primary', () => U.close(o)));
    }, { onClose: () => G.heroCtl.swallowClick() });
  };
  SO.itemCard = function (it) {
    const U = G.ui, h = U.h;
    G.input.unlock();
    U.open('item', (p, o) => {
      p.innerHTML = `<div class="itemname">${h.esc(it.name)}</div><div class="itemtext">${h.esc(it.text)}</div>`;
      p.appendChild(h.btn('好', 'primary', () => U.close(o)));
    }, { cls: 'itemcard', onClose: () => G.heroCtl.swallowClick(), keys: (I) => { if (I.codeHit('KeyE') || I.hit('confirm')) U.close(); } });
  };

  // ---------------------------------------------------------------- HUD
  const CSS = `
  #shud{position:absolute;inset:0;pointer-events:none;font-family:inherit;color:#fff3e6}
  #shud.hidden{display:none}
  #shud .bars{position:absolute;left:28px;top:24px;display:flex;gap:0;align-items:center;filter:drop-shadow(0 4px 6px #07051199);transform-origin:top left}
  #shud .face{position:relative;z-index:1;width:62px;height:62px;border-radius:50%;background:radial-gradient(ellipse at bottom,#9e542c,#261e30 70%);border:2px solid #d8ad6f;overflow:visible;box-shadow:0 0 0 2px #21161b,0 0 0 3px #aa794b,inset 0 0 0 3px #161425,inset 0 0 0 4px #ffd49080;display:grid;place-items:center}
  #shud .face:before,#shud .face:after{content:"";position:absolute;top:-6px;width:8px;height:8px;transform:rotate(45deg);border:1px solid #ffd994;background:#903627;box-shadow:inset 0 0 0 2px #462227}
  #shud .face:after{top:auto;bottom:-6px;background:#457f7a}
  #shud .face svg{position:static;width:49px;height:49px}
  #shud .bar{position:relative;height:13px;border-radius:7px;background:#16101ecc;border:2px solid #2a1e1a;box-shadow:0 2px 6px #0007;margin:5px 0;overflow:hidden}
  #shud .bar i{position:absolute;left:0;top:0;bottom:0;border-radius:5px}
  #shud .bars .bar{height:16px;border-radius:0;margin:7px 0 7px -4px;border:3px solid #181420;background:linear-gradient(#181421,#322738);box-shadow:0 0 0 1px #c79d63,0 0 0 3px #16131ee0;overflow:visible}
  #shud .bars .st{height:12px}
  #shud .bars i{width:100%;transform-origin:left;border-radius:0;box-shadow:inset 0 1px 0 #ffefc890,inset 0 -2px 2px #310d2459}
  #shud .bars .bar:after{content:"";position:absolute;top:50%;right:-9px;width:10px;height:10px;background:linear-gradient(135deg,#ffe1a6,#8a5a3c);transform:translateY(-50%) rotate(45deg);box-shadow:0 0 0 2px #171321,inset 0 0 0 1px #ffe8b5,inset 0 0 0 3px #492f29}
  #shud .bars .bar:before{content:"";position:absolute;inset:0;z-index:1;background:repeating-linear-gradient(90deg,transparent 0 39px,#15081e54 39px 40px)}
  #shud .hp i.f{background:linear-gradient(#fb7968,#ce343e 52%,#a71c34)} #shud .hp i.g{background:#ffd9b0}
  #shud .st i.f{background:linear-gradient(#b8eca1,#56b97e 50%,#259173)} #shud .st i.g{background:#efffd0aa}
  #shud .st.low i.f{background:linear-gradient(#ffd27a,#d8903a)}
  #shud .flask{position:absolute;left:30px;bottom:32px;display:flex;align-items:center;gap:13px;text-shadow:0 2px 4px #000;transform-origin:bottom left}
  #shud .flask .ic{width:59px;height:62px;display:grid;place-items:center;position:relative;background:linear-gradient(125deg,#423240,#171627 55%,#322435);border:1px solid #ebc586;border-radius:5px;box-shadow:inset 0 0 0 3px #100f1d,inset 0 0 0 4px #976d47,0 3px 14px #080712b3}
  #shud .flask .ic:after{content:"";position:absolute;bottom:-5px;width:8px;height:8px;transform:rotate(45deg);border:1px solid #ffdb8f;background:#966431}
  #shud .flask svg{width:44px;height:50px;filter:drop-shadow(0 0 5px #ff9f348c);transition:filter .2s,transform .2s}
  #shud .flask span{font:600 26px Georgia,serif;color:#ffe6b0}
  #shud .flask.empty svg{filter:grayscale(1) brightness(.52)}
  #shud .flask.drinking svg{transform:rotate(-14deg) translateY(-3px);filter:drop-shadow(0 0 10px #ffbf4d) brightness(1.38)}
  #shud .bars,#shud .flask{transition:filter .23s}
  #shud .hovered{filter:drop-shadow(0 0 7px #ffd38b99) brightness(1.14)}
  @media(max-width:720px){
    #shud .bars{left:14px;top:15px;transform:scale(.7)}
    #shud .flask{left:15px;bottom:15px;transform:scale(.75)}
    #shud .bars .bar{max-width:100vw}
    #shud .hint{top:76px;white-space:nowrap}
  }
  #shud .souls{position:absolute;right:30px;bottom:26px;text-align:right;font-weight:800;font-size:24px;text-shadow:0 2px 6px #000}
  #shud .souls small{display:block;font-size:12px;opacity:.75;font-weight:600}
  #shud .souls .add{position:absolute;right:0;bottom:44px;font-size:16px;color:#ffe3a0;opacity:0;transition:opacity .3s}
  #shud .souls .add.on{opacity:1}
  #shud .boss{position:absolute;left:50%;bottom:42px;width:min(640px,70vw);transform:translateX(-50%)}
  #shud .boss .nm{font-size:18px;font-weight:800;text-shadow:0 2px 4px #000;margin-bottom:4px}
  #shud .boss .nm small{font-size:13px;opacity:.75;margin-left:8px}
  #shud .boss .bar{height:12px}
  #shud .boss i.f{background:linear-gradient(#ff7a5a,#b0283a)} #shud .boss i.g{background:#ffd9b0}
  #shud .boss.hidden{display:none}
  #shud .lock{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;border:3px solid #fff3c4;border-radius:50%;box-shadow:0 0 10px #ffcf7a,inset 0 0 6px #ffcf7a}
  #shud .lock.hidden{display:none}
  #shud .fbar{position:absolute;width:64px;height:6px;margin-left:-32px;background:#16101ecc;border-radius:3px;overflow:hidden;border:1px solid #2a1e1a}
  #shud .fbar i{display:block;height:100%;background:#e04a4a}
  #shud .big{position:absolute;left:0;right:0;top:40%;text-align:center;font-size:64px;font-weight:900;letter-spacing:12px;opacity:0;transition:opacity .9s,letter-spacing 2.5s;text-shadow:0 0 30px currentColor,0 4px 10px #000}
  #shud .big.on{opacity:1;letter-spacing:22px}
  #shud .big.dead{color:#e0505a} #shud .big.lit{color:#ffd27a} #shud .big.win{color:#ffe3a0}
  #shud .big:before{content:'';position:absolute;left:0;right:0;top:-20px;bottom:-20px;background:linear-gradient(90deg,transparent,#000a 20%,#000a 80%,transparent);z-index:-1}
  #shud .area{position:absolute;left:0;right:0;top:20%;text-align:center;font-size:30px;font-weight:800;letter-spacing:6px;opacity:0;transition:opacity 1s;text-shadow:0 2px 10px #000}
  #shud .area.on{opacity:1}
  #shud .area small{display:block;width:280px;height:2px;margin:10px auto 0;background:linear-gradient(90deg,transparent,#ffe3a0,transparent)}
  #shud .hint{position:absolute;left:50%;top:16px;transform:translateX(-50%);font-size:13px;opacity:.8;background:#0006;padding:4px 12px;border-radius:10px}
  #shud .hint.hidden{display:none}
  #shud .boss .intent{float:right;font-size:14px;font-weight:500;letter-spacing:2px;color:#ffdfa3}
  #shud .boss.burning .intent{color:#ffb66b}
  #shud .boss.burning .bar i.f{background:linear-gradient(#ffb34d,#b52e19)}
  #shud .balance{height:4px;background:#100c1cb0;margin:3px 3px 0}
  #shud .balance i{display:block;height:100%;background:linear-gradient(90deg,#c98844,#ffe5a6)}
  .graveyard #prompt{padding:7px 19px 7px 12px;color:#ffe9c4;background:linear-gradient(95deg,#151321f7,#342634f2,#151321f7);border:1px solid #d1a367;border-radius:3px;box-shadow:inset 0 0 0 3px #100e1c,inset 0 0 0 4px #d7a86547,0 6px 18px #0c091989;letter-spacing:1px;text-shadow:0 2px 3px #110d1f;animation:hearthFloat 3s ease-in-out infinite;transition:filter .18s}
  .graveyard #prompt b{min-width:26px;line-height:24px;border:1px solid #ffdb8c;border-radius:50%;background:radial-gradient(#67402b,#1e1526);color:#ffe5a3;margin-right:11px;box-shadow:inset 0 0 0 2px #140e20}
  .graveyard #prompt:after,.graveyard #prompt:before{content:"";position:absolute;top:calc(50% - 4px);width:8px;height:8px;transform:rotate(45deg);box-shadow:0 0 7px #ffbf4f77;background:#edbb64;border:2px solid #5a392e}
  .graveyard #prompt:after{right:-5px} .graveyard #prompt:before{left:-5px}
  .graveyard #prompt.hovered{filter:brightness(1.26) drop-shadow(0 0 8px #f49a46c4)}
  @keyframes hearthFloat{0%,100%{translate:0 0}50%{translate:0 -4px}}
  .graveyard .panel{--choc:#ffe2ad;--mute:#d8ced0;--ink:#fff1d7;--dim:#baa58e;--gold:#ffcc75;background:linear-gradient(145deg,#242338fa,#121321fb);border:1px solid #d6af73;border-radius:10px;box-shadow:inset 0 0 0 5px #171526,inset 0 0 0 6px #b58a4b52,0 18px 48px #05041288}
  .graveyard .panel .btn{color:#ffeba9;background:#392b35;border:1px solid #b49060;border-radius:5px;box-shadow:none;-webkit-text-stroke:0}
  .graveyard .panel .btn:hover{border-color:#ffdf99;box-shadow:inset 0 0 0 28px #f6bc5924,0 0 12px #ffbc5824}
  .graveyard .panel .btn.primary{background:linear-gradient(100deg,#e4a960,#ffdf99,#d7a66b);color:#291727}
  .graveyard .panel .keys b{white-space:nowrap;color:#ffc575;background:#341f29;border:1px solid #c48748}
  .graveyard .panel .keys>div{border-color:#ffdfa325}
  .graveyard .panel .form select{background:#292139;color:#fff0bc}
  .ov-bonfire .panel{min-width:420px} .bfinfo{opacity:.85;margin:6px 0 12px;line-height:1.6}
  .bfstats{display:flex;gap:18px;margin:8px 0 12px} .bfstats div{display:flex;flex-direction:column} .bfstats span{font-size:12px;opacity:.7} .bfstats b{font-size:22px}
  .bfstats b.no{color:#ff8a7a} .bfstats b.ok{color:#a8f08a}
  .lvrow{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;margin:6px 0;border-radius:10px;background:#0002}
  .lvrow em{font-style:normal;color:#ffd27a;margin-left:6px} .lvrow small{display:block;opacity:.7}
  .ov-item .panel.itemcard{text-align:center;min-width:340px} .itemname{font-size:24px;font-weight:800;color:#ffd27a;margin-bottom:10px} .itemtext{margin-bottom:16px;line-height:1.6}
  .ov-help .intro{line-height:1.7;opacity:.9}`;
  SO.hud = function (on) {
    if (G.TEST) { SO.hudOn = on; return; }
    if (!SO.el) {
      const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      const d = document.createElement('div'); d.id = 'shud'; d.className = 'hidden';
      d.innerHTML = `<div class="bars"><div class="face" data-mood="normal">${G.ui.svgBubu ? G.ui.svgBubu() : ''}</div><div><div class="bar hp"><i class="g"></i><i class="f"></i></div><div class="bar st"><i class="g"></i><i class="f"></i></div></div></div>
        <div class="flask"><div class="ic">
          <svg viewBox="0 0 44 50" aria-hidden="true">
            <defs><linearGradient id="honey" x2="0%" y2="100%"><stop stop-color="#ffed93"/><stop offset=".36" stop-color="#ffb325"/><stop offset="1" stop-color="#b8390c"/></linearGradient></defs>
            <path d="M17 9h10v8C45 29 40 46 22 46S-1 29 17 17Z" fill="#51312b" stroke="#ffe4a1" stroke-width="2"/>
            <path d="M11 27Q16 24 22 27T34 26C41 48 2 49 11 27Z" fill="url(#honey)"/>
            <path d="M15 9h14l1 4H14ZM17 18h10M18 8V4h8v4" fill="#a55c37" stroke="#f4c16c" stroke-width="2" stroke-linejoin="round"/>
            <path d="M16 24q-5 5-4 10" fill="none" stroke="#fff7d6" stroke-width="2.4" stroke-linecap="round"/>
            <path d="M23 27l2 5 4 2-4 1-2 6-2-6-4-1 4-2Z" fill="#fff3a5"/>
          </svg></div><span>3</span></div>
        <div class="souls"><div class="add"></div><span>0</span><small>余烬</small></div>
        <div class="boss hidden"><div class="nm">守灯人<small>骨王</small><span class="intent"></span></div><div class="bar"><i class="g"></i><i class="f"></i></div><div class="balance"><i></i></div></div>
        <div class="lock hidden"></div><div class="fbars"></div>
        <div class="area"></div><div class="big"></div><div class="hint hidden">点一下画面，用鼠标转动镜头</div>`;
      (document.getElementById('ui') || document.body).appendChild(d);
      SO.el = d;
      SO.q = (s) => d.querySelector(s);
      SO.fbars = [];
      for (let k = 0; k < 8; k++) { const b = document.createElement('div'); b.className = 'fbar'; b.innerHTML = '<i></i>'; b.style.display = 'none'; SO.q('.fbars').appendChild(b); SO.fbars.push(b); }
    }
    SO.el.classList.toggle('hidden', !on);
    G.ui.root.classList.toggle('graveyard',on);
    SO.hudOn = on;
    SO.ghost = { hp: 1, st: 1, boss: 1 };
  };
  SO.bigText = function (t, cls) {
    if (!SO.el) return;
    const b = SO.q('.big');
    b.className = 'big ' + cls; b.textContent = t;
    void b.offsetWidth; b.classList.add('on');
    clearTimeout(SO.bigTimer);
    SO.bigTimer = setTimeout(() => b.classList.remove('on'), cls === 'dead' ? 2600 : 2400);
  };
  SO.areaName = function (n) {
    if (!SO.el) return;
    const a = SO.q('.area');
    a.innerHTML = `${G.ui.h.esc(n)}<small></small>`;
    a.classList.add('on'); clearTimeout(SO.areaTimer);
    SO.areaTimer = setTimeout(() => a.classList.remove('on'), 2600);
  };
  SO.soulsGain = function (n) {
    SO.gainAcc = (SO.gainAcc || 0) + n; SO.gainT = 1.8;
    if (!SO.el) return;
    const a = SO.q('.souls .add'); a.textContent = '+' + SO.gainAcc; a.classList.add('on');
  };
  const sp = { x: 0, y: 0, z: 0 };
  SO.updateHud = function (dt) {
    if (!SO.el || !SO.hudOn) return;
    const P = H(), D = SO.data(), gh = SO.ghost;
    const hk = G.clamp(P.hp / P.maxHp, 0, 1), sk = G.clamp(P.st / P.maxSt, 0, 1);
    gh.hp = hk > gh.hp ? hk : G.damp(gh.hp, hk, 2.2, dt);
    gh.st = sk > gh.st ? sk : G.damp(gh.st, sk, 4, dt);
    const hb = SO.q('.hp'), sb = SO.q('.st');
    hb.style.width = Math.round(180 + P.maxHp * 1.3) + 'px';
    sb.style.width = Math.round(150 + P.maxSt * 1.2) + 'px';
    // Transform the fills without recalculating the frame layout in combat.
    const gauge = (bar,actual,ghost) => {
      bar.children[1].style.transform = 'scaleX('+actual.toFixed(4)+')';
      bar.children[0].style.transform = 'scaleX('+ghost.toFixed(4)+')';
    };
    gauge(hb,hk,gh.hp);
    gauge(sb,sk,gh.st);
    sb.classList.toggle('low', sk < 0.25);
    const fl = SO.q('.flask'); G.ui.setText(fl.lastChild, P.flasks); fl.classList.toggle('empty', P.flasks <= 0);
    fl.classList.toggle('drinking',P.act==='drink');
    const mouse=G.input.mouse, hover=mouse.inside && !G.input.locked && !G.ui.blocking();
    fl.classList.toggle('hovered',hover && mouse.x<126 && mouse.y>window.innerHeight-104);
    hb.parentElement.parentElement.classList.toggle('hovered',hover && mouse.y<91 && mouse.x<280+P.maxHp*1.3);
    SO.gainT = (SO.gainT || 0) - dt;
    if (SO.gainT <= 0 && SO.gainAcc) { SO.gainAcc = 0; SO.q('.souls .add').classList.remove('on'); }
    SO.shownSouls = SO.shownSouls == null ? D.souls : SO.shownSouls + (D.souls - SO.shownSouls) * Math.min(1, dt * 6);
    if (Math.abs(SO.shownSouls - D.souls) < 1) SO.shownSouls = D.souls;
    G.ui.setText(SO.q('.souls span'), Math.round(SO.shownSouls));
    // boss — every boss fight, not just 守灯人: 雾钟守望者 and Boss Rush live on
    // G.next (inBoss2 / bossRush), 沉钟巨像 on G.r3, so the bar must watch all three flags.
    const B = G.foes.boss, bb = SO.q('.boss');
    const anyBoss = SO.inBoss || (G.next && (G.next.inBoss2 || G.next.bossRush)) || (G.r3 && G.r3.inBoss);
    if (B && B.alive && anyBoss) {
      bb.classList.remove('hidden');
      const k = B.hp / B.maxHp;
      const nm=bb.querySelector('.nm');
      if (nm.firstChild.textContent!==B.def.name) {
        nm.firstChild.textContent=B.def.name;
        nm.querySelector('small').textContent=B.def.title;
      }
      const intent = B.type==='owl' ? G.owl.intent(B)
        : B.state==='vigil' ? '三灯落烬  ' + (B.marks?.length || 0) + ' / 3'
        : G.foes.canRiposte(B) ? '破防 · 靠近处决'
        : B.type==='bellkeeper' ? (B.state==='windup' && B.pending==='sweep' ? '横扫前摇 · 看地面圈'
          : B.state==='windup' ? '砸地前摇 · 离开红圈' : B.leap ? '跃起砸落 · 离开落点'
          : B.state==='stagger' || B.state==='parried' ? '钟声停了 · 反击'
          : B.phase===2 ? '第二阶段 · 雾钟狂鸣' : '第一阶段 · 钟里的影子')
        : B.type==='colossus' ? (B.state==='stuck' ? '钟卡住了 · 打胸口'
          : B.state==='crouch' || B.state==='air' ? '跳砸来了 · 离开落点'
          : B.state==='sweepW' ? '横扫前摇 · 可以弹反' : B.state==='slamW' ? '砸地前摇 · 离开红圈'
          : B.state==='tossW' || B.state==='tossOut' || B.state==='tossHold' || B.state==='tossBack' ? '甩锤 · 注意回程'
          : B.state==='tollW' ? '钟声波 · 翻滚穿过波纹' : B.state==='crack' ? '钟裂开了 · 烬心露出'
          : B.state==='stagger' || B.state==='parried' ? '巨像停住了 · 反击'
          : B.phase===2 ? '第二阶段 · 沉钟震怒' : '第一阶段 · 水城守望')
        : B.state==='stagger' ? '灯灭 · 反击'
        : B.state==='attack' && B.atk && B.atk.leap ? '陨星重劈' : B.phase===2 ? '第二阶段 · 燃魂' : '第一阶段 · 守夜';
      const label=bb.querySelector('.intent');
      if (label.textContent!==intent) label.textContent=intent;
      bb.querySelector('.balance i').style.width=G.clamp(B.poise/B.def.poise,0,1)*100+'%';
      bb.classList.toggle('burning', B.phase===2);
      gh.boss = k > gh.boss ? k : G.damp(gh.boss, k, 2, dt);
      bb.querySelector('i.f').style.width = k * 100 + '%'; bb.querySelector('i.g').style.width = gh.boss * 100 + '%';
    } else bb.classList.add('hidden');
    // lock reticle
    const lk = SO.q('.lock');
    if (P.lock && P.lock.alive && G.fx.toScreen(P.lock.x, 1.15 * P.lock.def.scale, P.lock.z, sp)) {
      lk.classList.remove('hidden'); lk.style.left = sp.x + 'px'; lk.style.top = sp.y + 'px';
    } else lk.classList.add('hidden');
    // small bars over hurt foes
    let bi = 0;
    for (const f of G.foes.list) {
      if (bi >= SO.fbars.length) break;
      if (!f.alive || f.def.boss || f.hp >= f.maxHp) continue;
      if (Math.hypot(f.x - P.x, f.z - P.z) > 18) continue;
      if (!G.fx.toScreen(f.x, 2.3 * f.def.scale, f.z, sp)) continue;
      const b = SO.fbars[bi++];
      b.style.display = 'block'; b.style.left = sp.x + 'px'; b.style.top = sp.y + 'px';
      b.firstChild.style.width = (f.hp / f.maxHp) * 100 + '%';
    }
    for (; bi < SO.fbars.length; bi++) if (SO.fbars[bi].style.display !== 'none') SO.fbars[bi].style.display = 'none';
    const hint = SO.q('.hint');
    const tip = G.input.touch?.shown ? '左摇杆移动 · 拖动右半屏转动镜头'
      : G.input.pad?.active ? '右摇杆转动视角 · 按下锁定敌人 · 菜单键暂停' : '点一下画面，用鼠标转动镜头';
    if (hint.textContent !== tip) hint.textContent = tip;
    // the mouse hint goes away once the mouse has been locked, and every hint after 25 seconds of play
    if (G.input.locked) SO.everLocked = true;
    SO.hintT = (SO.hintT || 0) + (G.ui.blocking() ? 0 : dt);
    hint.classList.toggle('hidden', anyBoss || G.input.locked || (SO.everLocked && !G.input.pad?.active) || G.ui.blocking() || SO.hintT > 25 || D.time > 90);
  };
})();
