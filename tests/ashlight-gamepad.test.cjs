const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function controller(index, id) {
  return { index, id, connected: true, mapping: 'standard', axes: [0,0,0,0], buttons: Array(17).fill(0) };
}
function start(...pads) {
  const events = {};
  let pauses = 0;
  const G = {
    save: { settings: { shake: true } }, input: {}, emit() {}, game: { state: 'souls' }, souls: { pause() { pauses++; } },
    ui: { padHints() {}, top: () => null, blocking: () => false },
  };
  const window = { G, addEventListener(key, fn) { (events[key] ??= []).push(fn); } };
  const navigator = { getGamepads: () => pads };
  const document = { hasFocus: () => true };
  const script = fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js/gamepad.js'), 'utf8');
  vm.runInNewContext(script, { window, document, navigator, performance });
  const pad = G.input.pad;
  pad.attach();
  return { pad, navigator, settings:G.save.settings, step: () => pad.poll(1/60), pauses: () => pauses,
    fire: key => events[key].forEach(fn => fn({})) };
}

test('another controller can take over from a held or drifting device, including sparse slots', () => {
  const xbox = controller(0,'Xbox'), ps = controller(2,'DualSense');
  const {pad,step} = start(xbox,null,ps);
  xbox.axes[0] = .45;
  xbox.buttons[5] = 1; step();
  assert.ok(pad.hits.KeyJ);
  ps.buttons[5] = 1; step();
  assert.ok(pad.ps && pad.hits.KeyJ);
  step();
  assert.ok(!pad.hits.KeyJ && pad.held.KeyJ && !pad.x);
  xbox.buttons[1] = 1; step();
  assert.ok(!pad.ps && pad.hits.Space);
  ps.axes[1] = -1; step();
  assert.ok(pad.ps && pad.z === 1);
});

test('unmapped Sony triggers, D-pad, right stick and face buttons use the DirectInput layout', () => {
  const ps = controller(0,'Wireless Controller (Vendor: 054c Product: 0ce6)');
  ps.mapping = '';
  ps.axes = [0,0,0,-1,-1,0,0,0,0,3.28];
  const {pad,step} = start(ps);
  step();
  assert.equal(pad.active, false);
  ps.buttons[1] = 1; step();
  assert.ok(pad.hits.KeyE && !pad.hits.Space && !pad.ry && !pad.held.KeyK);
  ps.buttons[2] = 1; ps.axes[4] = 1; ps.axes[5] = -.8; ps.axes[9] = -3/7; step();
  assert.ok(pad.hits.Space && pad.hits.KeyK && pad.ry < -.5 && pad.hits.KeyC);
});

test('standard Sony uses browser button order and reconnects after focus change and unplug', () => {
  const ps = controller(0,'DualSense Wireless Controller');
  const {pad,step,fire,pauses} = start(ps);
  ps.buttons[0] = 1; step();
  assert.ok(pad.hits.KeyE);
  fire('blur');
  assert.ok(!pad.held.KeyE);
  step();
  assert.ok(pad.held.KeyE && !pad.hits.KeyE);
  ps.connected = false; step(); step();
  assert.equal(pauses(),1);
  assert.ok(!pad.active);
  ps.connected = true; step();
  assert.ok(pad.active && pad.hits.KeyE);
});

test('blocked gamepad access is visible and can recover', () => {
  const xbox = controller(0,'Xbox');
  const {pad,step,navigator} = start(xbox);
  navigator.getGamepads = () => { throw new Error('denied'); };
  step();
  assert.match(pad.status,/受限/);
  navigator.getGamepads = () => [xbox];
  xbox.buttons[0] = 1; step();
  assert.ok(pad.active && pad.hits.KeyE);
});

test('only the active pad rumbles and an unavailable motor never breaks input', () => {
  const xbox = controller(0,'Xbox'), ps = controller(1,'DualSense');
  const pulses = [];
  ps.vibrationActuator = {playEffect: (type, effect) => pulses.push({type,effect})};
  const {pad, step, settings} = start(xbox,ps);
  pad.rumble(2);
  ps.buttons[5]=1; step();
  settings.shake=false;
  pad.rumble(2);
  assert.equal(pulses.length,0);
  settings.shake=true;
  pad.rumble(2);
  assert.equal(pulses.length,1);
  assert.equal(pulses[0].type,'dual-rumble');
  assert.ok(pulses[0].effect.strongMagnitude>0);
  xbox.buttons[1]=1; step();
  assert.ok(pad.hits.Space);
  assert.doesNotThrow(() => pad.rumble(2));
});
