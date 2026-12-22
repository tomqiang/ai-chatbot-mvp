#!/usr/bin/env node
// 烬灯 ASHLIGHT 阶段3原型：gltf+bin(+png) -> glb（合并 buffer、图片内嵌），零依赖。
// 也可重打包"伪 GLB"（Kenney Modular Cave 的 .glb 引用外部 Textures/colormap.png）。
//
// 用法：
//   node gltf2glb.mjs <in.gltf|in.glb> <out.glb> [--strip-images]
//   node gltf2glb.mjs --selftest          # 对三包挑 14+4 件实测体积并校验 GLB 头/JSON chunk
//
// --strip-images：不内嵌图集，删 images/textures 与材质 baseColorTexture（保留 TEXCOORD_0）。
//   运行时用每包一张共享图集 THREE.Texture 赋给 material.map 即可，体积最省（见 stage3-scene.md）。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { homedir } from 'node:os';

const align4 = (n) => (n + 3) & ~3;
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

function readUri(baseDir, uri) {
  if (uri.startsWith('data:')) {
    const comma = uri.indexOf(',');
    return Buffer.from(uri.slice(comma + 1), uri.slice(0, comma).includes('base64') ? 'base64' : 'utf8');
  }
  return readFileSync(join(baseDir, decodeURIComponent(uri)));
}

// 解析输入 -> { json, binChunks: Buffer[] }（binChunks[i] 对应 json.buffers[i] 的原始字节）
function parseInput(path) {
  const data = readFileSync(path);
  const baseDir = dirname(path);
  if (data.length >= 12 && data.readUInt32LE(0) === 0x46546c67) { // 'glTF' GLB
    const jsonLen = data.readUInt32LE(12);
    const json = JSON.parse(data.subarray(20, 20 + jsonLen).toString('utf8'));
    let bin = null;
    const binOff = 20 + jsonLen;
    if (binOff + 8 <= data.length && data.readUInt32LE(binOff + 4) === 0x004e4942) { // 'BIN\0'
      bin = data.subarray(binOff + 8, binOff + 8 + data.readUInt32LE(binOff));
    }
    const chunks = (json.buffers || []).map((b, i) =>
      b.uri ? readUri(baseDir, b.uri) : (i === 0 && bin ? Buffer.from(bin.subarray(0, b.byteLength)) : Buffer.alloc(0)));
    return { json, chunks, baseDir };
  }
  const json = JSON.parse(data.toString('utf8'));
  const chunks = (json.buffers || []).map((b) => (b.uri ? readUri(baseDir, b.uri) : Buffer.alloc(b.byteLength || 0)));
  return { json, chunks, baseDir };
}

export function convertToGlb(inPath, { stripImages = false } = {}) {
  const { json, chunks, baseDir } = parseInput(inPath);
  const parts = [];           // 合并后的 BIN 内容
  let offset = 0;
  const push = (buf) => {
    const at = offset;
    parts.push(buf);
    offset += buf.length;
    const pad = align4(offset) - offset;
    if (pad) { parts.push(Buffer.alloc(pad)); offset += pad; }
    return at;
  };

  // 1) 原 buffers 依次拼入，记录各自基址；bufferViews 改指向 buffer 0 并加基址
  const bases = chunks.map((c) => push(c));
  for (const bv of json.bufferViews || []) {
    bv.byteOffset = (bv.byteOffset || 0) + (bases[bv.buffer] || 0);
    bv.buffer = 0;
  }

  // 2) 图片：外链 -> 追加进 BIN 并改 bufferView；strip 时整体删除
  if (stripImages) {
    delete json.images; delete json.textures; delete json.samplers;
    for (const m of json.materials || []) {
      const pbr = m.pbrMetallicRoughness;
      if (pbr) { delete pbr.baseColorTexture; delete pbr.metallicRoughnessTexture; }
      delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture;
    }
  } else {
    for (const img of json.images || []) {
      if (!img.uri) continue; // 已内嵌
      const bytes = readUri(baseDir, img.uri);
      const at = push(bytes);
      json.bufferViews = json.bufferViews || [];
      img.bufferView = json.bufferViews.length;
      json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: bytes.length });
      img.mimeType = img.mimeType || MIME[extname(decodeURIComponent(img.uri)).toLowerCase()] || 'image/png';
      delete img.uri;
    }
  }

  json.buffers = [{ byteLength: offset }];
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonPad = align4(jsonBuf.length) - jsonBuf.length;
  const binBuf = Buffer.concat(parts, offset);

  const total = 12 + 8 + jsonBuf.length + jsonPad + 8 + binBuf.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0);       // magic 'glTF'
  out.writeUInt32LE(2, 4);                // version
  out.writeUInt32LE(total, 8);            // length
  out.writeUInt32LE(jsonBuf.length + jsonPad, 12);
  out.writeUInt32LE(0x4e4f534a, 16);      // 'JSON'
  jsonBuf.copy(out, 20);
  out.fill(0x20, 20 + jsonBuf.length, 20 + jsonBuf.length + jsonPad); // JSON chunk 以空格填充
  const binHead = 20 + jsonBuf.length + jsonPad;
  out.writeUInt32LE(binBuf.length, binHead);
  out.writeUInt32LE(0x004e4942, binHead + 4); // 'BIN\0'
  binBuf.copy(out, binHead + 8);
  return out;
}

