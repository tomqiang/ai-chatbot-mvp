// 烬灯 round-2: stage1 verification fixes + later stages' pure logic.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('stage1: left-hand touch layout has real CSS mirror + stick-zone mirror', () => {
  const html = read('public/games/ashlight/index.html');
  assert.match(html, /body\.touch-left #touch-ui \.tstick/);
  assert.match(html, /body\.touch-left #touch-ui \.tb-attack/);
  const touch = read('public/games/ashlight/js/touch.js');
  assert.match(touch, /touch-left/);
  assert.match(touch, /inStickZone/);
});

test('stage1: photo mode hides every HUD layer and keeps an exit chip', () => {
  const html = read('public/games/ashlight/index.html');
  assert.match(html, /body\.photo-mode #hud/);
  assert.match(html, /body\.photo-mode #touch-ui/);
  assert.match(html, /#photo-exit/);
  const ui = read('public/games/ashlight/js/next-ui.js');
  assert.match(ui, /photo-mode/);
  assert.match(ui, /photo-exit/);
});

test('stage1: saved touch layout applies on souls entry; photo does not stick', () => {
  const next = read('public/games/ashlight/js/next.js');
  assert.match(next, /touchLayout === 'left'/);
  assert.match(next, /e0\.photo = false/);
});

test('stage1: props respawn per level, NPCs borrow skeleton idle, anims distance-gated', () => {
  const a = read('public/games/ashlight/js/next-assets.js');
  assert.match(a, /disposeProps/);
  assert.match(a, /G\.rig\.lib\.Idle/);
  assert.match(a, /_paused/);
  assert.match(a, /rotation\.y = \(rotY \|\| 0\) \+ Math\.PI/);
});

test('stage1: kit and rig load in parallel', () => {
  const g = read('public/games/ashlight/js/game.js');
  assert.match(g, /Promise\.all\(\[kitP, rigP\]\)/);
});

test('stage1: trimmed model pack keeps only idle clips for monsters/ghost', () => {
  const pack = JSON.parse(read('public/games/ashlight/assets/next/models.json'));
  const anims = (key) => {
    const b = Buffer.from(pack[key], 'base64');
    const len = b.readUInt32LE(12);
    const j = JSON.parse(b.subarray(20, 20 + len).toString('utf8'));
    return (j.animations || []).map((a) => a.name);
  };
  assert.deepStrictEqual(anims('kenney_ghost'), ['idle']);
  assert.strictEqual(anims('monster_demon').length, 1);
  assert.match(anims('monster_demon')[0], /Idle$/);
  assert.strictEqual(anims('monster_mushroom').length, 1);
  assert.strictEqual(anims('monster_ghost').length, 1);
});

test('stage2: animation pack has KayKit + UAL clips, all named in CLIPS table', () => {
  const pack = JSON.parse(read('public/games/ashlight/assets/next/animations.json'));
  const names = (b64) => {
    const b = Buffer.from(b64, 'base64');
    const len = b.readUInt32LE(12);
    const j = JSON.parse(b.subarray(20, 20 + len).toString('utf8'));
    return (j.animations || []).map((a) => a.name);
  };
  const kk = names(pack.kaykit), ual = names(pack.ual);
  assert.ok(kk.includes('Idle_A') && kk.includes('Hammering') && kk.includes('Waving'));
  assert.ok(kk.includes('Melee_Dualwield_Attack_Slice') && kk.includes('Skeletons_Death_Resurrect'));
  assert.ok(ual.includes('Zombie_Walk_Fwd_Loop') && ual.includes('Sword_Regular_A'));
  const src = read('public/games/ashlight/js/r2-anim.js');
  for (const n of [...kk, ...ual]) assert.ok(src.includes(n + ':'), 'CLIPS missing ' + n);
});

test('stage2: foes use new clips; NPC acts and UAL retarget are wired', () => {
  const foes = read('public/games/ashlight/js/foes.js');
  assert.match(foes, /Melee_Dualwield_Attack_Slice/);
  assert.match(foes, /Ranged_Bow_Release/);
  const anim = read('public/games/ashlight/js/r2-anim.js');
  assert.match(anim, /AnimatorAvatar/);
  assert.match(anim, /NPC_ACTS/);
  assert.match(read('public/games/ashlight/index.html'), /r2-anim\.js/);
});

test('stage3: scene pack has stripped GLBs + pastel atlases, scatter uses real keys', () => {
  const pack = JSON.parse(read('public/games/ashlight/assets/next/scene.json'));
  assert.deepEqual(Object.keys(pack.atlases).sort(), ['cave', 'forest', 'halloween']);
  for (const k of ['hw_tree_dead_large', 'hw_gravestone', 'hw_post_lantern', 'hw_arch_gate',
    'fo_Tree_Bare_2_A', 'fo_Grass_1_A', 'cave_template_wall', 'cave_gate_metal_bars'])
    assert.ok(pack.models[k], k);
  for (const [k, m] of Object.entries(pack.models)) {
    const b = Buffer.from(m.glb, 'base64');
    assert.equal(b.readUInt32LE(0), 0x46546c67, k + ' glb magic');
    const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
    assert.ok(!(j.images || []).some((i) => i.uri), k + ' no external image');
  }
  const src = read('public/games/ashlight/js/r2-scene.js');
  for (const m of src.matchAll(/'(hw|fo|cave)_[a-zA-Z0-9_]+'/g)) {
    const key = m[0].slice(1, -1);
    if (key !== 'hw_tree_dead') assert.ok(pack.models[key], 'scatter key ' + m[0]);
  }
  assert.match(read('public/games/ashlight/index.html'), /r2-scene\.js/);
});

test('stage4: five weapon skills, backstab/status logic, boss rush arena', () => {
  const src = read('public/games/ashlight/js/r2-combat.js');
  for (const n of ['灯刃旋斩', '双钩连舞', '重锤地震', '长矛冲锋', '双匕瞬步']) assert.ok(src.includes(n), n);
  assert.match(src, /isBackstab/);
  assert.match(src, /RESIST/);
  assert.match(src, /charm_rush/);
  assert.match(src, /蚀月天鸮/);
  assert.match(read('public/games/ashlight/js/touch.js'), /skill:.*KeyT/);
  assert.match(read('public/games/ashlight/index.html'), /r2-combat\.js/);
  assert.match(read('public/games/ashlight/index.html'), /\.tb-skill/);
});

test('stage5: tower/cave/camp/ending wired, ext fields migrate, local font subsets', () => {
  const src = read('public/games/ashlight/js/r2-world.js');
  for (const n of ['登上钟塔', '捷径电梯', '树洞深处', '长夜无灯', '雾散之夜']) assert.ok(src.includes(n), n);
  const data = read('public/games/ashlight/js/next-data.js');
  for (const f of ['towerTop', 'caveLoot', 'ending', 'npcCamp']) assert.ok(data.includes(f), f);
  const html = read('public/games/ashlight/index.html');
  assert.match(html, /r2-world\.js/);
  assert.match(html, /assets\/next\/fonts\.css/);
  assert.ok(!html.includes('family=Cinzel'), 'Cinzel no longer from Google Fonts');
  const fs = require('node:fs');
  assert.ok(fs.statSync('public/games/ashlight/assets/next/fonts.css').size < 700000);
});
