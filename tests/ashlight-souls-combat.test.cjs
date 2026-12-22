const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Headless harness: load util + rig (clip table / stand-in bodies) + hero + foes in a vm,
// with Babylon and the rest of G stubbed to the surface those two files actually touch.
function setup() {
  class C3 {
    constructor(r = 0, g = 0, b = 0) { this.r = r; this.g = g; this.b = b; }
    scale(k) { return new C3(this.r * k, this.g * k, this.b * k); }
    clone() { return new C3(this.r, this.g, this.b); }
    set(r, g, b) { this.r = r; this.g = g; this.b = b; }
    static FromHexString() { return new C3(0.8, 0.6, 0.4); }
    static Black() { return new C3(); }
    static White() { return new C3(1, 1, 1); }
  }
  class V3 { constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); } set(x, y, z) { this.x = x; this.y = y; this.z = z; } }
  class Node3 {
    constructor() {
      this.position = new V3(); this.rotation = { x: 0, y: 0, z: 0, set() {} };
      this.scaling = { set() {}, setAll() {} };
    }
    setEnabled() {} dispose() {}
  }
  const BABYLON = { Color3: C3, Vector3: V3, TransformNode: Node3 };
  const codes = new Set(), hits = new Set();
  const G = {
    TEST: true, scene: {}, player: {}, game: {}, renderer: {},
    save: { settings: { quality: 'medium' } },
    input: { code: (c) => codes.has(c), codeHit: (c) => hits.has(c), mouse: { leftPressed: false, right: false } },
    audio: { play() {} },
    ui: { toast() {} },
    fx: { spawn() {}, burst() {}, spray() {}, ring() {}, number() {}, hitstop() {}, shake() {}, aberrate() {}, impact() {}, telegraph: () => null },
    polish: { dust() {}, kick() {}, land() {}, response: () => 40 },
    souls: { safeAt: () => false },
    world: {
      level: {}, losFlag: true,
      los() { return this.losFlag; },
      move(L, o, dx, dz) { o.x += dx; o.z += dz; },
      buildFlow() {}, flowDir: () => null, shotBlocked: () => false,
      freeSpot: (L, x, z) => ({ x, z }),
    },
  };
  for (const file of ['util', 'rig', 'hero', 'foes']) {
    const js = fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js', file + '.js'), 'utf8');
    vm.runInNewContext(js, { window: { G }, BABYLON, performance, Math }); // shared Math so tests can pin randomness
  }
  const H = G.hero;
  H.soulsSpawn(0, 0, 0);
  H.flasks = 3;
  const step = (dt = 1 / 60) => { G.heroCtl.update(dt, G.world.level, { yaw: 0 }); hits.clear(); };
  const press = (code) => { hits.add(code); step(); };
  return { G, H, codes, hits, step, press };
}
const foe = (G, type, x, z, o = {}) => G.foes.spawn({ type, x, z, facing: Math.PI, room: 1, ...o });

test('new foe DEFS are complete and use real bodies, weapons and clips', () => {
  const { G } = setup();
  const expect = {
    brute: { body: 'Skeleton_Warrior', scale: 1.45, hp: 380, poise: 90 },
    assassin: { body: 'Skeleton_Rogue', scale: 0.95, hp: 85, poise: 16 },
    exploder: { body: 'Skeleton_Minion', scale: 0.9, hp: 45, poise: 10 },
  };
  for (const [type, e] of Object.entries(expect)) {
    const d = G.foes.DEFS[type];
    assert.ok(d, type);
    for (const k in e) assert.equal(d[k], e[k], `${type}.${k}`);
    assert.ok(G.rig.BODIES.includes(d.body), type + ' body');
    for (const w of [d.right, d.left]) if (w) assert.ok(G.rig.WEAPONS.includes(w), type + ' weapon ' + w);
    for (const a of d.attacks) assert.ok(G.rig.CLIPS[a.clip], type + ' clip ' + a.clip);
    assert.ok(d.souls > 0 && d.r > 0 && d.sight > 0);
  }
  assert.ok(G.foes.DEFS.brute.armor && G.foes.DEFS.brute.attacks.some((a) => a.shock), 'brute is armoured with a shockwave slam');
  assert.ok(G.foes.DEFS.assassin.dodge > 0, 'assassin can sidestep');
  assert.deepEqual({ ...G.foes.DEFS.exploder.fuse }, { range: 2.6, time: 1.2, radius: 3.4, dmg: 34 });
  // retuned tracking / boss numbers
  assert.equal(G.foes.DEFS.boss.hp, 1750);
  assert.equal(G.foes.DEFS.boss.poise, 120);
  assert.equal(G.foes.DEFS.boss.turn, 1.8);
  assert.equal(G.foes.DEFS.warrior.turn, 2.2);
  assert.equal(G.foes.DEFS.minion.attacks[0].track, 0.25);
  assert.equal(G.foes.DEFS.minion.attacks[0].turn, 2.6);
});

