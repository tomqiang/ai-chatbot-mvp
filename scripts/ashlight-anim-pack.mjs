// Build assets/next/animations.json: anim-only GLBs (base64) for KayKit Character
// Animations (Rig_Medium, same skeleton as NPCs/skeletons — clone-by-name, no retarget)
// and Quaternius UAL (own skeleton kept for Babylon AnimatorAvatar retargeting).
// Source packs are CC0, kept outside the repo in ~/workspace/ashlight-assets-raw/.
// Usage: node scripts/ashlight-anim-pack.mjs
import fs from 'node:fs';
const RAW = process.env.HOME + '/workspace/ashlight-assets-raw';
function parseGLB(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not GLB');
  let off = 12, json = null, bin = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = Buffer.from(data);
    off += 8 + len;
  }
  return { json, bin, total: buf.length };
}
function writeGLB(json, bin) {
  const js = Buffer.from(JSON.stringify(json), 'utf8');
  const padJ = (4 - (js.length % 4)) % 4, padB = (4 - (bin.length % 4)) % 4;
  const total = 12 + 8 + js.length + padJ + 8 + bin.length + padB;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
  let o = 12;
  out.writeUInt32LE(js.length + padJ, o); out.writeUInt32LE(0x4e4f534a, o + 4); js.copy(out, o + 8);
  out.fill(0x20, o + 8 + js.length, o + 8 + js.length + padJ); o += 8 + js.length + padJ;
  out.writeUInt32LE(bin.length + padB, o); out.writeUInt32LE(0x004e4942, o + 4); bin.copy(out, o + 8);
  return out;
}

const compSize = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const typeN = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const accBytes = (g, i) => { const a = g.json.accessors[i]; return a.count * typeN[a.type] * compSize[a.componentType]; };

function clipInfo(g, anim) {
  let dur = 0, bytes = 0; const seen = new Set(); const paths = {}; const targets = new Set();
  for (const s of anim.samplers) {
    const inp = g.json.accessors[s.input];
    dur = Math.max(dur, inp.max ? inp.max[0] : 0);
    for (const ai of [s.input, s.output]) if (!seen.has(ai)) { seen.add(ai); bytes += accBytes(g, ai); }
  }
  for (const c of anim.channels) {
    paths[c.target.path] = (paths[c.target.path] || 0) + 1;
    if (c.target.node != null) targets.add(g.json.nodes[c.target.node]?.name);
  }
  return { name: anim.name, dur: +dur.toFixed(3), channels: anim.channels.length, samplers: anim.samplers.length, bytes, paths, targets: [...targets] };
}
function survey(label, buf) {
  const g = parseGLB(buf), j = g.json;
  const joints = (j.skins || []).flatMap(s => s.joints.map(i => j.nodes[i].name));
  const clips = (j.animations || []).map(a => clipInfo(g, a));
  return { label, total: g.total, bin: g.bin?.length, nodes: j.nodes?.length, meshes: j.meshes?.length || 0,
    skins: j.skins?.length || 0, joints, nodeNames: (j.nodes || []).map(n => n.name), clips,
    generator: j.asset?.generator, extensionsUsed: j.extensionsUsed || [] };
}

// Rebuild a GLB keeping only `keepNames` animations. mode 'animOnly': drop
// meshes/materials/textures/skins, keep node hierarchy (bones) so Babylon
// creates named TransformNodes the clips can target / be cloned from.
// mode 'mergeInto': base GLB untouched except appending remapped animations
// (target nodes remapped by name into base's node indices).
function collectAnimData(g, anims) {
  // returns {accessors, bufferViews, bin, remapAcc} copying only referenced data, deduped
  const accMap = new Map(), accessors = [], bufferViews = [], chunks = []; let off = 0;
  const copyAcc = (ai) => {
    if (accMap.has(ai)) return accMap.get(ai);
    const a = g.json.accessors[ai], bv = g.json.bufferViews[a.bufferView];
    const start = (bv.byteOffset || 0) + (a.byteOffset || 0), len = accBytes(g, ai);
    const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; }
    chunks.push(g.bin.subarray(start, start + len));
    const nbv = { buffer: 0, byteOffset: off, byteLength: len }; off += len;
    const na = { ...a, bufferView: bufferViews.length }; delete na.byteOffset;
    bufferViews.push(nbv); accessors.push(na);
    accMap.set(ai, accessors.length - 1); return accMap.get(ai);
  };
  const animations = anims.map(a => ({
    name: a.name,
    samplers: a.samplers.map(s => ({ input: copyAcc(s.input), output: copyAcc(s.output), ...(s.interpolation && s.interpolation !== 'LINEAR' ? { interpolation: s.interpolation } : {}) })),
    channels: a.channels, // caller remaps target.node
  }));
  return { accessors, bufferViews, bin: Buffer.concat(chunks), animations };
}

