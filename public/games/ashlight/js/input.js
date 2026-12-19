// 烬灯 ASHLIGHT — keyboard and mouse input
(function () {
  const G = window.G;
  const I = (G.input = {
    keys: {}, pressed: {}, codes: {}, codeHits: {}, mouse: { x: 0, y: 0, dx: 0, dy: 0, left: false, right: false, middle: false, leftPressed: false, rightPressed: false, middlePressed: false, inside: false },
    locked: false,
    wheel: 0, enabled: true,
  });
  const map = {
    KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
    Space: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash', KeyQ: 'nova', KeyR: 'flask', KeyE: 'interact', KeyF: 'interact',
    Escape: 'pause', KeyP: 'pause', Tab: 'relics', Digit1: 'n1', Digit2: 'n2', Digit3: 'n3', Digit4: 'n4', Digit5: 'n5',
    Enter: 'confirm', KeyJ: 'attack', KeyK: 'bolt',
  };
  I.down = (a) => !!I.keys[a] || !!I.pad?.held[a];
  I.hit = (a) => !!I.pressed[a] || !!I.pad?.hits[a];
  I.endFrame = () => { I.pressed = {}; I.codeHits = {}; I.mouse.leftPressed = I.mouse.rightPressed = I.mouse.middlePressed = false; I.mouse.dx = I.mouse.dy = 0; I.wheel = 0; };
  // raw key codes, for the souls mode's own layout
  I.code = (c) => !!I.codes[c] || !!I.pad?.held[c];
  I.codeHit = (c) => !!I.codeHits[c] || !!I.pad?.hits[c];
  I.clear = () => { I.keys = {}; I.pressed = {}; I.codes = {}; I.codeHits = {}; I.mouse.left = I.mouse.right = I.mouse.middle = false; };
  // pointer lock: the souls camera turns with the mouse
  I.lock = function () { const c = I.canvas; if (c && c.requestPointerLock && !I.locked) { try { const p = c.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {} } };
  I.unlock = function () { if (I.locked && document.exitPointerLock) document.exitPointerLock(); };

  I.attach = function (canvas) {
    I.canvas = canvas;
    I.pad?.attach();
    document.addEventListener('pointerlockchange', () => { const was = I.locked; I.locked = document.pointerLockElement === canvas; if (was && !I.locked) G.emit('unlock'); });
    window.addEventListener('keydown', (e) => {
      if (!(e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName))) { if (!I.codes[e.code]) I.codeHits[e.code] = true; I.codes[e.code] = true; }
      const a = map[e.code];
      if (!a) return;
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && a !== 'pause') return;
      if (a === 'relics' || a === 'dash' || (a && a.startsWith('n'))) e.preventDefault();
      if (!I.keys[a]) I.pressed[a] = true;
      I.keys[a] = true;
    });
    window.addEventListener('keyup', (e) => { I.codes[e.code] = false; const a = map[e.code]; if (a) I.keys[a] = false; });
    window.addEventListener('blur', () => { I.clear(); G.emit('blur'); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { I.clear(); G.emit('blur'); } });
    const pos = (e) => { const r = canvas.getBoundingClientRect(); I.mouse.x = e.clientX - r.left; I.mouse.y = e.clientY - r.top; };
    canvas.addEventListener('pointermove', (e) => { pos(e); I.mouse.inside = true; if (I.locked || I.mouse.drag) { I.mouse.dx += e.movementX || 0; I.mouse.dy += e.movementY || 0; } });
    canvas.addEventListener('pointerdown', (e) => {
      pos(e);
      if (e.button === 0) { I.mouse.left = true; I.mouse.leftPressed = true; }
      if (e.button === 2) { I.mouse.right = true; I.mouse.rightPressed = true; }
      if (e.button === 1) { I.mouse.middle = true; I.mouse.middlePressed = true; e.preventDefault(); }
      G.emit('gesture'); G.emit('canvasDown', e);
    });
    window.addEventListener('pointerup', (e) => { if (e.button === 0) I.mouse.left = false; if (e.button === 2) I.mouse.right = false; if (e.button === 1) I.mouse.middle = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { I.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    window.addEventListener('keydown', () => G.emit('gesture'), { once: false });
  };
})();