test('stamina: bigger pool, cheaper moves, and an action must be affordable', () => {
  const { G, H, codes, press, step } = setup();
  assert.equal(H.maxSt, 100);
  assert.equal(G.heroCtl.MOVES.l1.stam, 13);
  assert.equal(G.heroCtl.MOVES.l1.arc, 120);
  assert.equal(G.heroCtl.MOVES.heavy.stam, 26);
  H.st = 12; H.stDelay = 9;
  press('KeyJ');
  assert.equal(H.act, 'free', 'cannot light-attack on 12 stamina');
  assert.equal(H.st, 12);
  H.st = 13;
  press('KeyJ');
  assert.equal(H.act, 'atk');
  assert.equal(H.st, 0);
  // roll costs 15 and its i-frames end at 0.34s
  H.soulsSpawn(0, 0, 0); codes.add('KeyW');
  H.st = 14; H.stDelay = 9; press('Space');
  assert.equal(H.act, 'free', 'cannot roll on 14 stamina');
  H.st = 15; press('Space');
  assert.equal(H.act, 'roll');
  H.actT = 0.2;
  assert.equal(H.takeHit({ dmg: 10, x: 0, z: 5 }), 'dodged');
  H.actT = 0.36;
  assert.equal(H.takeHit({ dmg: 10, x: 0, z: 5 }), 'hurt', 'roll i-frames are over by 0.36s');
  step();
});

test('parry: 0.14s window, 0.45s re-raise cooldown, projectiles only block, block costs more', () => {
  const { G, H, step } = setup();
  const raise = () => { G.input.mouse.right = true; step(0.01); };
  const lower = () => { G.input.mouse.right = false; step(0.01); };
  raise();
  assert.equal(H.takeHit({ dmg: 20, x: 0, z: 5, parryable: true }), 'parried');
  lower(); raise(); // re-raise inside the cooldown: block only
  const hp = H.hp, st = H.st;
  assert.equal(H.takeHit({ dmg: 20, x: 0, z: 5, parryable: true }), 'blocked');
  assert.equal(hp - H.hp, 2, 'chip is 12% of 20');
  assert.ok(Math.abs(st - H.st - 27) < 0.5, 'block stamina is 1.35x damage, got ' + (st - H.st));
  // projectile cannot be parried even on a fresh raise
  H.soulsSpawn(0, 0, 0); raise();
  assert.equal(H.takeHit({ dmg: 12, x: 0, z: 5, proj: true }), 'blocked');
  // holding the shield past the window cannot parry either
  H.soulsSpawn(0, 0, 0); raise();
  for (let i = 0; i < 20; i++) step(0.01); // guardT ~0.21
  assert.equal(H.takeHit({ dmg: 20, x: 0, z: 5, parryable: true }), 'blocked');
  // flank hits bypass the shield arc entirely
  H.soulsSpawn(0, 0, 0); raise();
  assert.equal(H.takeHit({ dmg: 20, x: 5, z: -5, parryable: true }), 'hurt');
  // guarding regenerates slowly
  H.soulsSpawn(0, 0, 0); G.input.mouse.right = true; step(0.01); // shield up first
  H.st = 50; H.stDelay = 0;
  step(1);
  assert.ok(Math.abs(H.st - 58) < 0.6, 'guard regen 8/s, got ' + H.st);
});