function buildAnimOnly(g, keepNames) {
  const anims = g.json.animations.filter(a => keepNames.includes(a.name));
  const missing = keepNames.filter(n => !anims.some(a => a.name === n));
  const d = collectAnimData(g, anims);
  const nodes = g.json.nodes.map(n => {
    const { mesh, skin, weights, ...rest } = n; return rest;
  });
  const json = { asset: { version: '2.0', generator: 'ashlight stage2 prototype' }, scene: 0,
    scenes: g.json.scenes, nodes, accessors: d.accessors, bufferViews: d.bufferViews,
    buffers: [{ byteLength: d.bin.length }], animations: d.animations };
  return { buf: writeGLB(json, d.bin), missing, kept: anims.map(a => a.name) };
}

function mergeInto(base, src, keepNames) {
  const anims = src.json.animations.filter(a => keepNames.includes(a.name));
  const name2idx = new Map(base.json.nodes.map((n, i) => [n.name, i]));
  const d = collectAnimData(src, anims);
  const json = JSON.parse(JSON.stringify(base.json));
  const accOff = json.accessors.length, bvOff = json.bufferViews.length;
  const pad = (4 - (base.bin.length % 4)) % 4;
  const bin = Buffer.concat([base.bin, Buffer.alloc(pad), d.bin]);
  for (const bv of d.bufferViews) json.bufferViews.push({ ...bv, byteOffset: bv.byteOffset + base.bin.length + pad });
  for (const a of d.accessors) json.accessors.push({ ...a, bufferView: a.bufferView + bvOff });
  json.buffers[0].byteLength = bin.length;
  const unmapped = new Set();
  json.animations = [...(json.animations || []), ...d.animations.map(a => ({
    name: a.name,
    samplers: a.samplers.map(s => ({ ...s, input: s.input + accOff, output: s.output + accOff })),
    channels: a.channels.map(c => {
      const nm = src.json.nodes[c.target.node]?.name, idx = name2idx.get(nm);
      if (idx == null) unmapped.add(nm);
      return { sampler: c.sampler, target: { node: idx, path: c.target.path } };
    }).filter(c => c.target.node != null),
  }))];
  return { buf: writeGLB(json, bin), unmapped: [...unmapped] };
}

function readAcc(g, i) {
  const a = g.json.accessors[i], bv = g.json.bufferViews[a.bufferView];
  const n = typeN[a.type], off = (bv.byteOffset || 0) + (a.byteOffset || 0), out = [];
  for (let k = 0; k < a.count; k++) { const r = []; for (let c = 0; c < n; c++) r.push(g.bin.readFloatLE(off + (k * n + c) * 4)); out.push(r); }
  return out;
}
const isConstant = (g, s) => { const v = readAcc(g, s.output); return v.every(x => x.every((y, i) => Math.abs(y - v[0][i]) < 1e-6)); };

// Build an animations-only GLB from picks across several source files.
// Node hierarchy = nodeSource's nodes (mesh/skin stripped, optional rename).
function buildPack(nodeSource, picks, { dropConstant = false, renameNodes = null } = {}) {
  const accessors = [], bufferViews = [], chunks = []; let off = 0;
  const accCache = new Map(); // dedupe shared time tracks (69 samplers share inputs in source)
  const copyAcc = (g, ai) => {
    const key = g.json.animations.length + ':' + ai + ':' + (g._id ??= Math.random());
    if (accCache.has(key)) return accCache.get(key);
    const a = g.json.accessors[ai], bv = g.json.bufferViews[a.bufferView];
    const start = (bv.byteOffset || 0) + (a.byteOffset || 0), len = accBytes(g, ai);
    const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; }
    chunks.push(g.bin.subarray(start, start + len));
    bufferViews.push({ buffer: 0, byteOffset: off, byteLength: len }); off += len;
    accessors.push({ ...a, bufferView: bufferViews.length - 1 }); delete accessors.at(-1).byteOffset;
    accCache.set(key, accessors.length - 1);
    return accessors.length - 1;
  };
  const nodeIdx = new Map(nodeSource.json.nodes.map((n, i) => [(renameNodes?.[n.name]) || n.name, i]));
  const animations = [], stats = [];
  for (const pick of picks) {
    const src = pick.g.json.animations.find(a => a.name === pick.name);
    if (!src) { stats.push(`${pick.name}:MISSING`); continue; }
    const samplers = [], channels = [], smap = new Map();
    for (const c of src.channels) {
      let bone = pick.g.json.nodes[c.target.node].name;
      if (pick.map) { if (!(bone in pick.map)) continue; bone = pick.map[bone]; }
      const ti = nodeIdx.get(bone); if (ti == null) continue;
      const s = src.samplers[c.sampler];
      // scale channels are all constant 1s; constant translations are bind-pose bone lengths.
      // Dropping both keeps every rotation channel, so pose transitions stay correct.
      if (c.target.path === 'scale') continue;
      if (c.target.path === 'translation' && isConstant(pick.g, s)) continue;
      if (dropConstant && isConstant(pick.g, s)) continue;
      if (!smap.has(c.sampler)) {
        smap.set(c.sampler, samplers.length);
        samplers.push({ input: copyAcc(pick.g, s.input), output: copyAcc(pick.g, s.output),
          ...(s.interpolation && s.interpolation !== 'LINEAR' ? { interpolation: s.interpolation } : {}) });
      }
      channels.push({ sampler: smap.get(c.sampler), target: { node: ti, path: c.target.path } });
    }
    animations.push({ name: pick.rename || pick.name, samplers, channels });
    stats.push(`${pick.name}:${channels.length}ch`);
  }
  const bin = Buffer.concat(chunks);
  const nodes = nodeSource.json.nodes.map(n => {
    const { mesh, skin, weights, ...rest } = n;
    return renameNodes?.[n.name] ? { ...rest, name: renameNodes[n.name] } : rest;
  });
  const json = { asset: { version: '2.0', generator: 'ashlight stage2 prototype' }, scene: 0,
    scenes: nodeSource.json.scenes, nodes, accessors, bufferViews,
    buffers: [{ byteLength: bin.length }], animations };
  return { buf: writeGLB(json, bin), stats };
}

