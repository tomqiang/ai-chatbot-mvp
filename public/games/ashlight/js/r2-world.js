// 烬灯 ASHLIGHT round 2 stage 5 — world completeness.
// Climbable bell tower (stairs up, tower-top chest + lore, shortcut elevator),
// a hidden cave pocket behind the secret room guarded by an elite, NPCs gathering
// at camp after the bell falls, and the lit/dark ending choice at the bell.
(function () {
  const G = window.G;
  const N = G.next;
  const R2 = (G.r2 = G.r2 || {});
  const W = (R2.world = {});
  const tw = (t) => G.world.toWorld(t);
  const addIt = (o) => G.game._.addInteract(Object.assign({ persistent: true, meshes: [] }, o));

  if (!N.ACHIEVEMENTS.some((a) => a.id === 'dark_end'))
    N.ACHIEVEMENTS.push({ id: 'dark_end', name: '长夜无灯', desc: '达成熄灯结局' });

  function teleport(room, dx, dy, toast) {
    const L = G.souls.level, r = L.rooms[room];
    if (!r) return;
    G.hero.x = tw(r.cx + (dx || 0)); G.hero.z = tw(r.cy + (dy || 0));
    G.hero.vx = G.hero.vz = 0; G.hero.lock = null;
    if (G.game._.snapCamera) G.game._.snapCamera();
    G.audio.play('dash', 0.6);
    G.fx.burst(G.hero.x, 1.2, G.hero.z, G.hex('#ffd9a0'), { n: 26, speed: 5, up: 1.4, life: 0.7, size: 0.28, grav: -1 });
    if (toast) G.ui.toast(toast, 'good');
  }
  W.teleport = teleport;

  W.build = function () {
    const L = G.souls.level;
    if (!L || !L.rooms[16]) return;
    const e = N.ext();
    const at = (room, dx, dy) => { const r = L.rooms[room]; return [tw(r.cx + dx), tw(r.cy + dy)]; };
    const point = (room, dx, dy, label, use, kind) => {
      const [x, z] = at(room, dx, dy);
      return addIt({ kind: kind || 'r2world', x, z, r: 2.6, h: 2.6, label, use });
    };

    // ---- bell tower: stairs up from the forecourt, chest + lore on top, elevator down
    point(16, 4, 3.4, '登上钟塔（楼梯）', () => teleport(20, 0, 3.2, '钟塔顶层：雾在脚下，钟声在头顶'));
    point(20, -4, 3.4, '捷径电梯：下到钟塔前庭', () => teleport(16, 3, 2.4, '电梯吱呀着落回前庭'));
    point(20, 3.6, -3.6, e.towerTop ? '塔顶宝箱（已开启）' : '开启塔顶宝箱', () => {
      if (e.towerTop) { G.ui.toast('宝箱空了，塔顶的风还在吹'); return; }
      e.towerTop = true; e.mats += 2; e.consumables.oil += 1; N.save();
      G.audio.play('relic');
      G.ui.toast('塔顶宝箱：余烬钢 ×2、灯油 ×1。刻字：「钟不是为雾敲的，是为回家的人。」', 'good');
    });
    point(12, -4.4, 3.4, '捷径电梯：直达钟塔前庭', () => {
      if (!e.towerTop) { G.ui.toast('电梯停在塔顶，先从钟塔楼梯上去启动它'); return; }
      teleport(16, 3, 2.4, '捷径电梯把你送到钟塔前庭');
    });

    // ---- hidden cave pocket off the secret room, elite guarding the loot
    point(19, -4.2, -3.4, '钻进树洞深处', () => {
      teleport(18, -4.6, -4.2, '树洞深处别有洞天，岩壁上嵌着铁栅');
      if (R2.scene && R2.scene.spawn) {
        const [gx, gz] = at(18, 0, -5.2);
        R2.scene.spawn('cave_gate_metal_bars', gx, gz, 0.91, 0, 0);
        const [wx, wz] = at(18, -5.2, 0);
        R2.scene.spawn('cave_template_wall', wx, wz, 1, Math.PI / 2, 0);
      }
      if (!e.caveLoot && !W._caveElite) {
        const [ex, ez] = at(18, 2.5, -3);
        W._caveElite = N.spawnNew('charger', ex, ez, 18, 'swift');
        if (W._caveElite) { W._caveElite.aggro = true; G.ui.toast('洞穴精英 · 迅捷冲锋兽守着宝物！', 'warn'); }
      }
    });
    point(18, 4.6, -4.2, e.caveLoot ? '洞穴宝箱（已开启）' : '开启洞穴宝箱', () => {
      if (W._caveElite && W._caveElite.alive) { G.ui.toast('精英还守着，先打倒它'); return; }
      if (e.caveLoot) { G.ui.toast('宝箱空了，只剩岩壁滴水声'); return; }
      e.caveLoot = true; e.mats += 1; e.consumables.firepot += 2; N.save();
      G.audio.play('relic');
      G.ui.toast('洞穴宝箱：余烬钢 ×1、火壶 ×2', 'good');
    });
    point(18, -4.6, -5.4, '爬出树洞', () => teleport(19, -3.2, -2.4, '回到隐藏房间'));

    // ---- NPCs gather at camp after the bell falls
    point(0, 0, -4.6, e.bellDead ? '和聚集在营地的大家聊聊' : '营地公告板', () => {
      if (!e.bellDead) { G.ui.toast('公告板：「雾钟停歇之日，大家回营地喝一杯。」'); return; }
      const lines = [
        '铁匠老炉：「钟停了，我这锤子也能歇歇了。你的灯，擦得真亮。」',
        '游商阿雾：「雾散了路就通了，下次进货给你打八折。」',
        '流浪骑士：「队长安息了。布布，谢谢你提着灯走完这条路。」',
        '一二：「大家都在！今晚营地有热汤喝啦！」',
      ];
      W._campLine = ((W._campLine || 0) + 1) % lines.length;
      G.ui.toast(lines[W._campLine], 'good');
      if (!e.npcCamp) { e.npcCamp = true; N.save(); }
    });

    // ---- ending choice at the bell
    const endingReady = () => e.bellDead && !e.ending;
    point(17, -2.6, -5.2, '点灯：让雾散之夜降临', () => {
      if (!e.bellDead) { G.ui.toast('雾钟还在响，先让守望者安息'); return; }
      if (e.ending) { G.ui.toast('结局已定：' + (e.ending === 'lit' ? '雾散之夜' : '长夜无灯')); return; }
      e.ending = 'lit';
      if (N.hiddenEndingReady(e)) { e.hiddenEnd = true; N.achieve('hidden_end'); }
      N.save();
      G.souls.bigText && G.souls.bigText('雾散之夜', 'win');
      G.ui.toast('你点亮了大钟下的灯。雾退开，星星一颗颗回来。一二：「布布，我们把光找回来了！」', 'good');
    });
    point(17, 2.6, -5.2, '熄灯：让长夜安静下来', () => {
      if (!e.bellDead) { G.ui.toast('雾钟还在响，先让守望者安息'); return; }
      if (e.ending) { G.ui.toast('结局已定：' + (e.ending === 'lit' ? '雾散之夜' : '长夜无灯')); return; }
      e.ending = 'dark'; N.achieve('dark_end'); N.save();
      G.souls.bigText && G.souls.bigText('长夜无灯', 'dead');
      G.ui.toast('你吹熄了灯。雾合拢过来，像一床厚被子。一二小声说：「没关系，我陪你等天亮。」', 'warn');
    });
    W._endingReady = endingReady;
  };

  // move NPC models to camp once the bell has fallen (checked lazily each entry)
  W.gatherNpcs = function () {
    const e = N.ext();
    if (!e.bellDead || !N.assets || !N.assets.roots || !G.souls.level) return;
    const L = G.souls.level, r = L.rooms[0];
    if (!r) return;
    const spots = { npc_mage: [-2.6, -3.4], npc_rogue: [2.6, -3.4], npc_knight: [0, -5.6] };
    for (const entry of N.assets.roots) {
      const s = spots[entry.key];
      if (!s || entry._camped) continue;
      entry._camped = true;
      entry.x = tw(r.cx + s[0]); entry.z = tw(r.cy + s[1]);
      entry.root.position.x = entry.x; entry.root.position.z = entry.z;
    }
  };

  const _start = G.souls.start;
  G.souls.start = function (newGame, trialPhase, owl) {
    W._caveElite = null;
    _start(newGame, trialPhase, owl);
    W.build();
  };
  const _tick = N.tick;
  let gatherT = 0;
  N.tick = function (dt, L) {
    _tick(dt, L);
    gatherT -= dt;
    if (gatherT <= 0) { gatherT = 2; W.gatherNpcs(); }
  };
})();