test('sprint attack spends the sprint; roll attack wins over sprint attack; full-hp flask is kept', () => {
  const { H, codes, press, step } = setup();
  codes.add('KeyW'); codes.add('ShiftLeft');
  for (let i = 0; i < 6; i++) step(0.1);
  assert.ok(H.sprint && H.sprintT > 0.35);
  press('KeyJ');
  assert.equal(H.moveKey, 'run');
  assert.equal(H.sprint, false);
  assert.equal(H.sprintT, 0);
  H.actT = 0.45; // past the chain point
  press('KeyJ');
  assert.equal(H.moveKey, 'l1', 'chained light is a normal combo hit, not another thrust');

  H.soulsSpawn(0, 0, 0); codes.clear(); codes.add('KeyW');
  press('Space');
  assert.equal(H.act, 'roll');
  H.sprint = true; H.sprintT = 1; H.actT = 0.5;
  press('KeyJ');
  assert.equal(H.moveKey, 'roll');

  H.soulsSpawn(0, 0, 0); codes.clear(); H.flasks = 3;
  press('KeyR');
  assert.equal(H.flasks, 3, 'full hp: flask not consumed');
  assert.equal(H.act, 'free');
  H.hp = 50; press('KeyR');
  assert.equal(H.flasks, 2);
  assert.equal(H.act, 'drink');
});

test('hurt i-frames are 0.35s and a second hit does not restart the stun', () => {
  const { H } = setup();
  assert.equal(H.takeHit({ dmg: 10, x: 0, z: 5 }), 'hurt');
  assert.equal(H.iframes, 0.35);
  assert.equal(H.act, 'hurt');
  H.actT = 0.2; H.iframes = 0;
  const hp = H.hp;
  assert.equal(H.takeHit({ dmg: 10, x: 0, z: 5 }), 'hurt');
  assert.ok(H.hp < hp, 'damage still lands');
  assert.equal(H.actT, 0.2, 'stun timer not refreshed');
  H.iframes = 0;
  H.takeHit({ dmg: 10, x: 0, z: 5, heavy: true });
  assert.equal(H.act, 'stagger', 'heavy hits still interrupt');
  assert.equal(H.actT, 0);
});

test('lock-on: front cone, line of sight, buried excluded, switch cap, sight-loss drop, filtered re-lock', () => {
  const { G, H, step } = setup();
  const buried = foe(G, 'minion', 0, 3, { ambush: true });
  const front = foe(G, 'minion', 0, 10);
  foe(G, 'minion', 0, -5); // behind
  G.heroCtl.lockToggle(0);
  assert.equal(H.lock, front, 'buried foe in front is skipped');
  assert.equal(buried.state, 'buried');
  // no line of sight, no lock
  G.foes.list = []; H.lock = null; G.world.losFlag = false;
  foe(G, 'minion', 0, 10);
  G.heroCtl.lockToggle(0);
  assert.equal(H.lock, null);
  G.world.losFlag = true;
  // switching is capped at 100 degrees to the chosen side
  G.foes.list = [];
  const a = foe(G, 'minion', 0, 10);
  const at = (deg) => foe(G, 'minion', Math.sin(deg * Math.PI / 180) * 10, Math.cos(deg * Math.PI / 180) * 10);
  const far = at(150);
  H.lock = a;
  G.heroCtl.lockSwitch(0, 1);
  assert.equal(H.lock, a, '150-degree candidate is out of switch range');
  const near = at(60);
  G.heroCtl.lockSwitch(0, 1);
  assert.equal(H.lock, near);
  assert.ok(far.alive);
  // losing sight for 1.5s drops the lock
  G.world.losFlag = false;
  step(0.8);
  assert.equal(H.lock, near);
  step(0.8);
  assert.equal(H.lock, null);
  // re-lock after a kill only picks a visible foe in front
  G.world.losFlag = true;
  G.foes.list = [];
  const first = foe(G, 'minion', 0, 6);
  const second = foe(G, 'minion', 3, 8);
  foe(G, 'minion', 0, -6);
  H.lock = first; first.alive = false;
  step(0.01);
  assert.equal(H.lock, second);
});