const kkDir = RAW + '/kaykit-character-animations/extracted/KayKit_Character_Animations_1.1/Animations/gltf/Rig_Medium';
const kkFile = (n) => parseGLB(fs.readFileSync(`${kkDir}/Rig_Medium_${n}.glb`));
const files = { General: kkFile('General'), MovementBasic: kkFile('MovementBasic'), MovementAdvanced: kkFile('MovementAdvanced'),
  CombatMelee: kkFile('CombatMelee'), CombatRanged: kkFile('CombatRanged'), Simulation: kkFile('Simulation'),
  Special: kkFile('Special'), Tools: kkFile('Tools') };
const PICKS = [
  ['General','Idle_A'],['General','Idle_B'],['General','Interact'],['General','PickUp'],['General','Hit_A'],
  ['General','Hit_B'],['General','Death_A'],['General','Throw'],['General','Use_Item'],
  ['MovementBasic','Walking_A'],['MovementBasic','Walking_B'],
  ['MovementBasic','Running_A'],
  ['MovementAdvanced','Dodge_Forward'],['MovementAdvanced','Dodge_Backward'],['MovementAdvanced','Dodge_Left'],
  ['MovementAdvanced','Dodge_Right'],
  ['Simulation','Waving'],['Simulation','Cheering'],['Simulation','Sit_Chair_Idle'],
  ['Tools','Hammering'],['Tools','Working_A'],['Tools','Holding_A'],
  ['Special','Skeletons_Death_Resurrect'],['Special','Skeletons_Taunt_Longer'],
  
  ['CombatMelee','Melee_Dualwield_Attack_Slice'],
  ['CombatMelee','Melee_Unarmed_Attack_Punch_A'],
  ['CombatMelee','Melee_2H_Attack_Spin'],
  ['CombatRanged','Ranged_Bow_Draw'],['CombatRanged','Ranged_Bow_Release'],
  
];
const kaykit = buildPack(files.General, PICKS.map(([f, name]) => ({ g: files[f], name })));
console.log('kaykit', kaykit.buf.length, kaykit.stats.join(' '));

const ual1 = parseGLB(fs.readFileSync(RAW + '/quaternius-ual1/extracted/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb'));
const ual2 = parseGLB(fs.readFileSync(RAW + '/quaternius-ual2/extracted/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb'));
const UAL_PICKS = [
  [ual2,'Zombie_Idle_Loop'],[ual2,'Zombie_Walk_Fwd_Loop'],[ual2,'Zombie_Scratch'],
  [ual2,'Sword_Regular_A'],[ual2,'Sword_Regular_B'],[ual2,'Sword_Regular_C'],
  [ual2,'Idle_Lantern_Loop'],
  [ual1,'Roll'],
];
// UAL pack keeps the UAL skeleton nodes (AnimatorAvatar needs the source hierarchy)
const ual = buildPack(ual1, UAL_PICKS.map(([g, name]) => ({ g, name })));
console.log('ual', ual.buf.length, ual.stats.join(' '));

const out = { kaykit: kaykit.buf.toString('base64'), ual: ual.buf.toString('base64') };
fs.writeFileSync('public/games/ashlight/assets/next/animations.json', JSON.stringify(out));
console.log('animations.json', JSON.stringify(out).length);
