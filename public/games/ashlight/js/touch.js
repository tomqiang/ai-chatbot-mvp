// 烬灯 ASHLIGHT — touch controls: left virtual stick, right buttons, right-half drag to turn the camera.
// Every button feeds BOTH input channels at once: the classic action name (player.js/game.js read
// hit('attack') etc.) and the souls key code (hero.js/souls.js read codeHit('KeyJ') etc.). The two
// modes never read each other's channel, so nothing double-triggers. The stick likewise writes
// direction actions (up/down/left/right) plus WASD codes, so both modes' existing movement code
// eats it unchanged; pushing the stick to the rim adds ShiftLeft (souls sprint; classic dash is the
// 'dash' action, which the stick never writes, so it cannot dash by accident).
(function () {
  const G = window.G, I = G.input, T = I.touch;
  const DEAD = 0.16, SPRINT = 0.92, DRAG_SCALE = 1.6;

  T.BUTTONS = {
    attack:   { label: '攻击', keys: ['attack', 'KeyJ'] },
    heavy:    { label: '重击', keys: ['bolt', 'KeyK'] },       // classic 灯火弹 / souls heavy
    roll:     { label: '翻滚', keys: ['dash', 'Space'] },       // classic dash / souls roll
    guard:    { label: '格挡', keys: ['KeyL'] },                // held; souls guard (classic has no guard)
    lock:     { label: '锁定', keys: ['KeyQ'] },                // code only: 'nova' action would fire classic nova
    interact: { label: '互动', keys: ['interact', 'KeyE'] },
    flask:    { label: '回血', keys: ['flask', 'KeyR'] },
    nova:     { label: '新星', keys: ['nova'] },
    skill:    { label: '战技', keys: ['KeyT'] },                 // action only: KeyQ code would toggle souls lock-on
    pause:    { label: '暂停', keys: ['pause'] },
  };
  const DIR_KEYS = { up: ['up', 'KeyW'], down: ['down', 'KeyS'], left: ['left', 'KeyA'], right: ['right', 'KeyD'] };
  const SECTORS = [['up'], ['up', 'right'], ['right'], ['down', 'right'], ['down'], ['down', 'left'], ['left'], ['up', 'left']];

  // stick vector (x right, z forward) -> the held keys for its 45° sector; [] inside the dead zone
  T.sectorKeys = function (x, z) {
    const mag = Math.hypot(x, z);
    if (mag < DEAD) return [];
    const idx = ((Math.round(Math.atan2(x, z) / (Math.PI / 4)) % 8) + 8) % 8;
    const keys = SECTORS[idx].flatMap((d) => DIR_KEYS[d]);
    if (mag > SPRINT) keys.push('ShiftLeft');
    return keys;
  };

  let stickKeys = [];
  T.applyStick = function (x, z) {
    const mag = Math.min(1, Math.hypot(x, z));
    if (mag > 0) { x = x / Math.hypot(x, z) * mag; z = z / Math.hypot(x, z) * mag; }
    const scaled = mag < DEAD ? 0 : (mag - DEAD) / (1 - DEAD);
    T.x = mag ? x / mag * scaled : 0;
    T.z = mag ? z / mag * scaled : 0;
    T.mag = mag;
    for (const k of stickKeys) delete T.held[k];
    stickKeys = T.sectorKeys(x, z);
    for (const k of stickKeys) T.held[k] = true;
    // classic mode aims at the mouse: park the aim point in the stick direction so attacks and
    // bolts face where Bubu is running (and keep facing that way after the stick is released)
    const state = G.game && G.game.state;
    if (scaled > 0 && (state === 'run' || state === 'camp') && typeof window !== 'undefined' && window.innerWidth) {
      I.mouse.inside = true;
      I.mouse.x = window.innerWidth / 2 + T.x * 150;
      I.mouse.y = window.innerHeight / 2 - T.z * 150;
    }
  };

  T.press = function (id) {
    const b = T.BUTTONS[id]; if (!b) return;
    for (const k of b.keys) { if (!T.held[k]) T.hits[k] = true; T.held[k] = true; }
    G.emit('gesture');
  };
  T.release = function (id) {
    const b = T.BUTTONS[id]; if (!b) return;
    for (const k of b.keys) delete T.held[k];
  };
  T.reset = function () {
    T.held = {}; T.hits = {}; stickKeys = [];
    T.x = T.z = T.mag = 0; T.active = false;
    if (T._domReset) T._domReset();
  };

  // ---------------------------------------------------------------- DOM layer
  T.attach = function (canvas) {
    if (typeof document === 'undefined' || T._layer) return;
    const layer = document.createElement('div');
    layer.id = 'touch-ui';
    layer.innerHTML = '<div class="tstick"><div class="tknob"></div></div>' +
      Object.keys(T.BUTTONS).map((id) =>
        `<button type="button" class="tbtn tb-${id}" data-tb="${id}" aria-label="${T.BUTTONS[id].label}">${T.BUTTONS[id].label}</button>`).join('');
    document.body.appendChild(layer);
    T._layer = layer;
    const stickEl = layer.querySelector('.tstick'), knob = layer.querySelector('.tknob');
    const pointers = new Map(); // pointerId -> { role: 'stick'|'drag'|'btn', id?, cx, cy, lx, ly }
    const RADIUS = 52;
    // declared before show() can run: on coarse-pointer devices show() fires during attach,
    // and syncVisibility() reads these — const does not hoist (TDZ crash on iPhone)
    const SLOT_LABELS = ['翻滚', '重击', '新星', '回血'];
    const TOUCH_HELP = [['左摇杆', '移动（推到边缘奔跑）'], ['攻击 / 重击', '轻攻击 / 重攻击·灯火弹'], ['翻滚', '翻滚 / 冲刺'],
      ['格挡（按住）', '举盾'], ['锁定', '锁定敌人'], ['互动', '互动'], ['回血', '喝药'], ['新星', '灯焰新星（经典）'],
      ['拖动右半屏', '转动镜头'], ['暂停', '暂停 / 关闭菜单']]
      .map(([k, v]) => `<div><b>${k}</b><span>${v}</span></div>`).join('');

    const show = () => {
      if (T.shown) return;
      T.shown = true;
      document.body.classList.add('using-touch');
      syncVisibility();
    };
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) show();
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') show(); }, { capture: true, passive: true });
    window.addEventListener('touchstart', show, { capture: true, passive: true });

    function knobTo(dx, dy) { knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`; }
    function stickHome() { stickEl.style.left = ''; stickEl.style.right = ''; stickEl.style.top = ''; stickEl.style.bottom = ''; knobTo(0, 0); }
    T._domReset = () => {
      pointers.clear();
      layer.querySelectorAll('.tbtn.on').forEach((el) => el.classList.remove('on'));
      stickHome();
    };

    function stickMove(p, e) {
      let dx = e.clientX - p.cx, dy = e.clientY - p.cy;
      const d = Math.hypot(dx, dy);
      if (d > RADIUS) { dx = dx / d * RADIUS; dy = dy / d * RADIUS; }
      knobTo(dx, dy);
      T.applyStick(dx / RADIUS, -dy / RADIUS);
    }

    // buttons: each tracks its own pointerId, so multi-touch (stick + attack + roll) just works
    layer.querySelectorAll('.tbtn').forEach((el) => {
      const id = el.dataset.tb;
      el.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        e.preventDefault(); e.stopPropagation();
        show();
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
        pointers.set(e.pointerId, { role: 'btn', id });
        el.classList.add('on');
        T.press(id);
        if (navigator.vibrate) navigator.vibrate(8);
      });
      const end = (e) => {
        const p = pointers.get(e.pointerId);
        if (!p || p.role !== 'btn' || p.id !== id) return;
        pointers.delete(e.pointerId);
        el.classList.remove('on');
        T.release(id);
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    });

    // canvas fingers: left/lower area = floating stick, right half = camera drag.
    // (Buttons sit above the canvas, so their pointers never reach here.)
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      show();
      G.emit('gesture');
      const state = G.game && G.game.state;
      if (!['run', 'camp', 'souls', 'soulsDead', 'dying'].includes(state) || (G.ui && G.ui.blocking())) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      // left-hand layout mirrors everything: stick zone on the right, camera drag on the left
      const lefty = document.body.classList.contains('touch-left');
      const inStickZone = lefty ? e.clientX > window.innerWidth * 0.55 : e.clientX < window.innerWidth * 0.45;
      if (inStickZone && ![...pointers.values()].some((p) => p.role === 'stick')) {
        const cx = lefty
          ? Math.max(window.innerWidth * 0.55, Math.min(window.innerWidth - 76, e.clientX))
          : Math.max(76, Math.min(window.innerWidth * 0.45, e.clientX));
        const cy = Math.max(window.innerHeight * 0.35, Math.min(window.innerHeight - 76, e.clientY));
        stickEl.style.left = (cx - 66) + 'px';
        stickEl.style.top = (cy - 66) + 'px';
        stickEl.style.bottom = 'auto';
        pointers.set(e.pointerId, { role: 'stick', cx, cy });
        T.active = true;
        stickMove(pointers.get(e.pointerId), e);
      } else if (![...pointers.values()].some((p) => p.role === 'drag')) {
        pointers.set(e.pointerId, { role: 'drag', lx: e.clientX, ly: e.clientY });
        I.mouse.inside = true; I.mouse.x = e.clientX; I.mouse.y = e.clientY;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p || e.pointerType !== 'touch') return;
      e.preventDefault();
      if (p.role === 'stick') stickMove(p, e);
      else if (p.role === 'drag') {
        // souls camera consumes mouse.dx/dy exactly like pointer-lock mouse movement
        I.mouse.dx += (e.clientX - p.lx) * DRAG_SCALE;
        I.mouse.dy += (e.clientY - p.ly) * DRAG_SCALE;
        I.mouse.inside = true; I.mouse.x = e.clientX; I.mouse.y = e.clientY;
        p.lx = e.clientX; p.ly = e.clientY;
      }
    });
    const endCanvas = (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      pointers.delete(e.pointerId);
      if (p.role === 'stick') { T.active = false; T.applyStick(0, 0); stickHome(); }
      if (p.role === 'drag' && (G.game && G.game.state === 'souls')) I.mouse.inside = false;
    };
    canvas.addEventListener('pointerup', endCanvas);
    canvas.addEventListener('pointercancel', endCanvas);

    // visibility: controls only in play states; an open overlay hides everything but pause
    // (pause closes the overlay). Also swaps keyboard/gamepad copy for touch copy on the
    // title screen, in help overlays and on the HUD skill slots — ui.js/gamepad.js are not
    // ours to edit, so the text is overridden here while touch is the active input.
    function syncVisibility() {
      const state = G.game && G.game.state;
      const inPlay = ['run', 'camp', 'souls', 'soulsDead', 'dying'].includes(state);
      layer.classList.toggle('show', !!(T.shown && inPlay));
      layer.classList.toggle('overlay-open', !!(G.ui && G.ui.blocking()));
      if (!T.shown || (I.pad && I.pad.active)) return;
      document.querySelectorAll('.pad-status').forEach((el) => {
        const t = '触屏：左摇杆移动 · 右侧按钮 · 拖右半屏转镜头';
        if (el.textContent !== t) el.textContent = t;
      });
      document.querySelectorAll('.slot .key').forEach((el, i) => {
        if (SLOT_LABELS[i] && el.textContent !== SLOT_LABELS[i]) el.textContent = SLOT_LABELS[i];
      });
      document.querySelectorAll('.keys.keyboard-keys').forEach((el) => {
        if (el.parentElement && !el.parentElement.querySelector('.touch-keys')) {
          const d = document.createElement('div');
          d.className = 'keys touch-keys';
          d.innerHTML = TOUCH_HELP;
          el.parentElement.insertBefore(d, el);
        }
      });
    }
    setInterval(syncVisibility, 200);
    syncVisibility();
  };
})();
