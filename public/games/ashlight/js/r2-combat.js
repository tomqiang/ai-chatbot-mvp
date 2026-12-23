// 烬灯 ASHLIGHT round 2 stage 4 — combat depth.
// Weapon skills (T key / touch 战技 button, stamina + cooldown), backstab crits,
// bleed & freeze buildup with per-foe resistance, unified riposte-window prompt,
// and a full 3-boss Boss Rush arena (keeper -> bellkeeper -> owl) with a reward charm.
// Souls weapons are blade/spear/daggers; hooks/maul skills are defined too so the
// roguelike weapon set shares the same table if it ever equips in souls mode.
(function () {
  const G = window.G;
  const N = G.next;
  const R2 = (G.r2 = G.r2 || {});
  const C = (R2.combat = { cd: 0, promptT: 0 });

  C.SKILLS = {
    blade:   { name: '灯刃旋斩', cd: 6, stam: 30, move: { dur: 0.85, hit: [0.3, 0.62], dmg: 58, stam: 0, arc: 360, reach: 3.4, kind: 'slashR', lunge: 1.2, poise: 30, knock: 9, heavy: true, stop: 0.7 } },
    hooks:   { name: '双钩连舞', cd: 5, stam: 26, move: { dur: 0.95, hit: [0.22, 0.7], dmg: 46, stam: 0, arc: 300, reach: 3.0, kind: 'slashL', lunge: 3.4, poise: 22, knock: 6, stop: 0.68 } },
    maul:    { name: '重锤地震', cd: 9, stam: 40, move: { dur: 1.2, hit: [0.55, 0.72], dmg: 88, stam: 0, arc: 360, reach: 3.8, kind: 'heavy', lunge: 1.0, poise: 70, knock: 18, heavy: true, stop: 0.78 } },
    spear:   { name: '长矛冲锋', cd: 6, stam: 28, move: { dur: 0.8, hit: [0.25, 0.6], dmg: 64, stam: 0, arc: 50, reach: 4.6, kind: 'thrust', lunge: 13, poise: 36, knock: 12, heavy: true, stop: 0.66 } },
    daggers: { name: '双匕瞬步', cd: 5, stam: 22, blink: true, move: { dur: 0.62, hit: [0.2, 0.42], dmg: 52, stam: 0, arc: 160, reach: 2.8, kind: 'slashL', lunge: 2.0, poise: 16, knock: 4, stop: 0.6 } },
  };
  // status resistance multipliers by foe type (1 = normal buildup, 0 = immune)
  C.RESIST = {
    bleed: { boss: 0.35, bellkeeper: 0.35, owl: 0.25, brute: 0.6, ghost: 0, warrior: 0.8 },
    freeze: { boss: 0.4, bellkeeper: 0.5, owl: 0.3, ghost: 0.6, charger: 0.8, spitterPlant: 0 },
  };
  C.isBackstab = (foeFacing, angFoeToHero) => Math.abs(G.angDiff(foeFacing, angFoeToHero)) > 2.25;
  C.buildupFor = (weapon) => weapon === 'daggers' || weapon === 'hooks' ? { bleed: 34 }
    : weapon === 'spear' ? { bleed: 18, freeze: 14 }
    : weapon === 'maul' ? { freeze: 10 } : { freeze: 22 };

  if (G.heroCtl && G.heroCtl.MOVES) {
    for (const id in C.SKILLS) G.heroCtl.MOVES['skill_' + id] = C.SKILLS[id].move;
  }

  C.trySkill = function () {
    const H = G.hero, e = N.ext();
    const id = C.SKILLS[e.weapon] ? e.weapon : 'blade';
    const sk = C.SKILLS[id];
    if (C.cd > 0) { G.audio.play('deny', 0.35); return false; }
    if (H.st < sk.stam) { G.audio.play('deny', 0.4); G.ui.toast('精力不够放战技'); return false; }
    if (H.act !== 'free' && H.act !== 'roll') return false;
    H.st -= sk.stam; H.stDelay = 0.55;
    C.cd = sk.cd;
    if (sk.blink && H.lock && H.lock.alive) {
      const f = H.lock, a = f.facing + Math.PI;
      G.world.move(G.world.level, H, f.x + Math.sin(a) * (f.r + 1.5) - H.x, f.z + Math.cos(a) * (f.r + 1.5) - H.z);
      H.facing = G.angTo(H.x, H.z, f.x, f.z);
      H.iframes = Math.max(H.iframes || 0, 0.45);
      G.fx.burst(H.x, 1.1, H.z, G.hex('#b8e6ff'), { n: 22, speed: 6, up: 1, life: 0.45, size: 0.24, grav: 0 });
    }
    const face = H.lock && H.lock.alive ? G.angTo(H.x, H.z, H.lock.x, H.lock.z) : H.facing;
    G.heroCtl._start.move('skill_' + id, face);
    G.ui.toast('战技 · ' + sk.name);
    G.audio.play('crit', 0.7);
    G.fx.ring(H.x, H.z, 0.5, sk.move.reach, 0.5, G.hex('#ffd9a0'), 1, 0.5);
    return true;
  };

  // backstab + status buildup layered onto every foe hit
  const _damage = G.foes.damage;
  G.foes.damage = function (f, dmg, o) {
    o = o || {};
    const H = G.hero;
    let backstab = false;
    if (!o.riposte && !f.def.boss && f.alive && H) {
      backstab = C.isBackstab(f.facing, G.angTo(f.x, f.z, H.x, H.z));
      if (backstab) {
        dmg *= 2.2;
        G.fx.number(f.x, 2.6 * f.def.scale, f.z, '背刺!', 'crit');
        G.audio.play('crit', 0.8);
      }
    }
    const r = _damage(f, dmg, o);
    if (r && r !== 'blocked' && r !== 'dodged' && f.alive) C.applyStatus(f, backstab);
    return r;
  };

  C.applyStatus = function (f, backstab) {
    const e = N.ext();
    const add = C.buildupFor(e.weapon);
    f._status = f._status || { bleed: 0, freeze: 0 };
    for (const kind of ['bleed', 'freeze']) {
      if (!add[kind]) continue;
      const resist = (C.RESIST[kind][f.type] != null ? C.RESIST[kind][f.type] : 1);
      if (!resist) continue;
      f._status[kind] += add[kind] * resist * (backstab ? 1.6 : 1);
      if (f._status[kind] >= 100) {
        f._status[kind] = 0;
        if (kind === 'bleed') {
          const burst = Math.round(f.maxHp * 0.12);
          G.fx.number(f.x, 2.8 * f.def.scale, f.z, '出血 ' + burst, 'crit');
          G.fx.burst(f.x, 1.4, f.z, G.hex('#ff5a6a'), { n: 30, speed: 8, up: 1, life: 0.6, size: 0.26, grav: 10 });
          _damage(f, burst, { poise: 0, knock: 2 });
        } else {
          G.fx.number(f.x, 2.8 * f.def.scale, f.z, '冻结!', 'crit');
          G.fx.burst(f.x, 1.4, f.z, G.hex('#aee6ff'), { n: 30, speed: 6, up: 0.6, life: 0.7, size: 0.26, grav: 4 });
          if (!f.def.boss) { f.state = 'stagger'; f.t = 0; f.stunDur = 1.6; }
          else { f.poise -= 40; }
        }
        G.audio.play('crit', 0.9);
      }
    }
  };

  // ---------------------------------------------------------------- boss rush arena
  const tw = (t) => G.world.toWorld(t);
  N.startBossRush = function () {
    N.bossRush = { stage: 0, t0: performance.now(), from: { x: G.hero.x, z: G.hero.z } };
    const four = !!(G.r3 && G.r3.rushFight && G.souls.level && G.souls.level._region3);
    N.bossRush.fights = four ? 4 : 3;
    G.ui.toast(four ? 'Boss Rush 四连战：守灯人 → 雾钟守望者 → 蚀月天鸮 → 沉钟巨像' : 'Boss Rush 三连战：守灯人 → 雾钟守望者 → 蚀月天鸮', 'good');
    const L = G.souls.level, r = L.rooms[8];
    G.hero.hp = G.hero.maxHp; G.hero.flasks = Math.max(G.hero.flasks, 4);
    const b = G.foes.spawn({ type: 'boss', x: tw(r.cx), z: tw(r.cy), room: 8, facing: Math.PI });
    b.rush = true; b.aggro = true; G.ui.setBoss(b);
    G.hero.x = tw(r.cx); G.hero.z = tw(r.cy) - 10;
  };
  N.bossRushNext = function () {
    const br = N.bossRush; if (!br) return;
    br.stage++;
    const L = G.souls.level;
    G.hero.hp = Math.min(G.hero.maxHp, G.hero.hp + G.hero.maxHp * 0.5);
    G.hero.flasks = Math.max(G.hero.flasks, 3);
    if (br.stage === 1) {
      const r = L.rooms[17];
      G.hero.x = tw(r.cx); G.hero.z = tw(r.cy) - 9;
      const b = N.spawnNew('bellkeeper', tw(r.cx), tw(r.cy) + 4, 17, null);
      b.rush = true; b.aggro = true; G.ui.setBoss(b); N.inBoss2 = true;
      G.ui.toast('Boss Rush 第二战：雾钟守望者（回复半血）', 'warn');
    } else if (br.stage === 2) {
      N.inBoss2 = false;
      const r = L.rooms[8];
      G.hero.x = tw(r.cx); G.hero.z = tw(r.cy) - 10;
      const b = G.foes.spawn({ type: 'owl', x: tw(r.cx), z: tw(r.cy) + 3, room: 8, facing: Math.PI });
      b.rush = true; b.aggro = true; G.ui.setBoss(b);
      G.ui.toast(br.fights === 4 ? 'Boss Rush 第三战：蚀月天鸮（回复半血）' : 'Boss Rush 决战：蚀月天鸮（回复半血）', 'warn');
    } else if (br.stage === 3 && br.fights === 4) {
      // the last and heaviest fight: 沉钟巨像 in the flooded arena of 沉钟水城
      N.inBoss2 = false;
      const b = G.r3.rushFight();
      if (b) G.ui.toast('Boss Rush 决战：沉钟巨像（回复半血）', 'warn');
    } else {
      const secs = Math.round((performance.now() - br.t0) / 1000);
      const e = N.ext();
      // the four-fight rush keeps its own best time; the old three-fight record stays as it was
      if (br.fights === 4) { if (!e.bossRush4Best || secs < e.bossRush4Best) e.bossRush4Best = secs; }
      else if (!e.bossRushBest || secs < e.bossRushBest) e.bossRushBest = secs;
      if (!e.charmsOwned.includes('charm_rush')) {
        e.charmsOwned.push('charm_rush');
        G.ui.toast('获得护符：连战之证（战技冷却 -35%）', 'good');
      }
      N.bossRush = null; N.achieve('bossrush'); N.save();
      G.ui.toast('Boss Rush ' + (br.fights === 4 ? '四' : '三') + '连战通关！用时 ' + secs + ' 秒', 'good');
      G.ui.setBoss(null);
      G.souls.bigText && G.souls.bigText('连战连捷', 'win');
      N.later(4, () => { if (G.souls.active && G.hero.alive && G.souls.toBonfire) G.souls.toBonfire(); });
    }
  };
  if (!N.CHARMS.some((c) => c.id === 'charm_rush'))
    N.CHARMS.push({ id: 'charm_rush', name: '连战之证', desc: '战技冷却 -35%（通关 Boss Rush 的奖励）', icon: '战', fx: { skillCdMul: 0.65 } });

  // ---------------------------------------------------------------- per-frame
  const _tick = N.tick;
  N.tick = function (dt, L) {
    _tick(dt, L);
    if (!G.souls.active || G.TEST) return;
    if (C.cd > 0) {
      const e = N.ext();
      const mul = e.charmsEq && e.charmsEq.includes('charm_rush') ? 1 / 0.65 : 1;
      C.cd -= dt * mul;
    }
    if (G.input && G.input.codeHit && G.input.codeHit('KeyT')) C.trySkill();
    // unified execution-window prompt
    C.promptT -= dt;
    if (C.promptT <= 0) {
      C.promptT = 0.5;
      const H = G.hero;
      const t = G.foes.list.find((f) => G.foes.canRiposte(f) && Math.hypot(f.x - H.x, f.z - H.z) < 5);
      if (t) G.ui.toast('处决窗口：靠近按攻击处决 ' + t.def.name, 'good');
    }
  };
})();
