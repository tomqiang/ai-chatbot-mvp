const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function start() {
  const events = {}, canvasEvents = {}, emitted = [];
  const G = { emit: (ev) => emitted.push(ev), game: { state: 'run' } };
  const window = {
    G, innerWidth: 800, innerHeight: 400,
    addEventListener(key, fn) { (events[key] ??= []).push(fn); },
  };
  const document = { addEventListener() {}, hidden: false };
  const dir = path.join(__dirname, '../public/games/ashlight/js');
  const ctx = vm.createContext({ window, document, console, setInterval: () => 0 });
  vm.runInContext(fs.readFileSync(path.join(dir, 'input.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'touch.js'), 'utf8'), ctx);
  const I = G.input;
  delete I.touch.attach; // DOM layer is not under test here; the input logic is
  const canvas = {
    addEventListener(key, fn) { (canvasEvents[key] ??= []).push(fn); },
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  I.attach(canvas);
  return {
    G, I, T: I.touch, emitted,
    key: (type, code) => events[type].forEach((fn) => fn({ code, target: { tagName: 'BODY' }, preventDefault() {} })),
    canvasFire: (type, e) => (canvasEvents[type] || []).forEach((fn) => fn(e)),
    winFire: (type, e) => (events[type] || []).forEach((fn) => fn(e)),
  };
}

test('stick sectors: dead zone, 8-way directions, rim sprint', () => {
  const { T } = start();
  assert.deepEqual([...T.sectorKeys(0.1, 0.05)], []); // inside dead zone
  assert.deepEqual([...T.sectorKeys(0, 0.5)], ['up', 'KeyW']);
  assert.deepEqual([...T.sectorKeys(0.4, 0.4)], ['up', 'KeyW', 'right', 'KeyD']);
  assert.deepEqual([...T.sectorKeys(0.5, 0)], ['right', 'KeyD']);
  assert.deepEqual([...T.sectorKeys(0.4, -0.4)], ['down', 'KeyS', 'right', 'KeyD']);
  assert.deepEqual([...T.sectorKeys(0, -0.5)], ['down', 'KeyS']);
  assert.deepEqual([...T.sectorKeys(-0.4, -0.4)], ['down', 'KeyS', 'left', 'KeyA']);
  assert.deepEqual([...T.sectorKeys(-0.5, 0)], ['left', 'KeyA']);
  assert.deepEqual([...T.sectorKeys(-0.4, 0.4)], ['up', 'KeyW', 'left', 'KeyA']);
  // just past the 22.5 degree boundary flips from straight to diagonal
  assert.deepEqual([...T.sectorKeys(0.19, 0.5)], ['up', 'KeyW']);
  assert.deepEqual([...T.sectorKeys(0.22, 0.5)], ['up', 'KeyW', 'right', 'KeyD']);
  // rim push adds ShiftLeft (souls sprint), a normal push does not
  assert.ok(T.sectorKeys(0, 0.95).includes('ShiftLeft'));
  assert.ok(!T.sectorKeys(0, 0.9).includes('ShiftLeft'));
});

test('applyStick feeds both modes and clears cleanly', () => {
  const { I, T } = start();
  T.applyStick(0.4, 0.4);
  assert.ok(I.down('up') && I.down('right'));       // classic player.js movement
  assert.ok(I.code('KeyW') && I.code('KeyD'));      // souls hero.js movement
  assert.ok(T.mag > 0.5 && T.x > 0 && T.z > 0);     // analog vector kept for consumers
  T.applyStick(0, 1);
  assert.ok(I.code('ShiftLeft'));                   // sprint at the rim
  assert.ok(!I.down('dash') && !I.hit('dash'));     // ...but never classic dash (Shift maps to dash on keyboard)
  assert.ok(!I.down('right'));                      // previous sector released
  T.applyStick(0, 0);
  assert.ok(!I.down('up') && !I.code('KeyW') && !I.code('ShiftLeft'));
  assert.equal(T.mag, 0);
});

test('buttons feed action + code channels without cross-triggering', () => {
  const { I, T, emitted } = start();
  T.press('attack');
  assert.ok(I.hit('attack') && I.down('attack'));   // classic
  assert.ok(I.codeHit('KeyJ') && I.code('KeyJ'));   // souls light attack
  assert.ok(emitted.includes('gesture'));           // audio unlock
  I.endFrame();
  assert.ok(!I.hit('attack') && !I.codeHit('KeyJ')); // hits are one frame
  assert.ok(I.down('attack') && I.code('KeyJ'));     // held survives
  T.release('attack');
  assert.ok(!I.down('attack') && !I.code('KeyJ'));

  T.press('heavy');
  assert.ok(I.hit('bolt') && I.codeHit('KeyK'));
  T.release('heavy'); I.endFrame();

  T.press('roll');
  assert.ok(I.hit('dash') && I.codeHit('Space'));
  T.release('roll'); I.endFrame();

  T.press('guard'); // held only, souls guard; must not fire classic bolt
  assert.ok(I.code('KeyL') && !I.down('bolt') && !I.hit('bolt'));
  T.release('guard');
  assert.ok(!I.code('KeyL'));

  T.press('lock'); // KeyQ code only: classic nova is the 'nova' action and must stay silent
  assert.ok(I.codeHit('KeyQ') && !I.hit('nova') && !I.down('nova'));
  T.release('lock'); I.endFrame();

  T.press('nova'); // action only: souls lock-on reads KeyQ and must stay silent
  assert.ok(I.hit('nova') && !I.codeHit('KeyQ'));
  T.release('nova'); I.endFrame();

  T.press('interact');
  assert.ok(I.hit('interact') && I.codeHit('KeyE'));
  T.release('interact'); I.endFrame();

  T.press('flask');
  assert.ok(I.hit('flask') && I.codeHit('KeyR'));
  T.release('flask'); I.endFrame();

  T.press('pause');
  assert.ok(I.hit('pause'));
  T.release('pause');
});

test('releasing one of two keys sharing an action keeps the action down', () => {
  const { I, key } = start();
  key('keydown', 'KeyW');
  assert.ok(I.down('up') && I.hit('up'));
  I.endFrame();
  key('keydown', 'ArrowUp');
  assert.ok(!I.hit('up')); // second key is not a fresh press
  key('keyup', 'KeyW');
  assert.ok(I.down('up')); // ArrowUp still held
  key('keyup', 'ArrowUp');
  assert.ok(!I.down('up'));
});

test('a finger on the canvas is not a mouse click', () => {
  const { I, emitted, canvasFire, winFire } = start();
  canvasFire('pointerdown', { pointerType: 'touch', button: 0, clientX: 600, clientY: 200 });
  assert.ok(!I.mouse.left && !I.mouse.leftPressed);
  assert.ok(!emitted.includes('canvasDown')); // no pointer lock attempt on phones
  assert.ok(emitted.includes('gesture'));      // but audio still unlocks
  canvasFire('pointermove', { pointerType: 'touch', clientX: 620, clientY: 190 });
  assert.ok(!I.mouse.inside); // touch drag is owned by touch.js, not the mouse path

  canvasFire('pointerdown', { pointerType: 'mouse', button: 0, clientX: 100, clientY: 100 });
  assert.ok(I.mouse.left && emitted.includes('canvasDown'));
  winFire('pointercancel', { pointerType: 'mouse', button: 0 });
  assert.ok(!I.mouse.left); // cancelled pointer does not leave the button stuck
});

test('clear() resets touch state too', () => {
  const { I, T } = start();
  T.press('attack');
  T.applyStick(0, 1);
  I.clear();
  assert.ok(!I.down('attack') && !I.down('up') && !I.code('ShiftLeft'));
  assert.equal(T.mag, 0);
});

test('coarse-pointer attach does not TDZ-crash (iPhone startup)', () => {
  // Regression: show() fires during attach on (pointer: coarse) devices and calls
  // syncVisibility(), which reads SLOT_LABELS/TOUCH_HELP. Those consts used to be
  // declared after show() was invoked -> "Cannot access 'SLOT_LABELS' before
  // initialization" and the game never booted on iPhone.
  const G = { emit() {}, game: { state: 'title' } };
  const el = () => ({
    children: [], style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; },
    querySelector: () => el(), querySelectorAll: () => [],
    addEventListener() {}, appendChild() {},
  });
  const window = {
    G, innerWidth: 844, innerHeight: 390,
    addEventListener() {},
    matchMedia: () => ({ matches: true }), // iPhone: coarse pointer
  };
  const document = {
    addEventListener() {}, hidden: false,
    createElement: () => el(),
    body: { appendChild() {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    // syncVisibility reads SLOT_LABELS/TOUCH_HELP only when these nodes exist —
    // return real stubs so the TDZ path actually executes
    querySelectorAll: (sel) => sel.includes('.slot')
      ? [{ textContent: 'Space' }, { textContent: 'F' }, { textContent: 'G' }, { textContent: 'R' }]
      : sel.includes('.keys')
        ? [{ parentElement: { querySelector: () => null, insertBefore() {} } }]
        : [],
  };
  const dir = path.join(__dirname, '../public/games/ashlight/js');
  const ctx = vm.createContext({ window, document, console, setInterval: () => 0, navigator: {} });
  vm.runInContext(fs.readFileSync(path.join(dir, 'input.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'touch.js'), 'utf8'), ctx);
  const canvas = { addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  assert.doesNotThrow(() => G.input.touch.attach(canvas));
  assert.equal(G.input.touch.shown, true); // show() really ran during attach
});
