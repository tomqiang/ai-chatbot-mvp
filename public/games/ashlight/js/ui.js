// 烬灯 ASHLIGHT — DOM interface: HUD, menus, overlays
(function () {
  const G = window.G;
  const U = (G.ui = { stack: [], bars: [], prompt: null });
  const $ = (sel, root) => (root || document).querySelector(sel);
  const el = (tag, cls, html) => { const d = document.createElement(tag); if (cls) d.className = cls; if (html != null) d.innerHTML = html; return d; };
  const esc = (s) => G.esc(String(s));

  // ---------------------------------------------------------------- little drawings (inline SVG)
  const OL = '#3a2016';
  U.svgBubu = function () {
    return `<svg viewBox="0 0 100 100"><g stroke="${OL}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="20" cy="25" r="12" fill="#cda68e"/><circle cx="80" cy="25" r="12" fill="#cda68e"/>
      <circle cx="20" cy="25" r="7" fill="#482821" stroke="none"/><circle cx="80" cy="25" r="7" fill="#482821" stroke="none"/>
      <path d="M6 61 C6 31 21 14 50 14 S94 31 94 61 Q96 90 67 90 H33 Q4 90 6 61Z" fill="#cda68e"/></g>
      <circle cx="20" cy="72" r="8.5" fill="#f6cb89"/><circle cx="80" cy="72" r="8.5" fill="#f6cb89"/>
      <g class="m m-normal" fill="${OL}" stroke="${OL}" stroke-width="2.6" stroke-linecap="round"><circle cx="33" cy="60" r="4.4" stroke="none"/><circle cx="67" cy="60" r="4.4" stroke="none"/><path d="M45 62 q2.5 4 5 0 q2.5 4 5 0" fill="none"/></g>
      <g class="m m-happy" fill="none" stroke="${OL}" stroke-width="3" stroke-linecap="round"><path d="M29 62 q6 -8 12 0"/><path d="M59 62 q6 -8 12 0"/><path d="M42 68 q8 11 16 0 z" fill="#ff7a90"/></g>
      <g class="m m-hurt" fill="none" stroke="${OL}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M30 55 l8 5 l-8 5"/><path d="M70 55 l-8 5 l8 5"/><path d="M41 73 q3 -4 6 0 q3 4 6 0 q3 -4 6 0"/></g>
      <g class="m m-low" stroke="${OL}" stroke-width="2.6" stroke-linecap="round" fill="none"><circle cx="35" cy="61" r="3.6" fill="${OL}" stroke="none"/><circle cx="65" cy="61" r="3.6" fill="${OL}" stroke="none"/><path d="M28 52 l10 3"/><path d="M72 52 l-10 3"/><path d="M44 73 q6 -5 12 0"/><path d="M85 38 q5 8 0 11 q-5 -3 0 -11 z" fill="#8fd0ff" stroke-width="2"/></g>
    </svg>`;
  };
  U.svgYier = function () {
    return `<svg viewBox="0 0 100 100" fill="#402320" stroke-linejoin="round">
      <circle cx="20" cy="21" r="10"/><circle cx="80" cy="21" r="10"/>
      <path d="M6 57Q6 13 50 13T94 57Q95 83 71 84Q49 86 29 84Q5 83 6 57Z" fill="#fffdf8" stroke="${OL}" stroke-width="3"/>
      <circle cx="19" cy="66" r="8" fill="#ffb7b5"/><circle cx="81" cy="66" r="8" fill="#ffb7b5"/>
      <circle cx="34" cy="57" r="4.25"/><circle cx="66" cy="57" r="4.25"/>
      <circle cx="33" cy="56" r=".9" fill="#fff"/><circle cx="65" cy="56" r=".9" fill="#fff"/>
      <rect x="47" y="58" width="6" height="11" rx="3" fill="#fc9694" stroke="${OL}" stroke-width="2"/>
      <path d="M45 57Q46 60 50 57Q54 60 55 57" fill="none" stroke="${OL}" stroke-linecap="round" stroke-width="2"/>
      <path d="M50 87Q38 77 38 88T50 90Q62 99 62 88T50 87Z"/>
    </svg>`;
  };
  const HEART = (c) => `<svg viewBox="0 0 24 24"><path d="M12 21 C5 15 2 11.5 2 8 a5 5 0 0 1 10 -1.5 a5 5 0 0 1 10 1.5 c0 3.5 -3 7 -10 13z" fill="${c || '#ff6f91'}" stroke="${OL}" stroke-width="2.2" stroke-linejoin="round"/><ellipse cx="7.5" cy="8" rx="2" ry="1.4" fill="#fff" opacity=".7"/></svg>`;
  U.HEART = HEART;
  const ICONS = {
    dash: `<svg viewBox="0 0 40 40" fill="none" stroke="${OL}" stroke-width="3.2" stroke-linecap="round"><path d="M6 13 h18 a5 5 0 1 0 -5 -5"/><path d="M4 21 h26 a5 5 0 1 1 -5 5"/><path d="M9 29 h9"/></svg>`,
    bolt: `<svg viewBox="0 0 40 40"><path d="M20 4 C27 13 31 18 31 25 a11 11 0 0 1 -22 0 c0 -5 3 -8 5 -10 c0 4 2 6 4 6 c-1 -6 0 -11 2 -17z" fill="#ffb040" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/><path d="M20 20 c3 4 5 6 5 9 a5 5 0 0 1 -10 0 c0 -3 3 -5 5 -9z" fill="#fff2b0"/></svg>`,
    nova: `<svg viewBox="0 0 40 40"><path d="M20 3 l4.5 10 l11 -2 l-7 8.5 l7 8.5 l-11 -2 l-4.5 10 l-4.5 -10 l-11 2 l7 -8.5 l-7 -8.5 l11 2z" fill="#ffd36b" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/><circle cx="20" cy="20" r="4" fill="#fff"/></svg>`,
    flask: `<svg viewBox="0 0 40 40"><rect x="9" y="13" width="22" height="22" rx="8" fill="#ffc552" stroke="${OL}" stroke-width="3"/><rect x="11" y="6" width="18" height="7" rx="3" fill="#ff8fae" stroke="${OL}" stroke-width="3"/><path d="M14 22 q3 -3 6 0 q3 3 6 0" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`,
  };
  const STARCANDY = `<svg viewBox="0 0 24 24"><path d="M12 2 l2.9 6.2 l6.8 .8 l-5 4.7 l1.3 6.7 l-6 -3.3 l-6 3.3 l1.3 -6.7 l-5 -4.7 l6.8 -.8z" fill="#ffc94a" stroke="${OL}" stroke-width="2" stroke-linejoin="round"/><circle cx="10" cy="9.5" r="1.4" fill="#fff"/></svg>`;
  U.STARCANDY = STARCANDY;

  U.init = function (root) {
    U.root = root;
    root.innerHTML = `
      <div id="hud" class="hidden">
        <div class="hud-tl">
          <div class="face" data-mood="normal">${U.svgBubu()}</div>
          <div class="stack">
            <div class="bar hp"><div class="fill"></div><div class="shield"></div><div class="ghost"></div><span class="heart">${HEART()}</span><span class="txt"></span></div>
            <div class="bar en"><div class="fill"></div><span class="txt"></span></div>
            <div class="hud-row"><span class="chip embers">${STARCANDY}<b>0</b></span><span class="chip revive hidden" title="一二的抱抱：倒下时能被扶起来">${HEART('#ffb3c6')}<b></b></span><div class="yier hidden" title="一二的抱抱">${U.svgYier()}<div class="ring"></div></div></div>
          </div>
        </div>
        <div class="hud-tr">
          <div class="floorname"></div>
          <canvas class="minimap" width="210" height="150"></canvas>
          <div class="objective"></div>
        </div>
        <div class="hud-bc">
          <div class="slot" data-k="dash" style="--c:#8fd0ff"><div class="cd"></div>${ICONS.dash}<span class="key">空格</span><span class="nm">冲刺</span><span class="cnt"></span></div>
          <div class="slot" data-k="bolt" style="--c:#ffb040"><div class="cd"></div>${ICONS.bolt}<span class="key">右键</span><span class="nm">灯火弹</span><span class="cnt"></span></div>
          <div class="slot" data-k="nova" style="--c:#ffd36b"><div class="cd"></div>${ICONS.nova}<span class="key">Q</span><span class="nm">新星</span><span class="cnt"></span></div>
          <div class="slot" data-k="flask" style="--c:#ff8fae"><div class="cd"></div>${ICONS.flask}<span class="key">R</span><span class="nm">蜂蜜</span><span class="cnt"></span></div>
        </div>
        <div class="tut hidden"></div>
        <div class="hud-bl relics"></div>
        <div class="bossbar hidden"><div class="bn"></div><div class="bt"></div><div class="bar boss"><div class="fill"></div><div class="ghost"></div></div></div>
        <div class="fps hidden"></div>
      </div>
      <div id="worldlayer"></div>
      <div id="prompt" class="hidden"></div>
      <div id="confetti"></div>
      <div id="toasts"></div>
      <div id="banner" class="hidden"><div class="t"></div><div class="s"></div></div>
      <div id="fade"></div>
      <div id="overlays"></div>
      <div id="vignette-hurt"></div>`;
    U.hud = $('#hud', root);
    U.hpBar = $('.bar.hp', root); U.enBar = $('.bar.en', root);
    U.mini = $('.minimap', root); U.miniCtx = U.mini.getContext && U.mini.getContext('2d');
    U.overlays = $('#overlays', root);
    U.fade = $('#fade', root);
    U.promptEl = $('#prompt', root);
    U.hurtV = $('#vignette-hurt', root);
    U.face = $('.face', root); U.yierBadge = $('.hud-row .yier', root);
    U.layer = $('#worldlayer', root);
    G.fx.initDom(U.layer);
    for (let i = 0; i < 24; i++) { const b = el('div', 'ebar'); b.innerHTML = '<i></i>'; b.style.display = 'none'; U.layer.appendChild(b); U.bars.push(b); }
    U.arrows = [];
    for (let i = 0; i < 8; i++) {
      const a = el('div', 'arrow', `<svg viewBox="0 0 26 26"><path d="M13 2 L24 22 Q13 16 2 22 Z" fill="#ff8fae" stroke="${OL}" stroke-width="2.4" stroke-linejoin="round"/></svg>`);
      U.layer.appendChild(a); U.arrows.push(a);
    }
    U.hurtT = 0; U.happyT = 0;
    G.on('playerHurt', () => {
      U.hurtV.classList.remove('on'); void U.hurtV.offsetWidth; U.hurtV.classList.add('on');
      U.hurtT = 0.6; U.face.classList.remove('shake'); void U.face.offsetWidth; U.face.classList.add('shake');
    });
    G.on('roomCleared', () => { U.happyT = 2.2; U.confetti(); });
    G.on('relicPicked', () => { U.happyT = 1.6; });
    G.on('bossKilled', () => { U.happyT = 3; U.confetti(90); });
  };

  U.confetti = function (n) {
    const box = $('#confetti', U.root);
    if (!box || G.TEST) return;
    const cols = ['#ff8fae', '#ffc552', '#8fd0ff', '#7fd8b4', '#b7a2ff', '#ffffff'];
    n = n || 50;
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i');
      c.style.left = Math.random() * 100 + '%';
      c.style.background = cols[i % cols.length];
      c.style.setProperty('--dx', (Math.random() - 0.5) * 240 + 'px');
      c.style.setProperty('--r', (Math.random() * 1080 - 540) + 'deg');
      c.style.animationDuration = 1.6 + Math.random() * 1.6 + 's';
      c.style.animationDelay = Math.random() * 0.4 + 's';
      if (Math.random() < 0.3) { c.style.borderRadius = '50%'; c.style.width = c.style.height = '9px'; }
      box.appendChild(c);
      setTimeout(() => c.remove(), 3800);
    }
  };
  U.setTutorial = function (html) {
    const t = $('.tut', U.root);
    if (!html) { t.classList.add('hidden'); t._h = ''; return; }
    if (t._h === html) return;
    t._h = html;
    t.innerHTML = `<div class="yier">${U.svgYier()}</div><div>${html}</div>`;
    t.classList.add('hidden'); void t.offsetWidth; t.classList.remove('hidden');
  };

  // ---------------------------------------------------------------- small messages
  U.toast = function (text, cls) {
    const box = $('#toasts', U.root);
    if (!box) return;
    if (box.lastChild && box.lastChild.textContent === text && box.lastChild._t > performance.now() - 600) return;
    const t = el('div', 'toast ' + (cls || ''), esc(text));
    t._t = performance.now();
    box.appendChild(t);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(() => t.classList.add('out'), 1800);
    setTimeout(() => t.remove(), 2300);
  };
  let bannerTimer = 0;
  U.banner = function (title, sub, dur) {
    const b = $('#banner', U.root);
    $('.t', b).textContent = title || ''; $('.s', b).textContent = sub || '';
    b.classList.remove('hidden', 'out'); void b.offsetWidth; b.classList.add('in');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { b.classList.add('out'); setTimeout(() => b.classList.add('hidden'), 500); }, (dur || 2) * 1000);
  };
  U.fadeTo = function (on, ms) {
    U.fade.style.transitionDuration = (ms || 400) + 'ms';
    U.fade.classList.toggle('on', !!on);
    return new Promise((res) => setTimeout(res, G.TEST ? 0 : ms || 400));
  };

  // ---------------------------------------------------------------- overlays
  const playStation = { A:'×', B:'○', X:'□', Y:'△', RB:'R1', RT:'R2', LB:'L1', LT:'L2', '视图键':'Create', '菜单键':'Options' };
  const padLabel = key => G.input.pad?.ps ? key.split(' / ').map(k => playStation[k] || k).join(' / ') : key;
  function navText(o) {
    if (o.name === 'settings') return '上下选择　左右调整　' + padLabel('A') + ' 切换　' + padLabel('B') + ' 返回';
    return '左摇杆选择　' + padLabel('A') + ' 确认' + (o.closable ? '　'+padLabel('B')+' 返回' : '') + '　右摇杆滚动';
  }
  U.top = () => U.stack[U.stack.length - 1];
  U.isOpen = (name) => U.stack.some((o) => o.name === name);
  U.blocking = () => U.stack.length > 0;
  U.open = function (name, build, opts) {
    opts = opts || {};
    const wrap = el('div', 'overlay ov-' + name + (opts.dim === false ? ' nodim' : ''));
    const panel = el('div', 'panel ' + (opts.cls || ''));
    wrap.appendChild(panel);
    const nav = el('div','pad-nav');
    wrap.appendChild(nav);
    U.overlays.appendChild(wrap);
    const o = { name, wrap, panel, onClose: opts.onClose, keys: opts.keys, closable: opts.closable !== false };
    nav.textContent = navText(o);
    U.stack.push(o);
    build(panel, o);
    requestAnimationFrame(() => wrap.classList.add('show'));
    G.audio.play('ui');
    return o;
  };
  U.close = function (o) {
    o = o || U.top();
    if (!o) return;
    const i = U.stack.indexOf(o);
    if (i >= 0) U.stack.splice(i, 1);
    o.wrap.remove();
    if (o.onClose) o.onClose();
  };
  U.closeAll = function () { while (U.stack.length) { const o = U.stack.pop(); o.wrap.remove(); } };
  U.padHints = function (on) {
    U.root.classList.toggle('using-pad', on);
    U.promptEl._for = null;
    for (const o of U.stack) $('.pad-nav',o.wrap).textContent = navText(o);
    U.root.querySelectorAll('[data-pad-key]').forEach(b => { b.textContent = padLabel(b.dataset.padKey); });
    const keys = on ? ['B','RT','Y','X'].map(padLabel) : ['空格','右键','Q','R'];
    U.root.querySelectorAll('.slot .key').forEach((key,i) => { key.textContent = keys[i]; });
  };
  U.padHelp = function (souls) {
    const rows = [['左摇杆','移动'],['右摇杆',souls ? '转动镜头' : '瞄准'],['RB',souls ? '轻攻击' : '近战连击'],
      ['RT',souls ? '重攻击' : '灯火弹'],['B',souls ? '翻滚 / 后跳' : '冲刺'],['X','回血'],['A','互动'],['菜单键','暂停']];
    if (souls) rows.push(['LB','举盾 / 弹反'],['LT / L3','奔跑'],['R3','锁定敌人'],['十字键 ← →','切换目标']);
    else rows.push(['Y / LB','灯焰新星'],['视图键','遗物'],['十字键 ↑ ↓','缩放镜头']);
    return '<div class="keys pad-keys">' + rows.map(([key,label]) => '<div><b data-pad-key="'+key+'">'+padLabel(key)+'</b><span>'+label+'</span></div>').join('')+'</div>';
  };
  U.handleKeys = function (I) {
    const o = U.top();
    if (!o) return;
    if (I.hit('pause')) { if (o.closable) { U.close(o); I.pressed.pause = false; } return; } // consumed, so the game does not reopen the pause menu
    if (o.keys) o.keys(I);
  };
  function btn(label, cls, fn) {
    const b = el('button', 'btn ' + (cls || ''), label);
    b.addEventListener('click', (e) => { e.stopPropagation(); G.audio.resume(); fn(b); });
    return b;
  }
  // two-step confirmation for destructive buttons (no window.confirm in the sandbox)
  function confirmBtn(label, confirmLabel, cls, fn) {
    let armed = false, t = 0;
    const b = btn(label, cls, () => {
      if (armed) { clearTimeout(t); fn(); return; }
      armed = true; b.innerHTML = confirmLabel; b.classList.add('armed');
      t = setTimeout(() => { armed = false; b.innerHTML = label; b.classList.remove('armed'); }, 3000);
    });
    return b;
  }

  U.h = { btn, confirmBtn, el: (...a) => el(...a), $: (...a) => $(...a), esc: (...a) => esc(...a) };

  // ---------------------------------------------------------------- title
  U.showTitle = function () {
    U.closeAll();
    U.hud.classList.add('hidden');
    const save = G.save, st = save.stats, run = save.data.run;
    U.open('title', (p) => {
      p.innerHTML = `
        <div class="logo"><div class="cn">烬灯</div><div class="en">ASHLIGHT</div></div>
        <div class="tagline">布布与一二的灯火冒险</div>
        <div class="menu"></div>
        <div class="titlestats">${st.runs ? `旅程 ${st.runs} 次 · 胜利 ${st.wins} 次 · 最深 第 ${st.bestFloor} 层 · 星尘 ${save.meta.stardust}` : ''}<div class="pad-status">${esc(G.input.pad?.status || '支持键鼠')}</div></div>
        <div class="foot">${save.ok ? '进度会自动保存在这个浏览器里' : '这个页面无法保存进度，关掉后会从头开始'} · v${G.VERSION}</div>`;
      const m = $('.menu', p);
      if (G.souls) {
        const has = G.souls.hasSave();
        m.appendChild(btn(has ? '继续：灯火墓园 <small>魂类模式</small>' : '灯火墓园 <small>魂类模式</small>', 'primary', () => G.souls.start(false)));
        if (has) m.appendChild(confirmBtn('重新开始墓园', '再点一次：清空墓园进度', '', () => G.souls.start(true)));
      }
      if (run) m.appendChild(btn(`继续经典旅程 <small>第 ${run.floor} 层 · ${esc(G.WEAPONS[run.weapon].name)}</small>`, '', () => G.game.continueRun()));
      m.appendChild(btn(run ? '回到营地' : '经典模式 <small>肉鸽冒险</small>', '', () => G.game.toCamp()));
      if (G.souls) m.appendChild(btn('守灯人试炼 <small>Boss 练习</small>', '', () => G.souls.trials()));
      if (G.souls) m.appendChild(btn('蚀月天鸮 <small>星陨天坛</small>', '', () => G.souls.owlTrials()));
      if (G.souls && G.souls.colossusTrials) m.appendChild(btn('沉钟巨像 <small>沉钟之庭 · Boss 练习</small>', '', () => G.souls.colossusTrials()));
      m.appendChild(btn('操作说明', '', () => U.showHelp()));
      m.appendChild(btn('设置', '', () => U.showSettings()));
      m.appendChild(btn('回应用中心', '', () => location.assign('/')));
    }, { cls: 'title', closable: false, dim: false });
  };

  U.showHelp = function () {
    U.open('help', (p, o) => {
      p.innerHTML = `<h2>操作说明</h2>
        ${U.padHelp(false)}
        <div class="keys keyboard-keys">
          <div><b>W A S D</b><span>移动</span></div>
          <div><b>鼠标</b><span>瞄准</span></div>
          <div><b>左键 / J</b><span>近战连击</span></div>
          <div><b>右键 / K</b><span>灯火弹（消耗灯能）</span></div>
          <div><b>空格 / Shift</b><span>冲刺（无敌）</span></div>
          <div><b>Q</b><span>灯焰新星</span></div>
          <div><b>R</b><span>喝灯油回血</span></div>
          <div><b>E</b><span>互动</span></div>
          <div><b>Tab</b><span>查看遗物</span></div>
          <div><b>Esc</b><span>暂停</span></div>
          <div><b>滚轮</b><span>拉近拉远镜头</span></div>
        </div>
        <h3>怎么玩</h3>
        <p>每层由几座浮岛房间组成。走进房间后门会封住，打完所有小怪才会打开。清完房间会出现奖励：遗物、星星糖或爱心。找到出口房间并清理它，传送门会带你去下一层。每三层的最后一层是区域之主。</p>
        <p>一二会一直跟着布布：她会朝小怪丢爱心，布布血少时给他一个抱抱回血，布布倒下时（还有复活次数）会把他抱起来。</p>
        <p>星星糖可以在商人那里买东西。旅程结束后会换成星尘，在营地里买永久强化、解锁新武器，也可以找一二换装。</p>`;
      if (G.souls && G.game.state === 'title') p.appendChild(btn('看灯火墓园的操作', 'small', () => { U.close(o); G.souls.showControls(false, true); }));
      p.appendChild(btn('知道了', 'primary', () => U.close(o)));
    });
  };

  // ---------------------------------------------------------------- settings
  U.showSettings = function () {
    const S = G.save.settings;
    U.open('settings', (p, o) => {
      p.classList.add('set-panel');
      p.innerHTML = `<h2>设置</h2><div class="sgrid"></div>`;
      const grid = $('.sgrid', p);
      const card = (title, cls) => { const c = el('div', 'scard' + (cls ? ' ' + cls : ''), `<h4>${title}</h4>`); grid.appendChild(c); return c; };
      const row = (c, label, ctl) => { const r = el('div', 'srow', `<span>${label}</span>`); r.appendChild(ctl); c.appendChild(r); return r; };
      const slider = (c, label, key) => {
        const w = el('div', 'sctl', `<input type="range" min="0" max="1" step="0.05"><em></em>`);
        const inp = $('input', w), out = $('em', w);
        inp.value = S[key]; out.textContent = Math.round(S[key] * 100);
        inp.addEventListener('input', () => { S[key] = +inp.value; out.textContent = Math.round(S[key] * 100); G.audio.applyVolumes(); });
        inp.addEventListener('change', () => G.save.write());
        row(c, label, w);
      };
      const toggle = (c, label, key, after) => {
        const w = el('div', 'sctl'), inp = el('input'); inp.type = 'checkbox'; inp.checked = !!S[key]; w.appendChild(inp);
        inp.addEventListener('change', () => { S[key] = inp.checked; G.save.write(); after && after(); });
        row(c, label, w).addEventListener('click', (e) => { if (e.target !== inp) { inp.checked = !inp.checked; inp.dispatchEvent(new Event('change')); } });
      };
      const seg = (c, label, key, opts, def, after) => {
        const w = el('div', 'seg');
        const cur = () => (S[key] != null && opts.some((x) => x[0] === S[key]) ? S[key] : def);
        for (const [v, name] of opts) {
          const b = el('button', cur() === v ? 'on' : '', name);
          b.addEventListener('click', (e) => { e.stopPropagation(); G.audio.resume(); G.audio.play('ui'); S[key] = v; G.save.write(); for (const x of w.children) x.classList.toggle('on', x === b); after && after(); });
          w.appendChild(b);
        }
        row(c, label, w);
      };
      const select = (c, label, key, opts, def, after) => {
        const sel = el('select'); sel.innerHTML = opts.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
        sel.value = S[key] || def;
        sel.addEventListener('change', () => { S[key] = sel.value; G.save.write(); after && after(); });
        const w = el('div', 'sctl'); w.appendChild(sel); row(c, label, w);
      };
      const snd = card('声音');
      slider(snd, '总音量', 'master'); slider(snd, '音乐', 'music'); slider(snd, '音效', 'sfx');
      const gfx = card('画面');
      select(gfx, '画质', 'quality', [['low', '流畅'], ['medium', '均衡'], ['high', '精美']], 'medium', () => G.game.applyQuality());
      toggle(gfx, '屏幕与手柄震动', 'shake');
      toggle(gfx, '显示帧率', 'fps', () => $('.fps', U.root).classList.toggle('hidden', !S.fps));
      const play = card('游戏', 'full');
      seg(play, '难度', 'difficulty', [['normal', '普通'], ['easy', '轻松']], 'normal', () => { if (['run', 'souls', 'soulsDead'].includes(G.game.state)) G.game.applyDifficulty(); });
      toggle(play, '伤害数字', 'numbers');
      seg(play, '远景', 'soulsVista', [['ranges', '群山城墙'], ['base', '关闭']], 'ranges', () => G.ui.toast('下次进入墓园时生效'));
      seg(play, '引路', 'soulsGuide', [['pillar', '光柱'], ['wisp', '火苗'], ['trail', '余烬'], ['off', '关闭']], 'wisp');
      seg(play, '经典视角', 'view', [['low', '低'], ['mid', '中'], ['high', '高']], 'mid');
      $('.srow:nth-child(2)', play).title = '难度「轻松」：受到伤害 -40%，小怪血量 -20%';
      const pst = el('div', 'srow', `<span class="muted">手柄</span>`); pst.appendChild(el('span', 'pad-status', esc(G.input.pad?.status || '支持键鼠'))); play.appendChild(pst);
      const sv = card('存档', 'full save');
      const line = el('div', 'srow', `<span class="muted">清除前会再确认一次</span>`);
      line.appendChild(confirmBtn('清除全部存档', '再点一次确认清除', 'small dangerbtn', () => { if (G.souls && G.souls.active) G.souls.leave(); const ok = G.save.reset(); U.close(o); G.game.toTitle(); U.toast(ok ? '存档已清除' : '存档清除失败，请重试', ok ? 'good' : ''); }));
      sv.appendChild(line);
      const done = btn('完成', 'primary', () => U.close(o)); done.classList.add('set-done');
      p.appendChild(done);
    });
  };

  // ---------------------------------------------------------------- pause / relic list
  U.setText = function (el,value) {
    const text = String(value);
    if (el.textContent !== text) el.textContent = text;
  };
  // Take a snapshot once per pause. No extra per-frame HUD work or focus targets.
  U.statSummary = function (souls) {
    const P=G.player, S=souls ? P : P.stats;
    const pair=(value,max)=>Math.max(0,Math.floor(value))+' / '+Math.round(max);
    const rows=[
      ['生命',pair(Math.ceil(P.hp),S.maxHp)],
      souls ? ['耐力',pair(P.st,P.maxSt)] : ['能量',pair(P.energy,S.maxEnergy)],
      ['伤害','×'+S.dmgMul.toFixed(2)],
    ];
    if (souls) rows.push(['等级',P.level()],['余烬',G.souls.data().souls],['药瓶',pair(P.flasks,P.flasksMax)]);
    else rows.push(['攻速','×'+S.atkSpeed.toFixed(2)],['暴击',Math.round(S.crit*100)+'%'],['减伤',Math.round((1-S.dmgTaken)*100)+'%']);
    return '<dl class="pause-stats">'+rows.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(String(value))+'</dd></div>').join('')+'</dl>';
  };
  U.showPause = function () {
    U.open('pause', (p, o) => {
      const g = G.game;
      p.innerHTML = `<h2>暂停</h2><div class="pinfo">第 ${g.floor} 层 · ${esc(g.biome.name)} · 用时 ${G.fmtTime(g.runStats.time)} · 击杀 ${g.runStats.kills}</div>${U.statSummary(false)}<div class="menu"></div>`;
      const m = $('.menu', p);
      m.appendChild(btn('继续', 'primary', () => U.close(o)));
      m.appendChild(btn('遗物', '', () => U.showRelics()));
      m.appendChild(btn('操作说明', '', () => U.showHelp()));
      m.appendChild(btn('设置', '', () => U.showSettings()));
      if (!g.inCamp) m.appendChild(confirmBtn('回到标题', '再点一次：本层进度会丢失，下次从本层开头继续', '', () => { U.closeAll(); G.game.toTitle(); }));
      else m.appendChild(btn('回到标题', '', () => { U.closeAll(); G.game.toTitle(); }));
    });
  };
  U.showRelics = function () {
    U.open('relics', (p, o) => {
      const P = G.player;
      const counts = {};
      for (const id of P.relics) counts[id] = (counts[id] || 0) + 1;
      const ids = Object.keys(counts);
      const S = P.stats;
      p.innerHTML = `<h2>遗物 <small>${P.relics.length} 件</small></h2>
        <div class="statline">武器 ${esc(P.weapon.name)} · 伤害 ×${S.dmgMul.toFixed(2)} · 攻速 ×${S.atkSpeed.toFixed(2)} · 暴击 ${Math.round(S.crit * 100)}% · 移速 ×${S.moveSpeed.toFixed(2)} · 减伤 ${Math.round((1 - S.dmgTaken) * 100)}%</div>
        <div class="rlist">${ids.length ? '' : '<p class="muted">还没有遗物。清理房间、打开祭坛可以获得。</p>'}</div>`;
      const list = $('.rlist', p);
      for (const id of ids) {
        const r = G.RELIC_BY_ID[id], rar = G.RARITY[r.rarity];
        list.appendChild(el('div', 'ritem', `<i style="--c:${rar.color}">${esc(r.icon)}</i><div><b style="color:${rar.color}">${esc(r.name)}${counts[id] > 1 ? ' ×' + counts[id] : ''}</b><span>${esc(r.desc)}</span></div>`));
      }
      p.appendChild(btn('关闭', 'primary', () => U.close(o)));
    }, { keys: (I) => { if (I.hit('relics')) U.close(); } });
  };

  // ---------------------------------------------------------------- relic choice
  function relicCard(id, extra) {
    const r = G.RELIC_BY_ID[id], rar = G.RARITY[r.rarity];
    const owned = G.player.count(id);
    return el('div', 'card r-' + r.rarity, `
      <div class="rar" style="color:${rar.color}">${rar.name}</div>
      <div class="icon" style="--c:${rar.color}">${esc(r.icon)}</div>
      <div class="name" style="color:${rar.color}">${esc(r.name)}</div>
      <div class="desc">${esc(r.desc)}</div>
      ${owned ? `<div class="own">已拥有 ${owned} 件</div>` : ''}
      ${extra || ''}`);
  }
  U.showChoice = function (opts) {
    // opts: {title, sub, ids, reroll:fn->ids, onPick(id), onSkip}
    let ids = opts.ids, rerollCost = opts.rerollCost || 15;
    U.open('choice', (p, o) => {
      const render = () => {
        p.innerHTML = `<h2>${esc(opts.title || '选择一件遗物')}</h2><div class="sub">${esc(opts.sub || '按 1 / 2 / 3 也可以选择')}</div><div class="cards"></div><div class="row-btns"></div>`;
        const cards = $('.cards', p);
        ids.forEach((id, i) => {
          const c = relicCard(id, `<div class="hotkey">${i + 1}</div>`);
          c.addEventListener('click', () => pick(i));
          cards.appendChild(c);
        });
        const rb = $('.row-btns', p);
        if (opts.reroll) {
          const b = btn(`重抽 <small>${rerollCost} 余烬</small>`, '', () => {
            if (G.player.embers < rerollCost) { G.audio.play('deny'); U.toast('余烬不够'); return; }
            G.player.embers -= rerollCost; rerollCost += 10;
            ids = opts.reroll(); render();
          });
          if (G.player.embers < rerollCost) b.classList.add('off');
          rb.appendChild(b);
        }
        if (!ids.length) cards.appendChild(el('div', 'sub', '遗物都已经收集齐啦'));
        if (opts.onSkip) rb.appendChild(btn(opts.skipLabel || '放弃，换取 30 余烬', '', () => { U.close(o); opts.onSkip(); }));
        else if (!ids.length) rb.appendChild(btn('好的', '', () => U.close(o)));
      };
      const pick = (i) => {
        if (!ids.length) { U.close(o); if (opts.onSkip) opts.onSkip(); return; }
        if (!ids[i]) return; U.close(o); opts.onPick(ids[i]);
      };
      o.keys = (I) => { if (I.hit('n1')) pick(0); else if (I.hit('n2')) pick(1); else if (I.hit('n3')) pick(2); };
      render();
    }, { cls: 'wide', closable: false });
  };

  // ---------------------------------------------------------------- shop
  U.showShop = function (shop) {
    U.open('shop', (p, o) => {
      const render = () => {
        const P = G.player;
        p.innerHTML = `<h2>流浪灯商</h2><div class="sub">“光不是免费的，旅人。” · 你有 <b class="emb">${P.embers}</b> 余烬</div><div class="goods"></div>`;
        const goods = $('.goods', p);
        shop.items.forEach((it, i) => {
          let card;
          if (it.kind === 'relic') card = relicCard(it.id);
          else card = el('div', 'card r-util', `<div class="rar">补给</div><div class="icon" style="--c:#ffb35a">${esc(it.icon)}</div><div class="name">${esc(it.name)}</div><div class="desc">${esc(it.desc)}</div>`);
          const price = el('div', 'price' + (it.sold ? ' sold' : P.embers < it.price ? ' poor' : ''), it.sold ? '已售出' : `<i class="ico-ember"></i>${it.price}`);
          card.appendChild(price);
          if (!it.sold) card.addEventListener('click', () => { if (G.game.buy(shop, i)) render(); });
          else card.classList.add('soldout');
          goods.appendChild(card);
        });
        p.appendChild(btn('离开', 'primary', () => U.close(o)));
      };
      render();
    }, { cls: 'wide' });
  };

  // ---------------------------------------------------------------- shrine
  U.showShrine = function (shrine) {
    U.open('shrine', (p, o) => {
      p.innerHTML = `<h2>余烬神龛</h2><div class="sub">神龛向你索取代价。</div><div class="opts"></div>`;
      const box = $('.opts', p);
      for (const opt of shrine.options) {
        const b = btn(`<b>${esc(opt.name)}</b><span>${esc(opt.desc)}</span>`, 'opt', () => {
          if (!opt.can()) { G.audio.play('deny'); U.toast(opt.fail || '付不起这个代价'); return; }
          U.close(o); opt.run();
        });
        if (!opt.can()) b.classList.add('off');
        box.appendChild(b);
      }
      p.appendChild(btn('什么也不做', '', () => U.close(o)));
    });
  };

  // ---------------------------------------------------------------- camp panels
  U.showMeta = function () {
    U.open('meta', (p, o) => {
      const render = () => {
        const meta = G.save.meta;
        p.innerHTML = `<h2>星尘之树</h2><div class="sub">每次旅程结束都会带回星尘。这里的强化永久生效。你有 <b class="star">${meta.stardust}</b> 星尘</div><div class="upgs"></div>`;
        const box = $('.upgs', p);
        for (const u of G.META) {
          const lv = G.save.upg(u.id), maxed = lv >= u.max, cost = u.cost[lv];
          const row = el('div', 'upg' + (maxed ? ' maxed' : ''), `<div class="pips">${'<i class="on"></i>'.repeat(lv)}${'<i></i>'.repeat(u.max - lv)}</div><div class="info"><b>${esc(u.name)}</b><span>${esc(u.desc)}</span></div>`);
          const b = btn(maxed ? '已满级' : `<i class="ico-star"></i>${cost}`, maxed ? 'off' : meta.stardust >= cost ? 'buy' : 'buy off', () => {
            if (maxed) return;
            if (meta.stardust < cost) { G.audio.play('deny'); U.toast('星尘不够'); return; }
            meta.stardust -= cost; meta.upgrades[u.id] = lv + 1; G.save.write();
            G.audio.play('relic'); render();
          });
          row.appendChild(b); box.appendChild(row);
        }
        p.appendChild(btn('关闭', 'primary', () => U.close(o)));
      };
      render();
    }, { cls: 'wide' });
  };
  U.showWeapons = function () {
    U.open('weapons', (p, o) => {
      const render = () => {
        const meta = G.save.meta;
        p.innerHTML = `<h2>武器架</h2><div class="sub">选择这次旅程带上的武器。你有 <b class="star">${meta.stardust}</b> 星尘</div><div class="cards"></div>`;
        const cards = $('.cards', p);
        for (const id in G.WEAPONS) {
          const w = G.WEAPONS[id], have = meta.unlocks[id], sel = meta.weapon === id;
          const c = el('div', 'card weapon' + (sel ? ' selected' : '') + (have ? '' : ' locked'), `
            <div class="icon" style="--c:${w.color}">${esc(w.name[0])}</div><div class="name">${esc(w.name)}</div><div class="desc">${esc(w.desc)}</div>
            <div class="wstats">伤害 ${w.dmg} · 连击 ${w.combo.length} 段 · 暴击 ${Math.round(w.crit * 100)}%</div>
            <div class="price">${sel ? '已装备' : have ? '点击装备' : `<i class="ico-star"></i>${w.unlock} 解锁`}</div>`);
          c.addEventListener('click', () => {
            if (!have) {
              if (meta.stardust < w.unlock) { G.audio.play('deny'); U.toast('星尘不够'); return; }
              meta.stardust -= w.unlock; meta.unlocks[id] = true; G.audio.play('relic');
            }
            meta.weapon = id; G.save.write();
            G.game.equipCampWeapon(id);
            render();
          });
          cards.appendChild(c);
        }
        p.appendChild(btn('关闭', 'primary', () => U.close(o)));
      };
      render();
    }, { cls: 'wide' });
  };
  U.showIntro = function (done) {
    U.open('intro', (p, o) => {
      p.innerHTML = `<div class="story">
        <div class="pair"><div>${U.svgBubu()}</div><div>${U.svgYier()}</div></div>
        <p>有一天，太阳被一个叫“蚀日者”的大家伙吞掉了，天空碎成了好多浮岛。</p>
        <p>布布找到一盏小灯笼，里面还剩一点点火。</p>
        <p>一二说：“我陪你去，我们把太阳找回来。”</p>
        <p>于是两只小熊手牵手，往浮岛深处出发了。</p></div>`;
      p.appendChild(btn('出发！', 'primary', () => { U.close(o); done && done(); }));
    }, { closable: false, cls: 'story-panel' });
  };

  // ---------------------------------------------------------------- 一二 (camp NPC)
  const STORY = [
    ['布布，你还记得我们第一次见面吗？', '你把唯一的一块蜂蜜饼分给了我，自己在旁边咽口水。'],
    ['灰烬荒原以前是一片麦田哦。', '太阳在的时候，风一吹，金黄金黄的。等我们把太阳找回来，再去那里野餐吧。'],
    ['霜寂回廊的雪不冷的。', '那是星星睡觉时掉下来的碎屑。只是太安静了，安静得有点孤单。'],
    ['蚀日者其实也很怕黑吧。', '它把太阳吞下去，可能只是想要一点暖和。不过太阳是大家的！'],
    ['你每次出门我都会担心。', '所以我决定了，你去哪我就去哪。谁也别想把我们分开～'],
    ['灯笼里的火，是你的勇气变的。', '你越不怕，它就越亮。我看到了，最近它亮多了。'],
  ];
  const TIPS = [
    '冲刺的时候是无敌的，看到红色的预警圈就冲出去！',
    '灯火弹会消耗蜂蜜能量，近战打中小怪能把能量攒回来。',
    '精英房间的小怪更凶，但奖励是稀有遗物，值得一试。',
    '商人那里的东西会越买越少，看到好东西别犹豫。',
    '布布血少的时候我会过去抱抱你，但要等一会儿才能再抱。',
    '每三层最后一层是区域之主，进门前先把血补满吧。',
    '星尘之树的强化是永久的，回营地记得去看看。',
    '设置里可以改成轻松模式，打不过不丢人哦。',
  ];
  U.WARDROBE = {
    hats: [
      { id: 'none', name: '不戴帽子', cost: 0, icon: '○' },
      { id: 'beanie', name: '毛线帽', cost: 40, icon: '◒' },
      { id: 'flower', name: '小花', cost: 60, icon: '✿' },
      { id: 'leaf', name: '小树叶', cost: 60, icon: '❦' },
      { id: 'chef', name: '厨师帽', cost: 90, icon: '♨' },
      { id: 'crown', name: '小王冠', cost: 150, icon: '♛' },
    ],
    outfits: [
      { id: 'none', name: '原味布布', cost: 0, icon: '◕' },
      { id: 'tee', name: '白T恤短裤', cost: 0, icon: '▤' },
      { id: 'overalls', name: '蓝色背带裤', cost: 0, icon: '▥' },
      { id: 'cape', name: '红色小斗篷', cost: 0, icon: '▼' },
    ],
    scarves: [
      { id: 'none', name: '不戴围巾', cost: 0 },
      { id: '#ff6f7d', name: '草莓红', cost: 20 },
      { id: '#7fc8ff', name: '天空蓝', cost: 30 },
      { id: '#8fdc9a', name: '薄荷绿', cost: 30 },
      { id: '#ffc552', name: '蜂蜜黄', cost: 30 },
      { id: '#b79cff', name: '葡萄紫', cost: 45 },
      { id: '#fffaf0', name: '奶油白', cost: 45 },
    ],
  };
  U.DEFAULT_OUTFIT = 'none';
  U.wardrobe = function () {
    const m = G.save.meta;
    if (!m.wardrobe) m.wardrobe = { hat: 'none', scarf: 'none', outfit: U.DEFAULT_OUTFIT, owned: ['none'] };
    const w = m.wardrobe;
    if (!w.outfit) w.outfit = U.DEFAULT_OUTFIT;
    if (!w.owned) w.owned = ['none'];
    for (const o of U.WARDROBE.outfits) if (!o.cost && !w.owned.includes(o.id)) w.owned.push(o.id);
    return w;
  };
  U.showYier = function () {
    U.open('yier', (p, o) => {
      const meta = G.save.meta;
      const said = (title, text) => {
        p.innerHTML = `<div class="talk"><div class="por">${U.svgYier()}</div><div class="say"><b>一二</b><p>${esc(title)}</p>${text ? `<p class="soft">${esc(text)}</p>` : ''}</div></div><div class="menu opts"></div>`;
        return $('.menu', p);
      };
      const home = () => {
        const st = G.save.stats;
        const greet = st.runs === 0 ? '布布！准备好第一次出发了吗？我会一直在你身后的。'
          : st.wins > 0 ? '太阳回来了，可我还想和你一起去冒险～'
          : `我们已经出发过 ${st.runs} 次啦，最远到了第 ${st.bestFloor} 层。今天也一起加油！`;
        const m = said(greet, '');
        m.appendChild(btn('<b>聊聊天</b><span>听一二说说话</span>', 'opt', () => {
          const i = (meta.yierStory || 0) % STORY.length; meta.yierStory = i + 1; G.save.write();
          G.audio.play('boop');
          const mm = said(STORY[i][0], STORY[i][1]);
          mm.appendChild(btn('嗯嗯', 'primary', home));
        }));
        m.appendChild(btn('<b>给点建议</b><span>一二的冒险小提示</span>', 'opt', () => {
          const t = TIPS[Math.floor(Math.random() * TIPS.length)];
          const mm = said(t, '');
          mm.appendChild(btn('知道啦', 'primary', home));
        }));
        m.appendChild(btn('<b>换装</b><span>给布布换衣服、帽子和围巾</span>', 'opt', () => { U.close(o); U.showWardrobe(); }));
        m.appendChild(btn('<b>抱一下</b><span>充充电</span>', 'opt', () => {
          G.audio.play('hug'); G.buddy.hug(false);
          const mm = said('抱抱！嘿嘿，布布身上暖暖的。', '');
          mm.appendChild(btn('再见啦', 'primary', () => U.close(o)));
        }));
        m.appendChild(btn('一会儿见', '', () => U.close(o)));
      };
      home();
    }, { cls: 'yier-panel' });
  };
  U.showWardrobe = function () {
    U.open('wardrobe', (p, o) => {
      const W = U.wardrobe(), meta = G.save.meta;
      const render = () => {
        p.innerHTML = `<h2>一二的衣柜</h2><div class="sub">“这个好看！”你有 <b class="star">${meta.stardust}</b> 星尘</div><h3>衣服</h3><div class="looks outfits"></div><h3>帽子</h3><div class="looks hats"></div><h3>围巾</h3><div class="looks scarves"></div>`;
        const card = (box, it, kind) => {
          const own = W.owned.includes(it.id) || !it.cost, sel = W[kind] === it.id;
          const face = kind !== 'scarf' ? `<div class="icon" style="--c:${kind === 'outfit' ? '#ffb38a' : '#ffc552'}">${it.icon}</div>` : it.id === 'none' ? `<div class="swatch none"></div>` : kind === 'hat' ? `<div class="icon" style="--c:#ffc552">${it.icon}</div>` : `<div class="swatch" style="background:${it.id}"></div>`;
          const c = el('div', 'card look' + (sel ? ' selected' : '') + (own ? '' : ' locked'), `${face}<div class="name">${esc(it.name)}</div><div class="price">${sel ? '穿着呢' : own ? '点击换上' : `<i class="ico-star"></i>${it.cost}`}</div>`);
          c.addEventListener('click', () => {
            if (!own) {
              if (meta.stardust < it.cost) { G.audio.play('deny'); U.toast('星尘不够'); return; }
              meta.stardust -= it.cost; W.owned.push(it.id); G.audio.play('relic');
            } else G.audio.play('pop');
            W[kind] = it.id;
            G.save.write();
            G.game.equipCampWeapon(G.player.weapon.id);
            render();
          });
          box.appendChild(c);
        };
        for (const ou of U.WARDROBE.outfits) card($('.outfits', p), ou, 'outfit');
        for (const h of U.WARDROBE.hats) card($('.hats', p), h, 'hat');
        for (const sc of U.WARDROBE.scarves) card($('.scarves', p), sc, 'scarf');
        p.appendChild(btn('好啦', 'primary', () => U.close(o)));
      };
      render();
    }, { cls: 'wide' });
  };

  // ---------------------------------------------------------------- end screens
  U.showEnd = function (win, info) {
    U.closeAll();
    U.hud.classList.add('hidden');
    U.open('end', (p) => {
      p.innerHTML = `<div class="story"><div class="pair"><div>${U.svgBubu()}</div><div>${U.svgYier()}</div></div></div>
        <h1 class="${win ? 'win' : 'lose'}">${win ? '太阳重新升起' : '今天先回家吧'}</h1>
        <div class="sub">${win ? '蚀日者倒下了。布布和一二抱在一起，看着太阳慢慢升起来。' : `布布在 ${esc(info.biome)} 第 ${info.floor} 层累倒了，一二把他背回了营地。`}</div>
        <div class="endstats">
          <div><span>到达</span><b>第 ${info.floor} 层</b></div>
          <div><span>用时</span><b>${G.fmtTime(info.time)}</b></div>
          <div><span>击杀</span><b>${info.kills}</b></div>
          <div><span>造成伤害</span><b>${Math.round(info.damage)}</b></div>
          <div><span>收集余烬</span><b>${info.embers}</b></div>
          <div><span>遗物</span><b>${info.relics}</b></div>
        </div>
        <div class="gain">带回 <b class="star">+${info.stardust}</b> 星尘${info.newBest ? ' · 新的最深纪录' : ''}</div>
        <div class="menu"></div>`;
      const m = $('.menu', p);
      m.appendChild(btn('回到营地', 'primary', () => G.game.toCamp()));
      m.appendChild(btn('回到标题', '', () => G.game.toTitle()));
    }, { closable: false, cls: 'end' });
  };

  // ---------------------------------------------------------------- HUD
  let ghostHp = 1, ghostBoss = 1, miniT = 0, fpsT = 0, frames = 0;
  U.showHud = function (on) { U.hud.classList.toggle('hidden', !on); $('.fps', U.root).classList.toggle('hidden', !(on && G.save.settings.fps)); };
  U.setFloor = function (title, sub) { $('.floorname', U.root).innerHTML = `${esc(title)}<small>${esc(sub || '')}</small>`; };
  U.setObjective = function (t) { const o = $('.objective', U.root); if (o.textContent !== t) o.textContent = t; };
  U.setBoss = function (e) {
    const bb = $('.bossbar', U.root);
    if (!e) { bb.classList.add('hidden'); return; }
    bb.classList.remove('hidden');
    $('.bn', bb).textContent = e.def.name; $('.bt', bb).textContent = e.def.title;
    ghostBoss = 1;
  };
  U.refreshRelics = function () {
    const box = $('.hud-bl', U.root);
    const counts = {}, order = [];
    for (const id of G.player.relics) { if (!counts[id]) order.push(id); counts[id] = (counts[id] || 0) + 1; }
    box.innerHTML = '';
    for (const id of order) {
      const r = G.RELIC_BY_ID[id], c = G.RARITY[r.rarity].color;
      const d = el('div', 'ricon', `${esc(r.icon)}${counts[id] > 1 ? `<sub>${counts[id]}</sub>` : ''}`);
      d.style.setProperty('--c', c); d.title = r.name + '：' + r.desc;
      box.appendChild(d);
    }
  };
  const sp = { x: 0, y: 0, z: 0 };
  U.update = function (dt, realDt) {
    const P = G.player, g = G.game;
    if (!P.stats) return;
    // hp & energy
    const hpK = G.clamp(P.hp / P.stats.maxHp, 0, 1);
    ghostHp = hpK > ghostHp ? hpK : G.damp(ghostHp, hpK, 3, realDt);
    $('.fill', U.hpBar).style.width = hpK * 100 + '%';
    $('.ghost', U.hpBar).style.width = ghostHp * 100 + '%';
    $('.shield', U.hpBar).style.width = (P.shieldHp > 0 ? Math.min(1, P.shieldHp / P.stats.maxHp) * 100 : 0) + '%';
    U.setText($('.txt', U.hpBar), Math.ceil(P.hp) + ' / ' + P.stats.maxHp + (P.shieldHp > 0 ? '  +' + Math.ceil(P.shieldHp) : ''));
    $('.heart', U.hpBar).style.transform = 'translateY(-50%) scale(' + (1 + (hpK < 0.3 ? Math.abs(Math.sin(performance.now() * 0.008)) * 0.25 : 0)) + ')';
    U.hpBar.classList.toggle('low', hpK < 0.3);
    $('.fill', U.enBar).style.width = (P.energy / P.stats.maxEnergy) * 100 + '%';
    U.setText($('.txt', U.enBar), Math.floor(P.energy) + ' / ' + P.stats.maxEnergy);
    U.setText($('.embers b', U.root), P.embers);
    const rv = $('.revive', U.root);
    rv.classList.toggle('hidden', !(P.revives > 0)); U.setText($('b', rv), '×' + P.revives);
    // Bubu's face
    U.hurtT -= realDt; U.happyT -= realDt;
    const mood = U.hurtT > 0 ? 'hurt' : hpK < 0.3 ? 'low' : U.happyT > 0 ? 'happy' : 'normal';
    if (U.face.dataset.mood !== mood) U.face.dataset.mood = mood;
    // Yier's hug badge
    const Bd = G.buddy;
    const showY = g.state === 'run' && Bd && Bd.root;
    U.yierBadge.classList.toggle('hidden', !showY);
    if (showY) {
      const k = G.clamp(1 - Bd.hugCd / 22, 0, 1);
      U.yierBadge.style.setProperty('--p', Math.round(k * 100) + '%');
      U.yierBadge.classList.toggle('ready', k >= 1);
      U.yierBadge.title = k >= 1 ? '一二的抱抱准备好了：布布血少时她会来帮忙' : '一二的抱抱正在准备';
    }
    // slots
    const slot = (k, cdFrac, cnt, ready) => {
      const s = $(`.slot[data-k="${k}"]`, U.root);
      $('.cd', s).style.height = G.clamp(cdFrac, 0, 1) * 100 + '%';
      U.setText($('.cnt', s), cnt);
      s.classList.toggle('ready', !!ready);
    };
    slot('dash', P.dashCharges > 0 ? 0 : 1 - P.dashRecharge / (0.9 * P.stats.dashCd), P.dashMax > 1 ? P.dashCharges : '', P.dashCharges > 0);
    slot('bolt', P.energy >= 20 ? 0 : 1 - P.energy / 20, Math.floor(P.energy / 20), P.energy >= 20);
    slot('nova', P.novaCdT / (9 * P.stats.novaCd), P.novaCdT > 0 ? Math.ceil(P.novaCdT) : '', P.novaCdT <= 0);
    slot('flask', 0, P.flasks + '/' + P.flasksMax, P.flasks > 0);
    // boss
    const B = G.enemies.boss;
    if (B && B.alive) {
      const k = B.hp / B.maxHp;
      ghostBoss = k > ghostBoss ? k : G.damp(ghostBoss, k, 2.5, realDt);
      const bb = $('.bossbar', U.root);
      $('.fill', bb).style.width = k * 100 + '%'; $('.ghost', bb).style.width = ghostBoss * 100 + '%';
    }
    // enemy bars
    let bi = 0;
    for (const e of G.enemies.list) {
      if (bi >= U.bars.length) break;
      if (!e.alive || e.boss || e.spawning || e.hp >= e.maxHp) continue;
      if (!G.fx.toScreen(e.x, (e.def.h || 1.5) + 0.9 + (e.elite ? 0.4 : 0), e.z, sp)) continue;
      const b = U.bars[bi++];
      b.style.display = 'block';
      b.style.transform = `translate(${sp.x | 0}px,${sp.y | 0}px) translate(-50%,-50%)`;
      b.firstChild.style.width = (e.hp / e.maxHp) * 100 + '%';
      b.classList.toggle('elite', !!e.elite);
    }
    for (; bi < U.bars.length; bi++) if (U.bars[bi].style.display !== 'none') U.bars[bi].style.display = 'none';
    // interaction prompt
    const it = g.nearInteract;
    if (it && !U.blocking()) {
      if (G.fx.toScreen(it.x, it.h || 2.6, it.z, sp)) {
        U.promptEl.classList.remove('hidden');
        if (U.promptEl._for !== it || U.promptEl._label !== it.label) { U.promptEl._for = it; U.promptEl._label = it.label; U.promptEl.innerHTML = `<b>${G.input.pad?.active ? padLabel('A') : 'E'}</b>${esc(it.label)}`; }
        // The HUD stays transparent to pointer events so aiming still works.
        const cursor=G.input.mouse;
        U.promptEl.classList.toggle('hovered',cursor.inside && !G.input.locked &&
          Math.abs(cursor.x-sp.x)<88 && cursor.y<=sp.y && cursor.y>sp.y-46);
        U.promptEl.style.transform = `translate(${sp.x | 0}px,${sp.y | 0}px) translate(-50%,-100%)`;
      } else U.promptEl.classList.add('hidden');
    } else U.promptEl.classList.add('hidden');
    // minimap (10 fps)
    miniT -= realDt;
    if (miniT <= 0) { miniT = 0.1; drawMinimap(); }
    // fps
    frames++; fpsT += realDt;
    if (fpsT >= 0.5) { $('.fps', U.root).textContent = Math.round(frames / fpsT) + ' FPS'; frames = 0; fpsT = 0; }
  };

  function drawMinimap() {
    const c = U.miniCtx, L = G.world.level;
    if (!c || !L) return;
    const W = U.mini.width, H = U.mini.height;
    c.clearRect(0, 0, W, H);
    if (L.camp) { U.mini.style.display = 'none'; return; }
    U.mini.style.display = '';
    const s = Math.min((W - 8) / L.W, (H - 8) / L.H);
    const ox = (W - L.W * s) / 2, oy = (H - L.H * s) / 2;
    const B = L.biome;
    // rooms and bridges that were seen; y flipped so up on the map is +z in the world (= up on screen)
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      const i = y * L.W + x, t = L.tiles[i];
      if (t === 0) continue;
      const rid = L.roomId[i];
      let seen;
      if (rid >= 0) seen = L.rooms[rid].seen;
      else { seen = false; for (const r of L.rooms) if (r.seen && Math.abs(x - r.cx) < 12 && Math.abs(y - r.cy) < 12) { seen = true; break; } }
      if (!seen) continue;
      const room = rid >= 0 ? L.rooms[rid] : null;
      c.fillStyle = t === 2 ? 'rgba(20,14,12,.9)' : t === 3 ? 'rgba(140,110,90,.55)' : room && !room.cleared ? 'rgba(160,70,50,.75)' : room && room.visited ? 'rgba(210,190,170,.7)' : 'rgba(150,135,120,.45)';
      c.fillRect(ox + x * s, oy + (L.H - 1 - y) * s, Math.ceil(s), Math.ceil(s));
    }
    // room icons: little round badges with a glyph, so a glance tells what's where
    const icon = { exit: ['#ffd36b', '门'], treasure: ['#5fc8ff', '宝'], shop: ['#7dffb0', '店'], shrine: ['#d46bff', '祈'], elite: ['#ff7a5a', '强'], boss: ['#ff4a5a', '王'] };
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 8px sans-serif';
    for (const r of L.rooms) {
      if (!r.seen || !icon[r.type]) continue;
      if (r.type === 'treasure' && r.looted) continue;
      const [col, ch] = icon[r.type], x = ox + (r.cx + 0.5) * s, y = oy + (L.H - 0.5 - r.cy) * s;
      c.fillStyle = col; c.strokeStyle = '#3a2a2a'; c.lineWidth = 1.5;
      c.beginPath(); c.arc(x, y, 6, 0, 6.29); c.fill(); c.stroke();
      c.fillStyle = '#3a2a2a'; c.fillText(ch, x, y + 0.5);
    }
    // player: a tiny 布布 head (ears + face), with a pointer for facing
    const P = G.player;
    const px = ox + (P.x / G.TILE) * s, py = oy + (L.H - P.z / G.TILE) * s;
    c.strokeStyle = B.accent; c.lineWidth = 2;
    c.beginPath(); c.moveTo(px + Math.sin(P.facing) * 5, py - Math.cos(P.facing) * 5); c.lineTo(px + Math.sin(P.facing) * 10, py - Math.cos(P.facing) * 10); c.stroke();
    c.fillStyle = '#caa38b'; c.strokeStyle = '#41251f'; c.lineWidth = 1.2;
    for (const sx of [-1, 1]) { c.beginPath(); c.arc(px + sx * 3.6, py - 3.4, 1.9, 0, 6.29); c.fill(); c.stroke(); }
    c.beginPath(); c.ellipse(px, py, 5, 4.2, 0, 0, 6.29); c.fill(); c.stroke();
    c.fillStyle = '#41251f'; c.fillRect(px - 2.2, py - 0.6, 1.2, 1.2); c.fillRect(px + 1, py - 0.6, 1.2, 1.2);
    // 一二 follows along
    const Bd = G.buddy;
    if (Bd && Bd.root && Bd.x != null) {
      const bx = ox + (Bd.x / G.TILE) * s, by = oy + (L.H - Bd.z / G.TILE) * s;
      c.fillStyle = '#2a2222'; for (const sx of [-1, 1]) { c.beginPath(); c.arc(bx + sx * 2.6, by - 2.6, 1.4, 0, 6.29); c.fill(); }
      c.fillStyle = '#fbf8f2'; c.strokeStyle = '#2e2424'; c.beginPath(); c.arc(bx, by, 3.2, 0, 6.29); c.fill(); c.stroke();
    }
    // portal
    const pt = G.game.portal;
    if (pt) { c.strokeStyle = '#fff'; c.beginPath(); c.arc(ox + (pt.x / G.TILE) * s, oy + (L.H - pt.z / G.TILE) * s, 4, 0, 6.29); c.stroke(); }
  }
})();