export function validateGlb(buf) {
  const errs = [];
  if (buf.length < 20) return ['too short'];
  if (buf.readUInt32LE(0) !== 0x46546c67) errs.push('bad magic');
  if (buf.readUInt32LE(4) !== 2) errs.push('version != 2');
  if (buf.readUInt32LE(8) !== buf.length) errs.push(`length field ${buf.readUInt32LE(8)} != ${buf.length}`);
  const jsonLen = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) errs.push('first chunk not JSON');
  if (jsonLen % 4) errs.push('JSON chunk not 4-aligned');
  let json = null;
  try { json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')); }
  catch (e) { errs.push('JSON parse: ' + e.message); }
  const binHead = 20 + jsonLen;
  if (binHead + 8 > buf.length || buf.readUInt32LE(binHead + 4) !== 0x004e4942) errs.push('no BIN chunk');
  else {
    const binLen = buf.readUInt32LE(binHead);
    if (binHead + 8 + binLen !== buf.length) errs.push('BIN chunk length mismatch');
    if (json?.buffers?.[0] && json.buffers[0].byteLength > binLen) errs.push('buffers[0].byteLength > BIN');
    if (json?.buffers?.[0]?.uri) errs.push('buffers[0] still has uri (not self-contained)');
  }
  for (const img of json?.images || []) if (img.uri) errs.push(`image still external: ${img.uri}`);
  return errs;
}

// ---------- selftest：挑件实测 ----------
const RAW = join(homedir(), 'workspace/ashlight-assets-raw');
const HALLOWEEN = join(RAW, 'kaykit-halloween-bits/extracted/KayKit_HalloweenBits_1.0_FREE/Assets/gltf');
const FOREST = join(RAW, 'kaykit-forest-nature/extracted/KayKit_Forest_Nature_Pack_1.0_FREE/Assets/gltf');
const CAVE = join(RAW, 'kenney-modular-cave-kit/extracted/Models/GLB format');
const PICKS = [
  ...['tree_dead_large', 'tree_dead_medium', 'gravestone', 'grave_A', 'gravemarker_A',
      'lantern_standing', 'post_lantern', 'fence_gate', 'arch_gate']
    .map((n) => [`halloween/${n}`, join(HALLOWEEN, n + '.gltf')]),
  ...['Tree_Bare_2_A_Color1', 'Rock_3_A_Color1', 'Rock_1_A_Color1', 'Grass_1_A_Color1', 'Bush_3_A_Color1']
    .map((n) => [`forest/${n}`, join(FOREST, n + '.gltf')]),
];
const CAVE_PICKS = ['corridor', 'corridor-corner', 'corridor-end', 'gate-metal-bars']
  .map((n) => [`cave/${n}`, join(CAVE, n + '.glb')]);

function selftest() {
  const kb = (n) => (n / 1024).toFixed(1).padStart(7);
  for (const [label, picks] of [['KayKit 14 件', PICKS], ['Cave 4 件(重打包)', CAVE_PICKS]]) {
    let embed = 0, strip = 0, bad = 0;
    console.log(`\n== ${label} ==\n${'name'.padEnd(34)} ${'embed KB'.padStart(9)} ${'strip KB'.padStart(9)}  validate`);
    for (const [name, path] of picks) {
      if (!existsSync(path)) { console.log(name, 'MISSING', path); bad++; continue; }
      const a = convertToGlb(path), b = convertToGlb(path, { stripImages: true });
      const errs = [...validateGlb(a), ...validateGlb(b)];
      if (errs.length) bad++;
      embed += a.length; strip += b.length;
      console.log(`${name.padEnd(34)} ${kb(a.length)} ${kb(b.length)}  ${errs.length ? 'FAIL ' + errs.join(';') : 'OK'}`);
    }
    const b64 = (n) => Math.ceil(n / 3) * 4;
    console.log(`合计 embed ${(embed / 1024).toFixed(0)} KB (base64 ${(b64(embed) / 1024).toFixed(0)} KB) | ` +
      `strip ${(strip / 1024).toFixed(0)} KB (base64 ${(b64(strip) / 1024).toFixed(0)} KB) | 失败 ${bad}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  if (args[0] === '--selftest' || args.length === 0) selftest();
  else {
    const out = convertToGlb(args[0], { stripImages: args.includes('--strip-images') });
    const errs = validateGlb(out);
    if (errs.length) { console.error('INVALID:', errs.join('; ')); process.exit(1); }
    writeFileSync(args[1], out);
    console.log(`${args[0]} -> ${args[1]}  ${(out.length / 1024).toFixed(1)} KB  OK`);
  }
}
