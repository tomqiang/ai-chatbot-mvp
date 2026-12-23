// 烬灯 ASHLIGHT — expansion UI: smith / merchant / weapons / charms / consumables /
// achievements & bestiary / accessibility / photo mode / NG+ / boss rush / credits.
(function () {
  const G = window.G;
  const N = G.next;
  const U = () => G.ui;
  const h = () => G.ui.h;
  const D = () => G.souls.data();
  const ext = () => N.ext();
  const UI = (N.ui = {});

  function panel(name, title, sub, build) {
    G.input.unlock && G.input.unlock();
    return U().open(name, (p, o) => {
      const draw = () => {
        p.innerHTML = '<h2>' + title + '</h2>' + (sub ? '<div class="sub">' + sub() + '</div>' : '') + '<div class="menu"></div>';
        build(h().$('.menu', p), draw, o);
        h().$('.menu', p).appendChild(h().btn('返回', '', () => U().close(o)));
      };
      draw();
    });
  }

  UI.weapons = function () {
    panel('nxweapons', '武器', () => '余烬 ' + D().souls + ' · 余烬钢 ' + ext().mats, (m, draw) => {
      const e = ext();
      for (const id of e.weaponsOwned) {
        const w = N.WEAPONS2[id], lv = e.weaponLv[id] || 0;
        const cur = e.weapon === id;
        m.appendChild(h().btn((cur ? '● ' : '') + w.name + (lv ? ' +' + lv : '') + '<small>' + w.desc + '</small>', cur ? 'primary' : '', () => {
          e.weapon = id; N.save(); N.applyWeapon(); G.audio.play('ui'); draw();
        }));
      }
      m.appendChild(h().btn('找铁匠强化<small>在营地铁匠老炉处，或点这里直接强化当前武器</small>', '', () => UI.smith()));
    });
  };

  UI.smith = function () {
    panel('nxsmith', '铁匠老炉', () => '「余烬钢拿来，我给你敲亮。」余烬 ' + D().souls + ' · 余烬钢 ' + ext().mats, (m, draw) => {
      const e = ext();
      for (const id of e.weaponsOwned) {
        const w = N.WEAPONS2[id], lv = e.weaponLv[id] || 0;
        const cost = N.upgradeCost(lv);
        const label = cost
          ? '强化 ' + w.name + ' +' + lv + ' → +' + (lv + 1) + '<small>' + cost.souls + ' 余烬 + ' + cost.mats + ' 余烬钢 · 伤害 ×' + N.weaponDmgMul(lv + 1).toFixed(2) + '</small>'
          : w.name + ' 已强化到顶 +' + lv;
        m.appendChild(h().btn(label, cost ? '' : 'off', () => {
          if (!cost) return;
          if (D().souls < cost.souls || e.mats < cost.mats) { G.audio.play('deny'); U().toast('余烬或余烬钢不够（精英怪掉余烬钢）'); return; }
          D().souls -= cost.souls; e.mats -= cost.mats; e.weaponLv[id] = lv + 1;
          N.save(); N.applyWeapon(); G.audio.play('relic');
          U().toast(w.name + ' 强化到 +' + (lv + 1) + '！', 'good');
          if (lv + 1 >= 3) N.achieve('upgrade3');
          draw();
        }));
      }
      m.appendChild(h().btn('洗点<small>' + N.RESPEC_COST + ' 余烬，重置体力/耐力/力量，升级花掉的余烬全部退回</small>', '', () => {
        if (!N.respecRefund(D().lv)) { G.audio.play('deny'); U().toast('还没有加过点'); return; }
        if (D().souls < N.RESPEC_COST) { G.audio.play('deny'); U().toast('余烬不够'); return; }
        D().souls -= N.RESPEC_COST;
        const back = N.respecRefund(D().lv);
        D().lv = { vit: 0, end: 0, str: 0 };
        D().souls += back;
        G.hero.lv = D().lv; G.souls.respawnStats();
        N.save(); G.audio.play('relic'); U().toast('洗点完成，退回 ' + back + ' 余烬，去篝火重新加点', 'good'); draw();
      }));
    });
  };

  // what the bonfire charged for these levels: the price depends only on the total level
  N.respecRefund = function (lv) {
    const top = 1 + (lv.vit || 0) + (lv.end || 0) + (lv.str || 0);
    let sum = 0;
    for (let l = 1; l < top && sum < 1e12; l++) sum += G.souls.levelCost(l);
    return sum;
  };

  UI.merchant = function () {
    panel('nxmerchant', '游商阿雾', () => '「雾里做生意，童叟无欺。」余烬 ' + D().souls, (m, draw) => {
      const e = ext();
      for (const c of N.CONSUMABLES) {
        m.appendChild(h().btn(c.name + ' ×' + e.consumables[c.id] + '<small>' + c.desc + ' · ' + c.price + ' 余烬</small>', '', () => {
          if (D().souls < c.price) { G.audio.play('deny'); U().toast('余烬不够'); return; }
          D().souls -= c.price; e.consumables[c.id]++; N.save(); G.audio.play('relic'); draw();
        }));
      }
      for (const ch of N.CHARMS) {
        if (e.charmsOwned.includes(ch.id)) continue;
        m.appendChild(h().btn('护符：' + ch.name + '<small>' + ch.desc + ' · 900 余烬</small>', '', () => {
          if (D().souls < 900) { G.audio.play('deny'); U().toast('余烬不够'); return; }
          D().souls -= 900; e.charmsOwned.push(ch.id); N.save(); G.audio.play('relic');
          U().toast('获得护符：' + ch.name, 'good');
          if (e.charmsOwned.length >= N.CHARMS.length) N.achieve('collector');
          draw();
        }));
      }
    });
  };

  UI.charms = function () {
    panel('nxcharms', '护符（装备 2 件）', () => '已装备：' + (ext().charmsEq.map((id) => (N.CHARMS.find((c) => c.id === id) || {}).name).join('、') || '无'), (m, draw) => {
      const e = ext();
      if (!e.charmsOwned.length) m.appendChild(h().el('p', '', '还没有护符。雾林宝箱、商人和流浪骑士那里都有。'));
      for (const id of e.charmsOwned) {
        const c = N.CHARMS.find((x) => x.id === id); if (!c) continue;
        const on = e.charmsEq.includes(id);
        m.appendChild(h().btn((on ? '● ' : '') + c.icon + ' ' + c.name + '<small>' + c.desc + '</small>', on ? 'primary' : '', () => {
          if (on) e.charmsEq = e.charmsEq.filter((x) => x !== id);
          else { if (e.charmsEq.length >= 2) e.charmsEq.shift(); e.charmsEq.push(id); }
          N.save(); G.audio.play('ui'); draw();
        }));
      }
    });
  };

  UI.consumables = function () {
    panel('nxitems', '消耗品', () => '战斗中也可以从暂停菜单使用', (m, draw) => {
      const e = ext();
      for (const c of N.CONSUMABLES) {
        m.appendChild(h().btn(c.icon + ' ' + c.name + ' ×' + e.consumables[c.id] + '<small>' + c.desc + '</small>',
          e.consumables[c.id] ? '' : 'off', () => { if (N.useConsumable(c.id)) { U().closeAll(); } draw(); }));
      }
    });
  };

  UI.codex = function () {
    panel('nxcodex', '图鉴与成就', () => '石灯 ' + ext().lamps.length + '/5 · 成就 ' + ext().achievements.length + '/' + N.ACHIEVEMENTS.length, (m) => {
      const e = ext();
      m.appendChild(h().el('h3', '', '怪物图鉴'));
      for (const id in N.BESTIARY) {
        const seen = e.bestiarySeen.includes(id);
        const name = (N.NEW_FOES[id] && N.NEW_FOES[id].name) || id;
        m.appendChild(h().el('p', '', (seen ? '◆ ' + name + '：' + N.BESTIARY[id] : '◇ ？？？')));
      }
      m.appendChild(h().el('h3', '', '成就'));
      for (const a of N.ACHIEVEMENTS) {
        m.appendChild(h().el('p', '', (e.achievements.includes(a.id) ? '★ ' : '☆ ') + a.name + ' — ' + a.desc));
      }
      m.appendChild(h().el('h3', '', '收集'));
      m.appendChild(h().el('p', '', '石碑 ' + e.loreRead.length + '/' + N.LORE.length + ' · 护符 ' + e.charmsOwned.length + '/' + N.CHARMS.length +
        ' · 武器 ' + e.weaponsOwned.length + '/3 · 二周目 +' + e.ng + (e.bossRush4Best ? ' · Boss Rush 四连战最佳 ' + e.bossRush4Best + ' 秒' : '') + (e.bossRushBest ? ' · 三连战旧纪录 ' + e.bossRushBest + ' 秒' : '')));
    });
  };

  UI.a11y = function () {
    panel('nxa11y', '无障碍与氛围', null, (m, draw) => {
      const e = ext(), a = e.a11y;
      const cycle = (label, val, opts, fn) => m.appendChild(h().btn(label + '：' + val, '', () => { fn(); N.save(); draw(); }));
      cycle('受伤倍率', a.dmgTaken + '×', null, () => { a.dmgTaken = a.dmgTaken >= 1 ? 0.6 : a.dmgTaken >= 0.6 ? 0.35 : 1; });
      cycle('震屏', a.shake ? '开' : '关', null, () => { a.shake = !a.shake; G.save.settings.shake = a.shake; });
      cycle('自动锁定', a.autoLock ? '开' : '关', null, () => { a.autoLock = !a.autoLock; });
      cycle('触屏布局', a.touchLayout === 'right' ? '右手' : '左手', null, () => { a.touchLayout = a.touchLayout === 'right' ? 'left' : 'right'; document.body.classList.toggle('touch-left', a.touchLayout === 'left'); });
      cycle('天气', { auto: '自动', rain: '雨', leaves: '落叶', snow: '雪', fog: '雾' }[e.weather] || e.weather, null, () => {
        const order = ['auto', 'rain', 'leaves', 'snow', 'fog'];
        e.weather = order[(order.indexOf(e.weather) + 1) % order.length];
      });
      m.appendChild(h().btn('拍照模式<small>隐藏 HUD，再点一次恢复</small>', '', () => UI.photo()));
      m.appendChild(h().btn('素材致谢 CREDITS', '', () => UI.credits()));
    });
  };

  UI.photo = function () {
    const e = ext();
    e.photo = !e.photo; N.save();
    // hide every HUD layer (classic #hud, souls #shud, touch controls, prompts/toasts/banner/
    // world labels) via body.photo-mode CSS; a small exit chip stays so touch users can leave
    document.body.classList.toggle('photo-mode', e.photo);
    let exit = document.getElementById('photo-exit');
    if (!exit) {
      exit = document.createElement('button');
      exit.id = 'photo-exit'; exit.type = 'button'; exit.textContent = '退出拍照';
      exit.addEventListener('click', () => UI.photo());
      document.body.appendChild(exit);
    }
    U().closeAll();
    if (!e.photo) U().toast('HUD 已恢复');
  };

  UI.credits = function () {
    panel('nxcredits', '素材致谢', null, (m) => {
      const lines = [
        'KayKit Dungeon / Skeletons / Adventurers / Character Animations / Halloween Bits / Forest Nature — Kay Lousberg，CC0',
        'Quaternius Ultimate Monsters / Universal Animation Library — Quaternius，CC0',
        'Kenney Graveyard / Castle / Modular Cave / Nature / Fantasy Town / 音效与粒子包 — Kenney，CC0',
        'game-icons.net 图标 — CC BY 3.0（作者见 assets/next/CREDITS.md）',
        'Cinzel / Noto Serif SC 字体 — Google Fonts，SIL OFL',
        'Dark Cavern Ambient 环境音 — OpenGameArt，CC0',
        'Poly Haven 夜空 HDRI — CC0',
        '完整清单：public/games/ashlight/assets/next/CREDITS.md',
      ];
      for (const s of lines) m.appendChild(h().el('p', '', s));
    });
  };

  UI.leaveMessage = function () {
    panel('nxmsg', '留下留言', () => '给未来的布布（也是给自己）', (m) => {
      for (const t of N.MESSAGE_TEMPLATES) {
        m.appendChild(h().btn('「' + t + '」', '', () => {
          const e = ext();
          e.messages.push({ x: G.hero.x, z: G.hero.z, text: t });
          if (e.messages.length > 24) e.messages.shift();
          N.save(); U().closeAll(); U().toast('留言留下了', 'good'); G.audio.play('relic', 0.7);
        }));
      }
    });
  };

  UI.ngPlus = function () {
    const e = ext();
    panel('nxng', '二周目', () => '当前周目 +' + e.ng + '。进入二周目：敌人更强、余烬更多，篝火与收集保留，Boss 复活。', (m, draw) => {
      m.appendChild(h().confirmBtn('进入二周目 +' + (e.ng + 1), '确定？Boss 将复活', 'primary', () => {
        e.ng++; D().bossDead = false; e.bellDead = false;
        D().lit = D().lit.filter((r) => r !== 8 && r !== 17);
        if (D().bonfire === 8 || D().bonfire === 17) D().bonfire = 0;
        N.achieve('ngplus'); N.save();
        U().closeAll();
        G.souls.start(false);
        U().toast('二周目 +' + e.ng + ' 开始', 'good');
      }));
      m.appendChild(h().btn('Boss Rush<small>守灯人 → 雾钟守望者 → 蚀月天鸮 → 沉钟巨像，不影响剧情进度</small>', '', () => { U().closeAll(); N.startBossRush(); }));
    });
  };

  // extra buttons injected into bonfire + pause menus
  function injectButtons() {
    const top = U().top && U().top();
    if (!top || top._nxInjected) return;
    if (top.name !== 'bonfire' && top.name !== 'pause') return;
    top._nxInjected = true;
    const menu = top.panel.querySelector('.menu') || top.panel;
    const add = (label, fn) => menu.appendChild(h().btn(label, 'small', fn));
    add('武器 / 强化', () => UI.weapons());
    add('护符', () => UI.charms());
    add('消耗品', () => UI.consumables());
    add('图鉴与成就', () => UI.codex());
    add('留言', () => UI.leaveMessage());
    add('无障碍 / 天气 / 拍照', () => UI.a11y());
    if (top.name === 'bonfire') add('二周目 / Boss Rush', () => UI.ngPlus());
  }
  const _openBonfire = G.souls.openBonfire;
  G.souls.openBonfire = function (bf) { _openBonfire(bf); injectButtons(); };
  const _pause = G.souls.pause;
  if (_pause) G.souls.pause = function () { _pause(); injectButtons(); };
})();
