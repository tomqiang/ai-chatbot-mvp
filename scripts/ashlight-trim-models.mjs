// Trim unused animations (and their accessor/buffer data) out of the base64 GLB pack.
// Usage: node scripts/ashlight-trim-models.mjs [models.json]
// Keeps, per model key, only animations matching KEEP; models not listed are untouched.
// Round-2 audit: monster_demon/mushroom carried 14 clips each (only Idle plays),
// kenney_ghost 32 (only idle plays) — dead weight in every download.
import { readFileSync, writeFileSync } from 'node:fs';

const KEEP = {
  monster_demon: /(\||^)idle$/i,
  monster_mushroom: /(\||^)idle$/i,
  monster_ghost: /flying_idle/i,
  kenney_ghost: /^idle$/i,
};

export function parseGLB(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
  let off = 12, json = null, bin = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  return { json, bin };
}

export function writeGLB(json, bin) {
  const pad = (b, byte) => { const n = (4 - (b.length % 4)) % 4; return n ? Buffer.concat([b, Buffer.alloc(n, byte)]) : b; };
  const jb = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const bb = bin ? pad(Buffer.from(bin), 0) : Buffer.alloc(0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + jb.length + (bb.length ? 8 + bb.length : 0), 8);
  const parts = [head];
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jb.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  parts.push(jh, jb);
  if (bb.length) {
    const bh = Buffer.alloc(8); bh.writeUInt32LE(bb.length, 0); bh.writeUInt32LE(0x004e4942, 4);
    parts.push(bh, bb);
  }
  return Buffer.concat(parts);
}

// Keep only animations matching `keep`, prune now-unused accessors/bufferViews, rebuild BIN.
export function trimAnimations(buf, keep) {
  const { json, bin } = parseGLB(buf);
  if (!json.animations) return { buf, kept: [], dropped: 0 };
  const kept = json.animations.filter((a) => keep.test(a.name || ''));
  const dropped = json.animations.length - kept.length;
  if (!dropped) return { buf, kept: kept.map((a) => a.name), dropped: 0 };
  json.animations = kept;

  // mark used accessors: meshes, skins, kept animations
  const usedAcc = new Set();
  for (const mesh of json.meshes || []) for (const prim of mesh.primitives || []) {
    for (const k in prim.attributes || {}) usedAcc.add(prim.attributes[k]);
    if (prim.indices != null) usedAcc.add(prim.indices);
    for (const t of prim.targets || []) for (const k in t) usedAcc.add(t[k]);
  }
  for (const skin of json.skins || []) if (skin.inverseBindMatrices != null) usedAcc.add(skin.inverseBindMatrices);
  for (const anim of kept) for (const s of anim.samplers || []) { usedAcc.add(s.input); usedAcc.add(s.output); }

  // mark used bufferViews: used accessors + images
  const usedBV = new Set();
  for (const i of usedAcc) {
    const acc = json.accessors[i]; if (!acc) continue;
    if (acc.bufferView != null) usedBV.add(acc.bufferView);
    if (acc.sparse) { usedBV.add(acc.sparse.indices.bufferView); usedBV.add(acc.sparse.values.bufferView); }
  }
  for (const img of json.images || []) if (img.bufferView != null) usedBV.add(img.bufferView);

  // rebuild BIN with only used bufferViews, remapping offsets
  const bvMap = new Map(); const chunks = []; let offset = 0;
  const newBVs = [];
  (json.bufferViews || []).forEach((bv, i) => {
    if (!usedBV.has(i)) return;
    const start = bv.byteOffset || 0;
    const data = bin.subarray(start, start + bv.byteLength);
    const padN = (4 - (offset % 4)) % 4;
    if (padN) { chunks.push(Buffer.alloc(padN)); offset += padN; }
    bvMap.set(i, newBVs.length);
    newBVs.push(Object.assign({}, bv, { byteOffset: offset, buffer: 0 }));
    chunks.push(Buffer.from(data)); offset += data.length;
  });
  const newBin = Buffer.concat(chunks);

  const accMap = new Map(); const newAccs = [];
  (json.accessors || []).forEach((acc, i) => {
    if (!usedAcc.has(i)) return;
    accMap.set(i, newAccs.length);
    const a = Object.assign({}, acc);
    if (a.bufferView != null) a.bufferView = bvMap.get(a.bufferView);
    if (a.sparse) { // sparse accessors reference their own bufferViews; keep them alive above via usedBV is not done — drop sparse data refs safely
      a.sparse.indices.bufferView = bvMap.get(a.sparse.indices.bufferView);
      a.sparse.values.bufferView = bvMap.get(a.sparse.values.bufferView);
    }
    newAccs.push(a);
  });
  for (const mesh of json.meshes || []) for (const prim of mesh.primitives || []) {
    for (const k in prim.attributes || {}) prim.attributes[k] = accMap.get(prim.attributes[k]);
    if (prim.indices != null) prim.indices = accMap.get(prim.indices);
    for (const t of prim.targets || []) for (const k in t) t[k] = accMap.get(t[k]);
  }
  for (const skin of json.skins || []) if (skin.inverseBindMatrices != null) skin.inverseBindMatrices = accMap.get(skin.inverseBindMatrices);
  for (const anim of kept) for (const s of anim.samplers || []) { s.input = accMap.get(s.input); s.output = accMap.get(s.output); }
  for (const img of json.images || []) if (img.bufferView != null) img.bufferView = bvMap.get(img.bufferView);
  json.accessors = newAccs; json.bufferViews = newBVs;
  json.buffers = [{ byteLength: newBin.length }];
  return { buf: writeGLB(json, newBin), kept: kept.map((a) => a.name), dropped };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const path = process.argv[2] || 'public/games/ashlight/assets/next/models.json';
  const pack = JSON.parse(readFileSync(path, 'utf8'));
  let before = 0, after = 0;
  for (const key in pack) {
    const raw = Buffer.from(pack[key], 'base64');
    before += raw.length;
    if (KEEP[key]) {
      const r = trimAnimations(raw, KEEP[key]);
      pack[key] = r.buf.toString('base64');
      after += r.buf.length;
      console.log(key, raw.length, '->', r.buf.length, 'kept', r.kept.join(','), 'dropped', r.dropped);
    } else after += raw.length;
  }
  writeFileSync(path, JSON.stringify(pack));
  console.log('total GLB bytes', before, '->', after);
}