test('warrior shield is deterministic: first frontal hit blocked, second or heavy breaks it', () => {
  const { G } = setup();
  const w = foe(G, 'warrior', 0, 5);
  w.state = 'chase'; w.aggro = true;
  assert.equal(G.foes.damage(w, 26, { poise: 12 }), 'blocked');
  assert.equal(w.hp, w.maxHp);
  assert.equal(G.foes.damage(w, 28, { poise: 12 }), 'stagger');
  assert.equal(w.state, 'broken');
  assert.equal(w.hp, w.maxHp, 'guard break itself deals no hp damage');
  // heavy breaks in one
  const w2 = foe(G, 'warrior', 3, 5);
  w2.state = 'chase'; w2.aggro = true; w2.facing = Math.atan2(0 - 3, 0 - 5);
  assert.equal(G.foes.damage(w2, 66, { poise: 42, heavy: true }), 'stagger');
  assert.equal(w2.state, 'broken');
  // from behind it just lands
  const w3 = foe(G, 'warrior', 0, 8);
  w3.state = 'chase'; w3.aggro = true; w3.facing = 0; // facing away from Bubu
  assert.equal(G.foes.damage(w3, 26, { poise: 12 }), 'hit');
  assert.ok(w3.hp < w3.maxHp);
});

test('assassin sidesteps, buried/rise/fuse/stagger states are not overwritten', () => {
  const { G } = setup();
  const realRandom = Math.random;
  Math.random = () => 0;
  try {
    const a = foe(G, 'assassin', 0, 4);
    a.state = 'chase'; a.aggro = true;
    assert.equal(G.foes.damage(a, 26, { poise: 12 }), 'dodged');
    assert.equal(a.state, 'dodge');
    assert.equal(a.hp, a.maxHp);
    a.state = 'chase'; // dodge on cooldown now: the hit lands and flinches
    assert.equal(G.foes.damage(a, 26, { poise: 12 }), 'hit');
    assert.equal(a.state, 'flinch');
  } finally { Math.random = realRandom; }

  const buried = foe(G, 'minion', 0, 3, { ambush: true });
  assert.equal(G.foes.damage(buried, 50, { poise: 50 }), null);
  assert.equal(buried.hp, buried.maxHp);
  buried.state = 'rise';
  assert.equal(G.foes.damage(buried, 50, { poise: 50 }), null);
  assert.equal(buried.hp, buried.maxHp);

  const stag = foe(G, 'minion', 2, 3);
  stag.state = 'stagger'; stag.stunDur = 1; stag.t = 0;
  assert.equal(G.foes.damage(stag, 10, { poise: 99 }), 'hit');
  assert.equal(stag.state, 'stagger', 'flinch does not overwrite stagger');
  assert.equal(stag.t, 0.75, 'stun is shortened, not restarted');

  const ex = foe(G, 'exploder', -2, 3);
  ex.state = 'fuse'; ex.t = 0.5;
  assert.equal(G.foes.damage(ex, 10, { poise: 99 }), 'hit');
  assert.equal(ex.state, 'fuse', 'fuse is not interrupted by poise/flinch');
  assert.equal(G.foes.damage(ex, 999, {}), 'kill', 'but killing it stops the blast');
});

test('exploder runs in, lights for 1.2s, then explodes; killing it mid-fuse prevents it', () => {
  const { G, H } = setup();
  const ex = foe(G, 'exploder', 0, 2);
  ex.state = 'chase'; ex.aggro = true;
  G.foes.update(0.05, G.world.level);
  assert.equal(ex.state, 'fuse');
  const hp = H.hp;
  for (let i = 0; i < 20 && ex.alive; i++) G.foes.update(0.1, G.world.level);
  assert.equal(ex.alive, false);
  assert.ok(H.hp < hp, 'blast hurt Bubu at point blank');

  const s2 = setup();
  const ex2 = foe(s2.G, 'exploder', 0, 2);
  ex2.state = 'fuse'; ex2.t = 1.0; ex2.aggro = true;
  assert.equal(s2.G.foes.damage(ex2, 999, {}), 'kill');
  const hp2 = s2.H.hp;
  for (let i = 0; i < 5; i++) s2.G.foes.update(0.1, s2.G.world.level);
  assert.equal(s2.H.hp, hp2, 'no explosion after a mid-fuse kill');
});

