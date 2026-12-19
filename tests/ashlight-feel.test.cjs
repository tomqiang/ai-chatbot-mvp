const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const G = { save: { settings: { shake: true } }, input: {} };
  const BABYLON = { Color3: { FromHexString: h => h }, Vector3: class {}, Matrix: class {}, Quaternion: {Identity: () => ({})} };
  for (const file of ['util','fx','polish','player','buddy']) {
    const js = fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js', file+'.js'), 'utf8');
    vm.runInNewContext(js, {window: {G}, BABYLON});
  }
  return G;
}

test('hitstop only consumes its own fraction of a frame at 30, 60 and 120 Hz', () => {
  const {fx} = setup();
  for (const rate of [30,60,120]) {
    fx.hitstop(.088);
    fx.hitstop(.035);
    let elapsed = 0;
    for (let i=0; i<rate; i++) elapsed += fx.combatTime(1/rate);
    assert.equal(fx.hitstopT, 0);
    assert.ok(Math.abs(elapsed - (1-.088*.96)) < 1e-8);
  }
});

test('a heavy strike sprays sparks at the near edge and a crowd cannot stack camera shake', () => {
  const {fx} = setup();
  const particles = [];
  fx.spawn = (...args) => particles.push(args);
  const target = { x:3, z:8, r:1 };
  fx.impact(target,0,1);
  assert.equal(particles.length,0);
  const light = fx.trauma;
  fx.impact(target,0,2);
  assert.ok(particles.length>1 && particles.every(p => p[0]===3 && p[2]===7));
  const heavy = fx.trauma;
  assert.ok(heavy>light);
  for (let i=0; i<8; i++) fx.shake(light);
  assert.equal(fx.trauma,heavy);
  for (let i=0; i<30; i++) fx.moveCamera({x:0,y:0,z:0},1/60,1);
  assert.equal(fx.trauma,0);
});

test('turning shake off immediately cancels camera movement but preserves impact timing', () => {
  const {fx,save} = setup();
  const pos = {x:1,y:2,z:3};
  fx.impact({},0,1);
  save.settings.shake = false;
  fx.moveCamera(pos,1/60,1);
  assert.deepEqual(pos,{x:1,y:2,z:3});
  assert.equal(fx.trauma,0);
  assert.ok(fx.combatTime(.01)<.01);
});

test('braking and reversing are faster than accelerating in either direction', () => {
  const {polish} = setup();
  const actor = {vx:3,vz:-4};
  const brake = polish.response(actor,0,0);
  assert.ok(polish.response(actor,-3,4)>brake);
  assert.ok(brake>polish.response(actor,3,-4));
});

test('Yier follows a moving player with a speed relic and the bag settles after stopping', () => {
  const G=setup(), p=G.player, y=G.buddy;
  const node=()=>({position:{set() {}}, rotation:{x:0,y:0,z:0}, scaling:{set() {}}});
  G.game={state:'run'};
  Object.assign(p,{root:node(),alive:true,x:0,z:0,stats:{moveSpeed:1.25}});
  Object.assign(y,{root:node(),body:node(),neck:node(),bag:node(),bow:node(),armL:node(),armR:node(),
    x:0,z:0,facing:0,phase:0,squash:0,stride:0,trail:[],trailT:0,throwT:0,throwCd:9,hugCd:9,sayCd:9});
  const angles=[];
  for(let i=0;i<300;i++) {
    if(i<60) p.x+=p.runSpeed()/60;
    else if(i<120) p.z+=p.runSpeed()/60;
    y.update(1/60,{});
    assert.ok(Number.isFinite(y.x) && Number.isFinite(y.z));
    if(i>=60 && i<120) angles.push(y.bag.rotation.z);
  }
  assert.ok(Math.max(...angles)-Math.min(...angles)>.08);
  assert.ok(G.dist(p.x,p.z,y.x,y.z)<3.5);
  assert.ok(y.stride<.001 && Math.abs(y.bag.rotation.z-.14)<.001);
});
