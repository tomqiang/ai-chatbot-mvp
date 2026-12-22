#!/usr/bin/env node
// 烬灯 ASHLIGHT asset pipeline: picks a subset from the raw CC0/CC BY packs in
// ~/workspace/ashlight-assets-raw and packs GLBs base64 into
// public/games/ashlight/assets/next/models.json + writes CREDITS.md.
// Re-runnable: node scripts/ashlight-assets.mjs
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = join(homedir(), 'workspace/ashlight-assets-raw');
const outDir = join(root, 'public/games/ashlight/assets/next');
mkdirSync(outDir, { recursive: true });
const config = JSON.parse(readFileSync(join(root, 'scripts/ashlight-assets.config.json'), 'utf8'));

// explicit picks: [packDir, zipEntrySuffix, modelKey]
const PICKS = [
  ['kaykit-adventurers', 'Characters/gltf/Knight.glb', 'npc_knight'],
  ['kaykit-adventurers', 'Characters/gltf/Mage.glb', 'npc_mage'],
  ['kaykit-adventurers', 'Characters/gltf/Rogue_Hooded.glb', 'npc_rogue'],
  ['kenney-graveyard-kit', 'Models/GLB format/character-ghost.glb', 'kenney_ghost'],
  ['kenney-graveyard-kit', 'Models/GLB format/coffin.glb', 'coffin'],
  ['kenney-graveyard-kit', 'Models/GLB format/crypt-a.glb', 'crypt'],
  ['kenney-graveyard-kit', 'Models/GLB format/candle-multiple.glb', 'candles'],
  ['kenney-graveyard-kit', 'Models/GLB format/altar-stone.glb', 'altar'],
  ['kenney-castle-kit', 'Models/GLB format/flag-banner-long.glb', 'banner'],
  ['kenney-castle-kit', 'Models/GLB format/metal-gate.glb', 'gate'],
  ['kenney-castle-kit', 'Models/GLB format/rocks-large.glb', 'rocks'],
  ['kenney-fantasy-town-kit', 'Models/GLB format/cart.glb', 'cart'],
  ['kenney-fantasy-town-kit', 'Models/GLB format/fence.glb', 'fence'],
  ['kenney-nature-kit', 'Models/GLTF format/bridge_stone.glb', 'bridge_stone'],
];

function zipEntries(dir) {
  const full = join(raw, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full).filter((f) => f.endsWith('.zip')).map((f) => join(full, f));
}
function readFromZip(zip, suffix) {
  try {
    return execFileSync('unzip', ['-p', zip, '*' + suffix], { maxBuffer: 64 * 1024 * 1024 });
  } catch { return null; }
}

const models = {};
let total = 0;
const report = [];
for (const [dir, suffix, key] of PICKS) {
  let data = null;
  for (const zip of zipEntries(dir)) { data = readFromZip(zip, suffix); if (data && data.length > 100) break; }
  if (!data || data.length < 100) { report.push(`MISSING ${key} (${dir}/${suffix})`); continue; }
  models[key] = data.toString('base64');
  total += data.length;
  report.push(`OK ${key}: ${(data.length / 1024).toFixed(0)} KB`);
}
writeFileSync(join(outDir, 'models.json'), JSON.stringify(models));
report.push(`models.json: ${Object.keys(models).length} models, ${(total / 1048576).toFixed(2)} MB raw`);

const credits = ['# 烬灯 ASHLIGHT 素材致谢 / CREDITS', '',
  '游戏内程序化模型与合成音效为原创；以下第三方素材按各自协议使用。', ''];
for (const p of config.packs) {
  credits.push(`- **${p.name}** — ${p.license} — ${p.source} — 用途：${p.use}`);
}
credits.push('', 'game-icons.net 图标作者：Lorc、Delapouite、cathelineau（CC BY 3.0，https://game-icons.net）。');
writeFileSync(join(outDir, 'CREDITS.md'), credits.join('\n') + '\n');
console.log(report.join('\n'));