test('attack tokens count casters, alert radius is 8, dodged enemy swing is spent, walls block swings', () => {
  const { G, H } = setup();
  const mage = foe(G, 'mage', 0, 9);
  mage.state = 'cast';
  const minion = foe(G, 'minion', 2, 4);
  minion.state = 'chase';
  assert.equal(G.foes.hasToken(minion), false, 'a casting foe holds the token');

  const s2 = setup();
  const a = foe(s2.G, 'minion', 0, 5);
  const near = foe(s2.G, 'minion', 0, 12); // 7 from a
  const far = foe(s2.G, 'minion', 0, 16);  // 11 from a
  s2.G.foes.damage(a, 10, { poise: 1 });
  assert.equal(near.aggro, true);
  assert.equal(far.aggro, false, 'alert does not reach 11 units any more');

  // a swing eaten by i-frames cannot land on a later frame of the same swing
  const s3 = setup();
  const m = foe(s3.G, 'minion', 0, 2);
  m.state = 'attack'; m.atk = m.def.attacks[0];
  m.atkDur = s3.G.rig.CLIPS[m.atk.clip] / m.atk.spd;
  m.t = m.atkDur * 0.45; m.hitDone = 0;
  s3.H.iframes = 1;
  s3.G.foes.update(0.01, s3.G.world.level);
  assert.equal(m.hitDone, 1, 'dodged swing is spent');
  s3.H.iframes = 0;
  const hp = s3.H.hp;
  s3.G.foes.update(0.01, s3.G.world.level);
  assert.equal(s3.H.hp, hp, 'no tail-frame hit');
  // and a wall between foe and Bubu stops the swing connecting at all
  m.hitDone = 0; m.t = m.atkDur * 0.45; s3.G.world.losFlag = false;
  s3.G.foes.update(0.01, s3.G.world.level);
  assert.equal(s3.H.hp, hp);
  assert.equal(m.hitDone, 0, 'blocked-by-wall swing is not spent, it just cannot connect');
  s3.G.world.losFlag = true;
  s3.G.foes.update(0.01, s3.G.world.level);
  assert.ok(s3.H.hp < hp);
  assert.ok(H.alive);
});

test('boss rarely repeats its previous move', () => {
  const { G, H } = setup();
  const boss = foe(G, 'boss', 0, 4);
  boss.aggro = true;
  const slice = boss.def.attacks[1].clip;
  let repeats = 0;
  const trials = 300;
  for (let i = 0; i < trials; i++) {
    boss.state = 'chase'; boss.t = 1; boss.thinkT = 0; boss.cd = {}; boss.lastClip = slice;
    boss.x = 0; boss.z = 4; boss.facing = Math.PI;
    H.act = 'free';
    G.foes.update(0.01, G.world.level);
    assert.equal(boss.state, 'attack');
    if (boss.atk.clip === slice) repeats++;
  }
  assert.ok(repeats / trials < 0.2, `repeat rate ${repeats}/${trials} should be well under the unweighted ~32%`);
});

test('charms do what their descriptions say', () => {
  const { G, H, step } = setup();
  G.next = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js/next-data.js'), 'utf8'), { window: { G } });
  const ext = { charmsEq: [] };
  G.next.ext = () => ext; G.souls.active = true;
  const roll = () => {
    H.act = 'free'; H.st = H.maxSt;
    G.heroCtl._start.roll({ x: 0, z: 1, ang: 0 });
    const cost = H.maxSt - H.st;
    let frames = 0; while (H.act === 'roll' && frames < 200) { step(1 / 240); frames++; }
    return { cost, time: frames / 240 };
  };
  const hitAt = (guardT) => {
    Object.assign(H, { act: 'free', guard: true, parryArmed: true, guardT, iframes: 0, hp: H.maxHp, st: H.maxSt, facing: 0 });
    return H.takeHit({ dmg: 5, x: H.x, z: H.z + 2 });
  };
  const plain = roll();
  assert.equal(plain.cost, 15);
  assert.equal(hitAt(0.18), 'blocked');
  ext.charmsEq = ['charm_wind'];
  assert.equal(roll().cost, 10.5); // -30%
  ext.charmsEq = ['charm_bell'];
  assert.equal(hitAt(0.18), 'parried'); // window 0.14 -> 0.21
  assert.equal(hitAt(0.22), 'blocked');
  ext.charmsEq = ['charm_cat'];
  assert.ok(roll().time < plain.time - 0.04, 'shorter recovery');
  assert.equal(G.heroCtl.charm('moveMul'), 1.06);
  ext.charmsEq = ['charm_ember'];
  assert.equal(G.heroCtl.charm('soulsMul'), 1.25);
});
