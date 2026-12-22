// Build assets/next/scene.json: Halloween Bits + Forest Nature (gltf+bin) and Kenney
// Modular Cave (glb with external texture) converted to GLB with images stripped; each
// pack shares one pastel-graded atlas PNG (HSL: saturation x0.62, lightness pulled to
// pastel) applied at runtime. All packs CC0, raw sources outside the repo.
// Usage: node scripts/ashlight-scene-pack.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { convertToGlb, validateGlb } from './ashlight-gltf2glb.mjs';

const RAW = process.env.HOME + '/workspace/ashlight-assets-raw';
const HALLOWEEN = RAW + '/kaykit-halloween-bits/extracted/KayKit_HalloweenBits_1.0_FREE/Assets/gltf';
const FOREST = RAW + '/kaykit-forest-nature/extracted/KayKit_Forest_Nature_Pack_1.0_FREE/Assets/gltf';
const CAVE = RAW + '/kenney-modular-cave-kit/extracted/Models/GLB format';

const PICKS = [
  // [key, path, atlas]
  ...['tree_dead_large', 'tree_dead_medium', 'tree_dead_small', 'gravestone', 'grave_A',
    'gravemarker_A', 'gravemarker_B', 'lantern_standing', 'post_lantern', 'fence_gate',
    'arch_gate', 'fence', 'fence_broken', 'shrine_candles', 'pillar', 'bench_decorated']
    .map((n) => ['hw_' + n, `${HALLOWEEN}/${n}.gltf`, 'halloween']),
  ...['Tree_Bare_2_A_Color1', 'Tree_Bare_1_A_Color1', 'Tree_1_A_Color1', 'Rock_3_A_Color1',
    'Rock_1_A_Color1', 'Grass_1_A_Color1', 'Grass_2_A_Color1', 'Bush_3_A_Color1', 'Bush_2_A_Color1']
    .map((n) => ['fo_' + n.replace('_Color1', ''), `${FOREST}/${n}.gltf`, 'forest']),
  ...['template-floor', 'template-wall', 'template-wall-corner', 'template-wall-half',
    'gate-metal-bars', 'gate-rock', 'corridor']
    .map((n) => ['cave_' + n.replace(/-/g, '_'), `${CAVE}/${n}.glb`, 'cave']),
];
const ATLASES = {
  halloween: HALLOWEEN + '/halloweenbits_texture.png',
  forest: FOREST + '/forest_texture.png',
  cave: CAVE + '/Textures/colormap.png',
};

// pastel grade an atlas PNG via PIL (per-pixel HSL, no blur — atlas cells must not bleed)
function pastelAtlas(path, satMul, lift) {
  const py = `
import sys, colorsys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGBA')
sat, lift = float(sys.argv[2]), float(sys.argv[3])
px = im.load()
for y in range(im.height):
    for x in range(im.width):
        r, g, b, a = px[x, y]
        if a == 0: continue
        h, l, s = colorsys.rgb_to_hls(r/255, g/255, b/255)
        s *= sat
        l = l * (1 - lift) + 0.72 * lift
        r2, g2, b2 = colorsys.hls_to_rgb(h, l, s)
        px[x, y] = (round(r2*255), round(g2*255), round(b2*255), a)
im.save(sys.stdout.buffer, 'PNG', optimize=True)
`;
  return execFileSync('python3', ['-c', py, path, String(satMul), String(lift)], { maxBuffer: 32 * 1024 * 1024 });
}

const models = {};
let total = 0;
for (const [key, path, atlas] of PICKS) {
  if (!existsSync(path)) { console.error('MISSING', path); process.exit(1); }
  const glb = convertToGlb(path, { stripImages: true });
  const errs = validateGlb(glb);
  if (errs.length) { console.error('INVALID', key, errs); process.exit(1); }
  models[key] = { atlas, glb: glb.toString('base64') };
  total += glb.length;
  console.log(key, glb.length);
}
const atlases = {
  halloween: pastelAtlas(ATLASES.halloween, 0.58, 0.42).toString('base64'),
  forest: pastelAtlas(ATLASES.forest, 0.78, 0.3).toString('base64'),
  cave: pastelAtlas(ATLASES.cave, 0.72, 0.34).toString('base64'),
};
const out = { models, atlases };
writeFileSync('public/games/ashlight/assets/next/scene.json', JSON.stringify(out));
console.log('scene.json', JSON.stringify(out).length, 'glb total', total);
