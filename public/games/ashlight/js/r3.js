// 烬灯 ASHLIGHT — region 3 「沉钟水城」 runtime: grows the souls map, builds the drowned town, spawns and runs
// 钟壳甲虫 / 吊绳鬼 / 溺灯人, and the boss 沉钟巨像. Hooks existing systems by wrapping (like next.js);
// everything runs on game time (no setTimeout), so a paused game stops it too.
(function () {
  const G = window.G;
  const R3 = G.r3, N = G.next;
  const PI = Math.PI;
  const tw = (t) => G.world.toWorld(t);
  const D = () => G.souls.data();
  const ext = () => N.ensureExt(D());
  const st3 = () => R3.ensure(ext());
  const save = () => { if (!G.souls.trial) G.save.write(); };
  const rnd = (i) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const isR3 = (f) => !!f && f._r3;

  // ---------------------------------------------------------------- map
  function expand3(L) {
    if (L._region3 || !L._region2) return L;
    const W = L.W, newH = 200;
    const grow = (arr, Ctor, fill) => { const n = new Ctor(W * newH); if (fill != null) n.fill(fill); n.set(arr.subarray(0, W * Math.min(L.H, newH))); return n; };
    L.tiles = grow(L.tiles, Uint8Array); L.roomId = grow(L.roomId, Int16Array, -1);
    L.locked = grow(L.locked, Uint8Array); L.crystal = grow(L.crystal, Uint8Array);
    L.wallH = grow(L.wallH, Float32Array); L.flow = grow(L.flow, Int16Array);
    L.H = newH;
    const idx = (x, y) => y * W + x, inb = (x, y) => x >= 0 && y >= 0 && x < W && y < L.H;
    const { FLOOR, WALL, BRIDGE, VOID } = G.world;
    for (const [id, cx, cy, w, h, shape, name, kind] of R3.ROOMS) {
      const r = { id, cx, cy, w, h, shape, name, type: kind === 'boss' ? 'boss' : kind === 'bonfire' ? 'bonfire' : 'souls',
        links: [], cleared: true, visited: false, seen: false, cell: { x: id, y: 0 }, doors: [], tiles: [] };
      const x0 = cx - Math.floor(w / 2), y0 = cy - Math.floor(h / 2);
      r.x0 = x0; r.y0 = y0; r.x1 = x0 + w - 1; r.y1 = y0 + h - 1;
      const rx = w / 2, ry = h / 2, cut = Math.floor(Math.min(w, h) * 0.28);
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        if (!inb(x, y)) continue;
        const lx = x - x0, ly = y - y0; let ok = true;
        if (shape === 'oct') ok = Math.min(lx, w - 1 - lx) + Math.min(ly, h - 1 - ly) >= cut;
        else if (shape === 'round') { const nx = (lx + 0.5 - rx) / rx, ny = (ly + 0.5 - ry) / ry; ok = nx * nx + ny * ny <= 1.02; }
        else if (shape === 'cross') { const bx = Math.floor(w * 0.28), by = Math.floor(h * 0.28); ok = !((lx < bx || lx >= w - bx) && (ly < by || ly >= h - by)); }
        if (ok) { const i = idx(x, y); L.tiles[i] = FLOOR; L.roomId[i] = id; r.tiles.push(i); }
      }
      L.rooms[id] = r;
    }
    // bridges (boardwalks); the one out of 雾钟之庭 also clears the pillars it passes inside that room
    const carve = (ax, ay, bx, by, horiz, clearIn) => {
      const added = [];
      const put = (x, y) => {
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const xx = x + ox, yy = y + oy; if (!inb(xx, yy)) continue;
          const i = idx(xx, yy);
          if (L.tiles[i] === VOID) { L.tiles[i] = BRIDGE; added.push(i); }
          else if (clearIn != null && L.roomId[i] === clearIn && L.tiles[i] === WALL) { L.tiles[i] = FLOOR; L.wallH[i] = 0; }
        }
      };
      const line = (x0, y0, x1, y1) => { const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0); let x = x0, y = y0; put(x, y); while (x !== x1 || y !== y1) { if (x !== x1) x += dx; else y += dy; put(x, y); } };
      if (horiz) { const mx = Math.round((ax + bx) / 2); line(ax, ay, mx, ay); line(mx, ay, mx, by); line(mx, by, bx, by); }
      else { const my = Math.round((ay + by) / 2); line(ax, ay, ax, my); line(ax, my, bx, my); line(bx, my, bx, by); }
      return added;
    };
    L.bridges = L.bridges || {};
    for (const [a, b, hz, gate] of R3.LINKS) {
      const A = L.rooms[a], B = L.rooms[b];
      A.links.push(b); B.links.push(a); L.edges.push([a, b]);
      L.bridges[a + '-' + b] = carve(A.cx, A.cy, B.cx, B.cy, !!hz, a === 17 ? 17 : null);
      if (gate) (L._gates3 = L._gates3 || []).push({ a, b, gate, tiles: L.bridges[a + '-' + b] });
    }
    for (const r of L.rooms) {
      if (!r || r.id < 21) continue;
      const set = new Set();
      for (const i of r.tiles) {
        const x = i % W, y = (i / W) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (inb(xx, yy) && L.tiles[idx(xx, yy)] === BRIDGE) set.add(idx(xx, yy)); }
      }
      r.doors = [...set].map((i) => ({ i, dir: 0 }));
    }
    // boardwalks: from each doorway a narrow plank path bends its way to a landing near the middle of the room
    L.sunk = new Set(R3.WATER_ROOMS); L.sunkDepth = 0.6;
    L._walks = [];
    for (const id of R3.WALK_ROOMS) {
      const r = L.rooms[id], hx = tw(r.cx) + (rnd(id) - 0.5) * 2, hz = tw(r.cy) + (rnd(id * 3) - 0.5) * 2;
      const segs = [];
      let side = rnd(id * 7) < 0.5 ? 1 : -1;
      for (const [a, b] of R3.LINKS) {
        if (a !== id && b !== id) continue;
        const bt = new Set(L.bridges[a + '-' + b] || []), door = r.doors.filter((d) => bt.has(d.i));
        if (!door.length) continue;
        let dx = 0, dz = 0; for (const d of door) { dx += tw(d.i % W); dz += tw((d.i / W) | 0); }
        dx /= door.length; dz /= door.length;
        const ux = hx - dx, uz = hz - dz, ul = Math.hypot(ux, uz) || 1, nx = ux / ul, nz = uz / ul;
        const p1 = [dx + nx * 2.6, dz + nz * 2.6], k = 3.2 * side;
        const mid = [(p1[0] + hx) / 2 - nz * k, (p1[1] + hz) / 2 + nx * k];
        side = -side;
        const pts = [[dx - nx * 0.6, dz - nz * 0.6], p1, mid, [hx, hz]];
        for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
      }
      L._walks.push({ room: id, hub: [hx, hz], segs });
    }
    const nearWalk = (x, z, pad) => L._walks.some((w) => Math.hypot(x - w.hub[0], z - w.hub[1]) < 2.4 + pad || w.segs.some((q) => R3.segDist(x, z, q[0], q[1], q[2], q[3]) < R3.WALK_W / 2 + pad));
    L._nearWalk = nearWalk;
    // a few broken stone posts and props in the fighting rooms (never near the middle or the boss arena)
    const rng = G.makeRng(2121);
    for (const [id] of R3.ROOMS) {
      const r = L.rooms[id];
      if (id === 27) continue;
      for (let k = 0; k < 10; k++) {
        const x = tw(r.cx + rng.range(-r.w / 2 + 1, r.w / 2 - 1)), z = tw(r.cy + rng.range(-r.h / 2 + 1, r.h / 2 - 1));
        if (Math.hypot(x - tw(r.cx), z - tw(r.cy)) < 4.5 || nearWalk(x, z, 0.8)) continue;
        L.decor.push({ type: 'prop', kind: ['barrel', 'crate', 'pot', 'lantern'][k % 4], x, z, r: rng.range(0, 6.28), s: rng.range(0.9, 1.3) });
      }
      if (id === 21 || id === 25) continue;
      for (let k = 0; k < 4; k++) {
        const x = r.cx + Math.round(rng.range(-r.w / 2 + 2, r.w / 2 - 2)), y = r.cy + Math.round(rng.range(-r.h / 2 + 2, r.h / 2 - 2));
        if (Math.hypot(x - r.cx, y - r.cy) < 3.5 || !inb(x, y)) continue;
        const i = idx(x, y);
        if (L.tiles[i] === FLOOR && L.roomId[i] === id && !nearWalk(tw(x), tw(y), 1.4) && !R3.BELLS.some(([br, bx, by]) => br === id && Math.abs(r.cx + bx - x) + Math.abs(r.cy + by - y) < 3)) { L.tiles[i] = WALL; L.wallH[i] = rng.range(1.4, 3.4); }
      }
    }
    L._region3 = true;
    return L;
  }
  const _gen = G.world.generateSouls;
  G.world.generateSouls = function () { return expand3(_gen()); };
  R3.expand = expand3;
  R3.WATER_Y = -0.08; R3.WALK_Y = 0.0;
  R3.onWalk = (L, x, z) => !!(L && L._nearWalk && L._nearWalk(x, z, 0.1));

  // ---------------------------------------------------------------- the drowned town's look: water, houses, the belfry
  let town = [];
  function buildTown(L) {
    for (const m of town) m.dispose();
    town = [];
    // the bells in the water work even without a picture (tests, low quality); their meshes are added below
    R3._bells = [];
    if (L._region3) for (const [rid, dx, dy] of R3.BELLS) { const r = L.rooms[rid]; if (r) R3._bells.push({ x: tw(r.cx + dx), z: tw(r.cy + dy), room: rid, sw: null, base: 0, t: 9, cd: 0 }); }
    if (G.TEST || !L._region3) return;
    const B = BABYLON, M = B.MeshBuilder, sc = G.scene;
    const T = G.TILE;
    const mat = (k, hex, e, spec, tex, a) => {
      const m = G.stdMat(sc, 'r3t_' + k, { diffuse: G.hex(hex), emissive: G.hex(hex).scale(e), specular: G.hex(spec || '#3a3550') });
      if (tex && !m.diffuseTexture && G.tex) { const t = G.tex.get(sc, tex, 512); if (t) m.diffuseTexture = t; }
      if (a != null) { m.alpha = a; m.specularPower = 96; }
      return m;
    };
    // dark open water over the whole town (the paving of the flooded rooms lies 0.6 under it)
    const water = mat('water', '#1b3050', 0.34, '#cfe0ff', null, 0.88);
    water.specularPower = 28; water.backFaceCulling = true;
    if (G.tex) { const t = G.tex.get(sc, 'noise', 256); if (t) { water.diffuseTexture = t; t.uScale = t.vScale = 14; R3._waterTex = t; } }
    const deep = mat('deep', '#0a1220', 0.2, '#203048');
    const wall = mat('wall', '#6a6380', 0.3, null, 'brick'), roof = mat('roof', '#3a2f4a', 0.28, null, 'tiles'), woodD = mat('woodD', '#3a281e', 0.24), moss = mat('moss', '#3f5a46', 0.3);
    const plank = mat('plank', '#8a6444', 0.3, '#4a3a2a', 'plank'), plankD = mat('plankD', '#5e4230', 0.28, '#3a2a20', 'plank'), post = mat('post', '#4a3426', 0.26), iron = mat('iron', '#2c2a34', 0.2, '#8a8aa0');
    const bronze = mat('bronze', '#553620', 0.18, '#ffcf8a'), bronzeL = mat('bronzeL', '#7a5230', 0.2, '#ffd9a0'), patina = mat('patina', '#3f7f72', 0.28);
    const win = G.glowMat(sc, 'r3t_win', G.hex('#ffbe6a'), 1.7), lamp = G.glowMat(sc, 'r3t_lamp', G.hex('#fff0c8'), 3.2);
    const parts = new Map();
    const add = (m, material, x, y, z) => { m.position.set(x, y, z); if (!parts.has(material)) parts.set(material, []); parts.get(material).push(m); return m; };
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const [id] of R3.ROOMS) { const r = L.rooms[id]; minX = Math.min(minX, tw(r.x0)); maxX = Math.max(maxX, tw(r.x1)); minZ = Math.min(minZ, tw(r.y0)); maxZ = Math.max(maxZ, tw(r.y1)); }
    const pad = 22;
    const dp = M.CreateGround('r3deep', { width: maxX - minX + pad * 2, height: maxZ - minZ + pad * 2 }, sc);
    dp.position.set((minX + maxX) / 2, -1.6, (minZ + maxZ) / 2); dp.material = deep; dp.isPickable = false; town.push(dp);
    const wt = M.CreateGround('r3water', { width: maxX - minX + pad * 2, height: maxZ - minZ + pad * 2, subdivisions: 1 }, sc);
    wt.position.set((minX + maxX) / 2, R3.WATER_Y, (minZ + maxZ) / 2); wt.material = water; wt.isPickable = false; wt.alphaIndex = -100; town.push(wt); // drawn before every other see-through thing, so attack warnings and rings stay on top
    // a lantern pole like the ones along the old canals: post, arm, hanging lamp
    const lantern = (x, z, a) => {
      add(M.CreateCylinder('lp', { diameter: 0.16, height: 2.9, tessellation: 6 }, sc), post, x, 1.35, z);
      const arm = add(M.CreateBox('la', { width: 0.08, height: 0.08, depth: 0.7 }, sc), post, x + Math.sin(a) * 0.3, 2.75, z + Math.cos(a) * 0.3); arm.rotation.y = a;
      add(M.CreateBox('lc', { width: 0.42, height: 0.08, depth: 0.42 }, sc), iron, x + Math.sin(a) * 0.62, 2.64, z + Math.cos(a) * 0.62);
      add(M.CreateBox('lb', { width: 0.36, height: 0.05, depth: 0.36 }, sc), iron, x + Math.sin(a) * 0.62, 2.22, z + Math.cos(a) * 0.62);
      add(M.CreateBox('lg', { width: 0.3, height: 0.36, depth: 0.3 }, sc), lamp, x + Math.sin(a) * 0.62, 2.42, z + Math.cos(a) * 0.62);
    };
    // boardwalks: planks across two runners, posts down into the water, a lantern now and then
    const W2 = R3.WALK_W / 2, top = R3.WALK_Y;
    for (const w of L._walks || []) {
      let lampAt = 3;
      for (const [ax, az, bx, bz] of w.segs) {
        const len = Math.hypot(bx - ax, bz - az), a = Math.atan2(bx - ax, bz - az), sx = Math.sin(a), cz = Math.cos(a);
        const n = Math.max(1, Math.round(len / 0.46));
        for (let i = 0; i <= n; i++) {
          const k = i / n, x = ax + (bx - ax) * k, z = az + (bz - az) * k, j = rnd(x * 3.1 + z * 7.7);
          const p = add(M.CreateBox('pl', { width: R3.WALK_W * (0.94 + j * 0.1), height: 0.09, depth: 0.4 }, sc), j > 0.7 ? plankD : plank, x + cz * (j - 0.5) * 0.08, top - 0.045 - j * 0.02, z - sx * (j - 0.5) * 0.08);
          p.rotation.set((j - 0.5) * 0.04, a, (j - 0.5) * 0.05);
        }
        for (const sd of [-1, 1]) {
          const rx = cz * W2 * 0.82 * sd, rz = -sx * W2 * 0.82 * sd;
          const run = add(M.CreateBox('ru', { width: 0.14, height: 0.16, depth: len + 0.4 }, sc), plankD, (ax + bx) / 2 + rx, top - 0.17, (az + bz) / 2 + rz); run.rotation.y = a;
        }
        const np = Math.max(1, Math.floor(len / 2.2));
        for (let i = 0; i <= np; i++) {
          const k = i / np, x = ax + (bx - ax) * k, z = az + (bz - az) * k;
          for (const sd of [-1, 1]) {
            const px = x + cz * (W2 + 0.06) * sd, pz = z - sx * (W2 + 0.06) * sd, tall = rnd(px + pz * 1.3) > 0.72;
            add(M.CreateCylinder('po', { diameter: 0.17, height: tall ? 1.6 : 1.0, tessellation: 6 }, sc), post, px, tall ? -0.2 : -0.45, pz);
          }
          lampAt -= 2.2;
          if (lampAt <= 0) { lampAt = 8 + rnd(x + z) * 3; const sd = rnd(x * 2 + z) < 0.5 ? -1 : 1; lantern(x + cz * (W2 + 0.18) * sd, z - sx * (W2 + 0.18) * sd, a + PI / 2 * sd); }
        }
      }
      // a landing where the paths meet
      const [hx, hz] = w.hub;
      add(M.CreateBox('hub', { width: 3.6, height: 0.12, depth: 3.6 }, sc), plank, hx, top - 0.06, hz).rotation.y = rnd(hx) * 0.6;
      for (const [ox, oz] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) add(M.CreateCylinder('hp', { diameter: 0.2, height: 1.5, tessellation: 6 }, sc), post, hx + ox, -0.15, hz + oz);
      lantern(hx + 1.85, hz - 1.85, PI * 0.75);
    }
    // posts and lanterns along the plank bridges between rooms
    let bl = 0;
    for (const [a, b] of R3.LINKS) {
      for (const i of (L.bridges[a + '-' + b] || [])) {
        const x = i % L.W, y = (i / L.W) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (G.world.tile(L, x + dx, y + dy) !== G.world.VOID || (x * 3 + y * 5 + dx + dy * 2) % 3) continue;
          const px = tw(x) + dx * T * 0.48, pz = tw(y) + dy * T * 0.48;
          add(M.CreateCylinder('bp', { diameter: 0.2, height: 1.8, tessellation: 6 }, sc), post, px, -0.5, pz);
          if (++bl % 6 === 0) lantern(px, pz, Math.atan2(-dx, -dy));
        }
      }
    }
    // small bells sunk to the shoulder in the water: they swing and ring when bumped or hit
    for (const bd of R3._bells) {
      const x = bd.x, z = bd.z;
      const node = new B.TransformNode('r3bell', sc); node.position.set(x, -0.35, z); node.rotation.y = rnd(x + z) * 6;
      const sw = new B.TransformNode('r3bellSw', sc); sw.parent = node; sw.position.y = 1.3;
      const body = M.CreateCylinder('r3bb', { diameterTop: 0.75, diameterBottom: 1.35, height: 1.2, tessellation: 20 }, sc); body.parent = sw; body.position.y = -0.7; body.material = bronze;
      const crown = M.CreateSphere('r3bc', { diameterX: 0.75, diameterY: 0.4, diameterZ: 0.75, segments: 10 }, sc); crown.parent = sw; crown.position.y = -0.1; crown.material = bronzeL;
      const lip = M.CreateTorus('r3bl', { diameter: 1.35, thickness: 0.1, tessellation: 24 }, sc); lip.parent = sw; lip.position.y = -1.3; lip.material = bronzeL;
      const band = M.CreateTorus('r3bp', { diameter: 1.05, thickness: 0.05, tessellation: 24 }, sc); band.parent = sw; band.position.y = -0.85; band.material = patina;
      for (const m of [body, crown, lip, band]) m.isPickable = false;
      sw.rotation.z = 0.35 + rnd(x) * 0.2;
      bd.sw = sw; bd.base = sw.rotation.z;
      town.push(node);
    }
    // tilted half-sunken houses standing in the deep water around the rooms
    const isVoid = (x, z) => { const tx = Math.floor(x / T), ty = Math.floor(z / T); for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) { const t = G.world.tile(L, tx + ox, ty + oy); if (t !== G.world.VOID) return false; } return true; };
    let n = 0;
    for (const [id] of R3.ROOMS) {
      const r = L.rooms[id], cx = tw(r.cx), cz = tw(r.cy), R = Math.max(r.w, r.h) * T / 2;
      for (let k = 0; k < 9; k++) {
        const a = k / 9 * PI * 2 + rnd(id * 5 + k) * 0.5, d = R + 6 + rnd(id + k * 7) * 5;
        const x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d;
        if (!isVoid(x, z)) continue;
        const w = 4.5 + rnd(n) * 2.5, dd = 4 + rnd(n + 1) * 2, h = 5.5 + rnd(n + 2) * 4;
        const node = new B.TransformNode('r3house', sc); node.position.set(x, -0.9, z); node.rotation.set((rnd(n + 3) - 0.5) * 0.12, a + PI, (rnd(n + 4) - 0.5) * 0.16);
        const put = (m, material, lx, ly, lz) => { m.parent = node; add(m, material, lx, ly, lz); return m; };
        put(M.CreateBox('h', { width: w, height: h, depth: dd }, sc), wall, 0, h / 2, 0);
        const rf = put(M.CreateCylinder('r', { diameterTop: 0, diameterBottom: Math.max(w, dd) * 1.5, height: h * 0.55, tessellation: 4 }, sc), roof, 0, h + h * 0.27, 0); rf.rotation.y = PI / 4; rf.scaling.z = dd / w;
        put(M.CreateBox('m', { width: w * 1.04, height: 0.3, depth: dd * 1.04 }, sc), moss, 0, 1.0, 0);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
          const on = rnd(n * 7 + i * 3 + j) > 0.4;
          put(M.CreateBox('w', { width: 0.6, height: 0.85, depth: 0.08 }, sc), on ? win : woodD, (i - 1) * w * 0.3, 2.3 + j * 1.9, -dd / 2 - 0.03);
        }
        town.push(node); n++;
      }
    }
    // a great bell sunk on its side in 钟市广场, small sunken bells around the town
    const big = new B.TransformNode('r3bigbell', sc); const r24 = L.rooms[24];
    big.position.set(tw(r24.cx) - 9, 0.2, tw(r24.cy) - 13); big.rotation.set(0.15, -0.9, 1.25); big.scaling.setAll(0.85);
    const bput = (m, material, y) => { m.parent = big; add(m, material, 0, y, 0); return m; };
    bput(M.CreateCylinder('bb', { diameterTop: 2.4, diameterBottom: 4.3, height: 3.8, tessellation: 32 }, sc), bronze, 0);
    bput(M.CreateSphere('bt', { diameterX: 2.4, diameterY: 0.9, diameterZ: 2.4, segments: 16 }, sc), bronzeL, 1.9);
    bput(M.CreateTorus('bl', { diameter: 4.3, thickness: 0.3, tessellation: 36 }, sc), bronzeL, -1.9);
    for (const y of [-1.2, 0.4, 1.2]) bput(M.CreateTorus('bp', { diameter: 3 + (0.4 - y) * 0.44, thickness: 0.09, tessellation: 32 }, sc), patina, y);
    town.push(big);
    // the boss's belfry, far side of 沉钟之庭: a tower with a lit bell chamber
    const r27 = L.rooms[27], bx = tw(r27.cx) + 34, bz = tw(r27.cy) + 6;
    add(M.CreateBox('t', { width: 7, height: 22, depth: 7 }, sc), wall, bx, 10, bz);
    add(M.CreateBox('t2', { width: 8, height: 1, depth: 8 }, sc), moss, bx, 21.5, bz);
    const tr = add(M.CreateCylinder('tr', { diameterTop: 0, diameterBottom: 11, height: 7, tessellation: 4 }, sc), roof, bx, 28.5, bz); tr.rotation.y = PI / 4;
    add(M.CreateSphere('th', { diameter: 2.2, segments: 10 }, sc), G.glowMat(sc, 'r3t_heart', G.hex('#ff9a3a'), 2.2), bx, 23.5, bz);
    for (const [mat2, list] of parts) {
      const m = list.length === 1 ? list[0] : B.Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (!m) continue;
      m.material = mat2; m.isPickable = false; m.parent = null; m.freezeWorldMatrix(); town.push(m);
    }
  }

  // ---------------------------------------------------------------- foes: spawn, update, hit
  function makeBody(type) {
    if (G.TEST || !window.BABYLON || !BABYLON.MeshBuilder) {
      const n = { position: { set() {}, x: 0, y: 0, z: 0 }, rotation: { y: 0, set() {} }, setEnabled() {}, dispose() {}, computeWorldMatrix() {} };
      return { root: n, meshes: [], play() {}, speed() {}, update() {}, flash() {}, pose() {}, dispose() {}, setBeam() {},
        handPos: () => ({ x: 0, y: 3, z: 0 }), hammerHead: () => ({ x: 0, y: 1, z: 0 }) };
    }
    return type === 'shell' ? R3.makeShell(G.scene) : type === 'hanger' ? R3.makeHanger(G.scene) : type === 'drowned' ? R3.makeDrowned(G.scene) : R3.makeColossus(G.scene);
  }
  const beams = [];
  function makeBeam(x, z, facing) {
    if (G.TEST || !window.BABYLON || !BABYLON.MeshBuilder) return null;
    // a half-sunken stone street arch hung with small bells; the hanger's ankle rope is tied under its keystone
    const B = BABYLON, M = B.MeshBuilder, sc = G.scene;
    const stone = G.stdMat(sc, 'r3t_arch', { diffuse: G.hex('#6a6680'), emissive: G.hex('#6a6680').scale(0.28), specular: G.hex('#3a3550') });
    const stoneD = G.stdMat(sc, 'r3t_archD', { diffuse: G.hex('#4c475e'), emissive: G.hex('#4c475e').scale(0.26), specular: G.hex('#3a3550') });
    const bronze = G.stdMat(sc, 'r3t_bronzeL', { diffuse: G.hex('#7a5230'), emissive: G.hex('#7a5230').scale(0.2), specular: G.hex('#ffd9a0') });
    const moss = G.stdMat(sc, 'r3t_moss', { diffuse: G.hex('#3f5a46'), emissive: G.hex('#3f5a46').scale(0.3), specular: G.hex('#3a3550') });
    const root = new B.TransformNode('r3arch', sc); root.position.set(x, 0, z); root.rotation.y = facing + PI / 2;
    const p = (m, mt, lx, ly, lz) => { m.parent = root; m.position.set(lx, ly, lz); m.material = mt; m.isPickable = false; return m; };
    for (const s of [-1, 1]) {
      p(M.CreateBox('ap', { width: 0.95, height: 3.3, depth: 0.95 }, sc), stone, s * 3, 1.65, 0);
      p(M.CreateBox('ab', { width: 1.25, height: 0.45, depth: 1.25 }, sc), stoneD, s * 3, 0.22, 0);
      p(M.CreateBox('ac', { width: 1.15, height: 0.3, depth: 1.15 }, sc), stoneD, s * 3, 3.3, 0);
      p(M.CreateBox('am', { width: 1.0, height: 0.5, depth: 1.0 }, sc), moss, s * 3, 0.55, 0);
    }
    const path = []; for (let i = 0; i <= 24; i++) { const a = PI * i / 24; path.push(new B.Vector3(Math.cos(a) * 3, 3.3 + Math.sin(a) * 2.6, 0)); }
    p(M.CreateTube('aa', { path, radius: 0.42, tessellation: 8, cap: B.Mesh.CAP_ALL }, sc), stone, 0, 0, 0);
    p(M.CreateBox('ak', { width: 0.7, height: 0.85, depth: 1.0 }, sc), stoneD, 0, 5.95, 0);
    for (const s of [-1.9, 1.9]) {
      p(M.CreateCylinder('al', { height: 0.6, diameter: 0.03, tessellation: 4 }, sc), stoneD, s, 4.95, 0);
      p(M.CreateCylinder('ae', { diameterTop: 0.3, diameterBottom: 0.55, height: 0.45, tessellation: 12 }, sc), bronze, s, 4.45, 0);
    }
    beams.push(root); return root;
  }
  function spawn3(type, x, z, room) {
    const def = Object.assign({}, R3.FOES[type]);
    const ng = N.ngPlusScale(ext().ng);
    def.hp = Math.round(def.hp * ng.hp * (G.game.difficultyHp || 1));
    def.souls = Math.round(def.souls * ng.souls);
    const inst = makeBody(type);
    const f = { type, def, inst, x, z, r: def.r, facing: 0, homeX: x, homeZ: z, room, hp: def.hp, maxHp: def.hp, poise: def.poise, poiseT: 0,
      alive: true, state: 'idle', t: 0, aggro: false, kx: 0, kz: 0, cd: 0, cd2: 0, cds: {}, phase: 1, summoned: false, deadT: 0, speed: 0, _r3: true };
    if (type === 'hanger') { f.state = 'hang'; f.facing = rnd(x + z) * 6.28; f.beam = makeBeam(x, z, f.facing); if (inst.setBeam) inst.setBeam(5.5); }
    if (type === 'drowned') f.state = 'lurk';
    if (type === 'colossus') { f.state = 'intro'; f.def.boss = true; }
    G.foes.list.push(f);
    if (def.boss) G.foes.boss = f;
    const e = ext(); if (!e.bestiarySeen.includes(type)) { e.bestiarySeen.push(type); save(); }
    return f;
  }
  R3.spawn = spawn3;
  function spawnRegion3() {
    const L = G.souls.level;
    if (!L || !L._region3 || G.souls.trial) return;
    for (const b of beams) b.dispose();
    beams.length = 0;
    for (const [rid, type, dx, dy] of R3.SPAWNS) {
      const r = L.rooms[rid]; if (!r) continue;
      const sp = G.world.freeSpot(L, tw(r.cx + dx), tw(r.cy + dy), rid);
      if (R3.FOES[type]) spawn3(type, sp.x, sp.z, rid);
      else G.foes.spawn({ type, x: sp.x, z: sp.z, room: rid, facing: PI });
    }
  }
  const _clear = G.foes.clear;
  G.foes.clear = function () {
    for (const f of G.foes.list) if (isR3(f) && f.beam) { f.beam.dispose(); f.beam = null; }
    _clear();
    R3.inBoss = false;
    if (R3.locked && G.souls.level && G.souls.level.rooms[27]) { G.world.setLocked(G.souls.level, G.souls.level.rooms[27], false); R3.locked = false; }
    if (G.souls.active && G.souls.level && G.souls.level._region3 && !G.souls.trial) spawnRegion3();
  };

  // hits on region-3 foes: the shell turns blows aside from the front, a hanging foe drops, a lurking one wakes,
  // and 沉钟巨像 stuck in the ground takes double damage
  const _damage = G.foes.damage;
  G.foes.damage = function (f, dmg, o) {
    if (isR3(f) && f.alive) {
      o = o || {};
      const H = G.hero;
      if (f.type === 'shell' && f.state !== 'flipped' && !o.riposte) {
        const from = G.angTo(f.x, f.z, H.x, H.z);
        if (Math.abs(G.angDiff(f.facing, from)) < 1.25) {
          f.poise -= (o.poise || 10) * 0.35;
          G.fx.spray(f.x + Math.sin(from) * 0.9, 1.0, f.z + Math.cos(from) * 0.9, from, 0.8, G.hex('#ffd36b'), { n: 14, speed: 8, life: 0.3, size: 0.2, grav: 8 });
          G.audio.play('block', 0.8); G.fx.number(f.x, 2.2, f.z, '弹刀', 'block');
          if (!R3._shellTip) { R3._shellTip = true; G.ui.toast('铜壳挡住了正面：等它冲撞落空翻过来，或绕到背后打', 'warn'); }
          if (H.kx != null) { H.kx -= Math.sin(from) * -4; H.kz -= Math.cos(from) * -4; }
          f.aggro = true;
          return 'blocked';
        }
      }
      if (f.type === 'hanger' && (f.state === 'hang' || f.state === 'warn')) { f.state = 'landed'; f.t = 0; f.recoverDur = 1.6; f.aggro = true; }
      if (f.type === 'drowned' && f.state === 'lurk') { f.state = 'rise'; f.t = 0; f.aggro = true; return 'blocked'; }
      if (f.type === 'colossus' && f.state === 'stuck') {
        dmg *= 2; o = Object.assign({}, o, { poise: (o.poise || 10) * 1.5 });
        G.fx.burst(f.x + Math.sin(f.facing) * 1.6, 2.2, f.z + Math.cos(f.facing) * 1.6, G.hex('#ffae4a'), { n: 18, speed: 7, up: 1, life: 0.5, size: 0.3, grav: 4 });
      }
    }
    return _damage(f, dmg, o);
  };

  function hitHero(f, dmg, x, z, o) {
    const H = G.hero;
    if (!H.alive) return null;
    return H.takeHit(Object.assign({ dmg: Math.round(dmg * N.ngPlusScale(ext().ng).dmg), x, z, knock: 8, src: f }, o || {}));
  }
  function glint(f, y) {
    G.fx.spawn(f.x, y || 1.8, f.z, 0, 0, 0, 0.25, 0.5, 1.4, G.hex('#fff3c4'), 0, 0);
    G.audio.play('telegraph', f.def.boss ? 0.7 : 0.4);
  }

  function updateMinion(f, dt, L) {
    const H = G.hero, def = f.def;
    f.inst.update(dt);
    if (!f.alive) {
      f.deadT += dt; f.inst.pose(f, dt);
      if (f.inst.root.position) f.inst.root.position.y = -Math.max(0, f.deadT - 2.2) * 0.8;
      if (f.deadT > 4.4) { f.inst.dispose(); f.gone = true; }
      return;
    }
    f.poiseT += dt; if (f.poiseT > 4) f.poise = Math.min(def.poise, f.poise + def.poise * dt * 0.5);
    const dist = Math.hypot(H.x - f.x, H.z - f.z), ang = G.angTo(f.x, f.z, H.x, H.z);
    const dir = f.state === 'ram' || f.state === 'pounce' ? f.dir : f.facing;
    const aheadX = f.x + Math.sin(dir) * (f.r + 0.6), aheadZ = f.z + Math.cos(dir) * (f.r + 0.6);
    const prev = f.state;
    // the grab: 溺灯人 holds Bubu until he breaks free (rolling or swinging) or it lets go
    if (f.state === 'holding') {
      f.holdT += dt; f.tickT -= dt;
      const hx = f.x + Math.sin(f.facing) * 1.5, hz = f.z + Math.cos(f.facing) * 1.5;
      H.x = hx; H.z = hz; H.vx = H.vz = 0;
      const act = H.act;
      if ((act === 'roll' || act === 'atk') && f.lastAct !== act) f.escapes++;
      f.lastAct = act;
      if (f.tickT <= 0 && H.alive) { f.tickT = def.grab.tick; hitHero(f, def.grab.dmg, f.x, f.z, { knock: 0, parryable: false }); G.fx.burst(hx, 1.1, hz, G.hex('#8ff0ff'), { n: 8, speed: 3, up: 1, life: 0.4, size: 0.22 }); }
      if (f.escapes >= def.grab.escape || f.holdT >= def.grab.hold || !H.alive) {
        f.state = 'recover'; f.t = 0; f.recoverDur = 1.6;
        if (H.alive && H.push) H.push(f.facing, 9);
        G.audio.play('dash', 0.6);
        if (f.escapes >= def.grab.escape) G.ui.toast('挣脱了！它要喘口气', 'good');
      }
      f.inst.pose(f, dt);
      return;
    }
    const out = R3.step(f, { dist, ang, los: dist < 4 || G.world.los(L, f.x, f.z, H.x, H.z), safe: G.souls.safeAt(H.x, H.z), dt, rand: Math.random(), wallAhead: G.world.blockedAt(L, aheadX, aheadZ) });
    if (out.telegraph && !f._glinted) {
      f._glinted = true;
      if (f.type === 'hanger' && f.state === 'warn') {
        const cue = G.fx.telegraph({ x: f.x, z: f.z, r: def.drop.r, time: def.drop.warn, color: G.hex('#ff5a5a') }); if (cue && cue.root) cue.root.position.y = 0.16;
        G.audio.play('telegraph', 0.5);
      } else if (f.type === 'drowned' && f.state === 'rise') {
        G.fx.ring(f.x, f.z, 0.4, 3.2, def.rise, G.hex('#8ff0ff'), 0.9, 0.16); G.audio.play('portal', 0.5);
      } else if (f.pending === 'ram') {
        const cue = G.fx.telegraph({ type: 'line', x: f.x, z: f.z, w: 2.0, len: 10, angle: f.facing, time: def.ram.windup, color: G.hex('#ffb347') }); if (cue && cue.root) cue.root.position.y = 0.16;
        glint(f, 1.4);
      } else glint(f, f.type === 'shell' ? 1.3 : 2.0);
    }
    if (!out.telegraph) f._glinted = false;
    if (out.crashed) { G.fx.shake(0.3); G.audio.play('boom', 0.5); G.fx.burst(aheadX, 0.8, aheadZ, G.hex('#d9c8b0'), { n: 18, speed: 6, up: 1, life: 0.5, size: 0.3, grav: 10 }); }
    if (prev !== 'flipped' && f.state === 'flipped') { G.audio.play('block', 0.6); G.fx.number(f.x, 1.8, f.z, '翻倒', 'crit'); }
    // facing and movement
    if (f.state === 'chase' || (f.state === 'windup' && f.t < f.windup * 0.7)) f.facing += G.clamp(G.angDiff(f.facing, ang), -3.4 * dt, 3.4 * dt);
    let vx = 0, vz = 0;
    if (out.move === 'chase' && dist > f.r + H.r + 0.3) { vx = Math.sin(f.facing) * out.speed; vz = Math.cos(f.facing) * out.speed; }
    else if (out.move === 'ram' || out.move === 'pounce') { vx = Math.sin(f.dir) * out.speed; vz = Math.cos(f.dir) * out.speed; f.facing = f.dir; }
    if (vx || vz || f.kx || f.kz) G.world.move(L, f, (vx + f.kx) * dt, (vz + f.kz) * dt);
    f.kx = G.damp(f.kx, 0, 8, dt); f.kz = G.damp(f.kz, 0, 8, dt);
    f.speed = Math.hypot(vx, vz);
    // attacks landing
    const inFront = (reach, arc) => dist < reach + H.r && Math.abs(G.angDiff(f.facing, ang)) < arc;
    switch (out.attack) {
      case 'bite': G.audio.play('swing', 0.5); if (inFront(def.bite.reach, def.bite.arc)) hitHero(f, def.bite.dmg, f.x, f.z, { knock: 7 }); break;
      case 'claw': G.audio.play('swing', 0.6); if (inFront(def.claw.reach, def.claw.arc)) hitHero(f, def.claw.dmg, f.x, f.z, { knock: 6 }); break;
      case 'swipe': G.audio.play('swing', 0.6); if (inFront(def.swipe.reach, def.swipe.arc)) hitHero(f, def.swipe.dmg, f.x, f.z, { knock: 9 }); break;
      case 'ram': G.audio.play('dash', 0.8); break;
      case 'pounce': G.audio.play('swing', 0.7); break;
      case 'drop': {
        G.audio.play('boom', 0.5); G.fx.shake(0.2);
        G.fx.burst(f.x, 0.3, f.z, G.hex('#9fb6e6'), { n: 20, speed: 5, up: 2, life: 0.5, size: 0.3, grav: 12 });
        if (Math.hypot(H.x - f.x, H.z - f.z) < def.drop.r + H.r) hitHero(f, def.drop.dmg, f.x, f.z, { knock: 10, parryable: false, heavy: true });
        break;
      }
      case 'grab': {
        G.audio.play('roar', 0.45);
        G.fx.burst(f.x, 0.4, f.z, G.hex('#9fd8e6'), { n: 34, speed: 6, up: 3, life: 0.7, size: 0.35, grav: 12 });
        f.facing = ang;
        if (dist < def.grab.reach + H.r) {
          const r = hitHero(f, 6, f.x, f.z, { knock: 0, parryable: false });
          if (r && r !== 'dodged' && r !== 'blocked' && H.alive) {
            f.state = 'holding'; f.holdT = 0; f.tickT = def.grab.tick; f.escapes = 0; f.lastAct = H.act;
            if (!R3._grabTip) { R3._grabTip = true; G.ui.toast('被溺灯人抓住了！连按翻滚挣脱', 'warn'); }
          }
        }
        break;
      }
    }
    // contact damage while ramming or pouncing, once per rush
    if ((f.state === 'ram' || f.state === 'pounce') && !f.hitOnce && H.alive && dist < f.r + H.r + 0.35) {
      f.hitOnce = true;
      hitHero(f, f.state === 'ram' ? def.ram.dmg : def.pounce.dmg, f.x, f.z, { knock: 12, heavy: f.state === 'ram' });
    }
    // wading: little splashes from the feet
    if (f.speed > 1 && Math.random() < dt * 8 && inWater(L, f.x, f.z)) G.fx.spawn(f.x + (Math.random() - 0.5), 0.2, f.z + (Math.random() - 0.5), 0, 1.4, 0, 0.35, 0.18, 0, G.hex('#b9d6ff'), 0, 0);
    f.inst.pose(f, dt);
    // wading: off the boardwalks the legs go under the water (not 吊绳鬼 on its rope, nor 溺灯人 still under)
    const deepIn = inWater(L, f.x, f.z) && !R3.onWalk(L, f.x, f.z) && !['hang', 'warn', 'lurk', 'rise'].includes(f.state);
    f.sink = G.lerp(f.sink || 0, deepIn ? R3.SINK : 0, Math.min(1, dt * 8));
    if (f.sink > 0.005 && f.inst.root.position) f.inst.root.position.y -= f.sink;
  }

  // ---------------------------------------------------------------- 沉钟巨像
  R3.startBoss = function () {
    const L = G.souls.level, r = L.rooms[27], P = G.hero;
    if (R3.inBoss) return G.foes.boss;
    R3.inBoss = true;
    // walk in through the water gate: Bubu stands just inside the arena, which closes behind him
    let dx = 0, dz = 0;
    for (const d of r.doors) { dx += tw(d.i % L.W); dz += tw((d.i / L.W) | 0); }
    const door = r.doors.length ? { x: dx / r.doors.length, z: dz / r.doors.length } : { x: tw(r.cx) - 24, z: tw(r.cy) };
    const a = G.angTo(door.x, door.z, tw(r.cx), tw(r.cy));
    P.x = door.x + Math.sin(a) * 6; P.z = door.z + Math.cos(a) * 6; P.facing = a; P.vx = P.vz = P.kx = P.kz = 0;
    G.world.setLocked(L, r, true); R3.locked = true;
    G.souls.cam.yaw = a; G.souls.cam.snap = true;
    const b = spawn3('colossus', tw(r.cx) + Math.sin(a) * 4, tw(r.cy) + Math.cos(a) * 4, 27);
    b.aggro = true; b.facing = a + PI; b.state = 'intro'; b.t = 0;
    G.ui.setBoss(b);
    if (G.audio.ready) G.audio.setMusic(L.biome, 'boss');
    G.audio.play('roar', 1.4); G.fx.shake(0.7);
    G.ui.banner('沉钟巨像', '钟楼走下来的人', 2.4);
    return b;
  };
  // ---------------------------------------------------------------- Boss 试炼: 沉钟巨像 on its own, nothing saved
  (G.souls.TRIALS = G.souls.TRIALS || {}).colossus = {
    win: '钟声沉寂',
    tip: '横扫可以弹反；砸地和跳砸前看地上的落点翻滚。跳砸落地后它会卡住两秒，这时伤害翻倍。第二阶段它会甩出连着铁链的锤子，敲钟时迎着声波翻滚。',
  };
  G.souls.colossusTrials = () => G.souls.showTrial('沉钟巨像试炼', '沉钟之庭 · 练习不消耗余烬，也不会改变冒险进度。', false, 'colossus');
  function startTrial(phase) {
    const L = G.souls.level, P = G.hero;
    if (!L || !L._region3) return;
    buildTown(L);
    G.souls.inBoss = true; G.game.transitioning = false;
    const b = R3.startBoss();
    if (!b) return;
    if (phase === 2) { b.hp = Math.floor(b.maxHp * 0.5); b.phase = 2; }
    P.lock = b;
    if (G.souls.refreshShadows) G.souls.refreshShadows();
  }
  R3.startTrial = startTrial;
  // Boss Rush: the last fight, in the flooded arena whether or not the passage is open yet
  R3.rushFight = function () {
    const L = G.souls.level;
    if (!L || !L._region3) return null;
    R3.inBoss = false;
    const b = R3.startBoss();
    if (b) { b.rush = true; G.hero.lock = b; }
    return b;
  };
  // over the dark water the warning fill is drawn stronger, so it reads as well as it does on stone
  const _tele = G.fx.telegraph;
  G.fx.telegraph = function (o) {
    const tl = _tele.call(this, o);
    if (tl && tl.mi) { const L = G.souls.active && G.souls.level; tl.mi.alpha = L && L._region3 && inWater(L, o.x, o.z) ? 0.58 : 0.32; }
    return tl;
  };
  function tele(o) { const c = G.fx.telegraph(o); if (c && c.root) c.root.position.y = 0.17; return c; }
  function updateColossus(f, dt, L) {
    const H = G.hero, C = R3.COLOSSUS, def = f.def;
    f.inst.update(dt);
    if (!f.alive) {
      f.deadT += dt; f.inst.pose(f, dt);
      if (f.deadT > 7.5) { f.inst.dispose(); f.gone = true; }
      return;
    }
    f.poiseT += dt; if (f.poiseT > 5) f.poise = Math.min(def.poise, f.poise + def.poise * dt * 0.4);
    const dist = Math.hypot(H.x - f.x, H.z - f.z), ang = G.angTo(f.x, f.z, H.x, H.z);
    const out = R3.colossusStep(f, { dist, ang, dt, rand: Math.random(), px: H.x, pz: H.z });
    const P = f.phase === 2 ? 1 : 0;
    // turning: slow and heavy; it keeps tracking early in each windup, then commits
    const track = { chase: 1, sweepW: 0.6, slamW: 0.5, tossW: 1, tollW: 1, crouch: 0.4 }[f.state];
    if (track && f.t < (f.state === 'chase' ? 99 : 1.2 * track)) f.facing += G.clamp(G.angDiff(f.facing, ang), -1.7 * dt, 1.7 * dt);
    let vx = 0, vz = 0;
    if (out.move === 'chase' && dist > 4.4) { vx = Math.sin(f.facing) * out.speed; vz = Math.cos(f.facing) * out.speed; }
    if (vx || vz) G.world.move(L, f, vx * dt, vz * dt);
    f.speed = Math.hypot(vx, vz);
    // heavy footfalls
    if (f.speed > 0.3) { f.stepT = (f.stepT || 0) - dt * f.speed; if (f.stepT <= 0) { f.stepT = 2.1; G.fx.shake(0.07); G.audio.play('step', 1); G.fx.burst(f.x, 0.2, f.z, G.hex('#9fb6e6'), { n: 10, speed: 4, up: 1.5, life: 0.4, size: 0.3, grav: 10 }); } }
    const front = (d) => ({ x: f.x + Math.sin(f.facing) * d, z: f.z + Math.cos(f.facing) * d });
    for (const ev of out.events) {
      if (ev === 'sweepWind') { glint(f, 5); tele({ x: f.x, z: f.z, r: C.sweep.reach, time: C.sweep.wind[P], color: G.hex('#ffb35a') }); }
      else if (ev === 'sweep') {
        f.last = 'sweep'; G.audio.play('heavySwing', 1.2); G.fx.shake(0.25);
        for (let i = -10; i <= 10; i++) { const a = f.facing + i * 0.14; G.fx.spawn(f.x + Math.sin(a) * 5.5, 1.2, f.z + Math.cos(a) * 5.5, Math.sin(a) * 4, 0.8, Math.cos(a) * 4, 0.3, 0.5, 0, G.hex('#ffc976'), 0, 0); }
        if (dist < C.sweep.reach + H.r && Math.abs(G.angDiff(f.facing, ang)) < C.sweep.arc) {
          const r = hitHero(f, C.sweep.dmg, f.x, f.z, { knock: 14, heavy: true, parryable: true });
          if (r === 'parried') { G.foes.parried(f); G.ui.toast('弹开了锤子！靠近处决', 'good'); }
        }
      } else if (ev === 'slamWind') { glint(f, 6); const p = front(C.slam.at); f.slamAt = p; tele({ x: p.x, z: p.z, r: C.slam.r, time: C.slam.wind[P], color: G.hex('#ff712d') }); }
      else if (ev === 'slam') {
        f.last = 'slam'; const p = f.slamAt || front(C.slam.at);
        G.audio.play('boom', 1.2); G.fx.shake(0.6); G.fx.aberrate && G.fx.aberrate(0.3);
        G.fx.ring(p.x, p.z, 0.5, C.slam.shockR, 0.5, G.hex(P ? '#ff7a3a' : '#ffd08a'), 1, 0.2);
        G.fx.burst(p.x, 0.3, p.z, G.hex('#b9d6ff'), { n: 40, speed: 9, up: 3, life: 0.7, size: 0.4, grav: 14 });
        const d = Math.hypot(H.x - p.x, H.z - p.z);
        if (d < C.slam.r + H.r) hitHero(f, C.slam.dmg, p.x, p.z, { knock: 14, heavy: true, parryable: false });
        else if (d < C.slam.shockR + H.r) hitHero(f, C.slam.shockDmg, p.x, p.z, { knock: 9, parryable: false });
      } else if (ev === 'leapWind') { f.leapCue = tele({ x: f.tx, z: f.tz, r: C.leap.r, time: C.leap.crouch[P] + C.leap.air, color: G.hex('#ff5a2a') }); G.audio.play('telegraph', 0.8); }
      else if (ev === 'jump') { G.audio.play('roar', 0.8); G.fx.shake(0.3); G.fx.burst(f.x, 0.3, f.z, G.hex('#b9d6ff'), { n: 30, speed: 6, up: 3, life: 0.6, size: 0.4, grav: 12 }); f.fromX = f.x; f.fromZ = f.z; }
      else if (ev === 'land') {
        f.last = 'land'; G.world.move(L, f, f.tx - f.x, f.tz - f.z);
        G.audio.play('boom', 1.5); G.fx.shake(0.9); G.fx.aberrate && G.fx.aberrate(0.5); G.audio.play('block', 0.6);
        G.fx.ring(f.x, f.z, 0.5, C.leap.shockR, 0.6, G.hex(P ? '#ff7a3a' : '#ffd08a'), 1, 0.2);
        G.fx.burst(f.x, 0.4, f.z, G.hex('#b9d6ff'), { n: 60, speed: 11, up: 4, life: 0.9, size: 0.45, grav: 14 });
        const d = Math.hypot(H.x - f.x, H.z - f.z);
        if (d < C.leap.r + H.r) hitHero(f, C.leap.dmg, f.x, f.z, { knock: 16, heavy: true, parryable: false });
        else if (d < C.leap.shockR + H.r) hitHero(f, C.leap.shockDmg, f.x, f.z, { knock: 10, parryable: false });
        if (!R3._stuckTip) { R3._stuckTip = true; G.ui.toast('钟卡进了地里！趁现在打它，伤害翻倍', 'good'); }
      } else if (ev === 'unstuck') { G.audio.play('boom', 0.6); G.fx.burst(f.x, 0.4, f.z, G.hex('#9a8a7a'), { n: 24, speed: 5, up: 2, life: 0.6, size: 0.4, grav: 12 }); }
      else if (ev === 'tossWind') { glint(f, 6); }
      else if (ev === 'toss') {
        // clamp the mark to the chain's reach, then show the line it will travel
        const a = G.angTo(f.x, f.z, f.htx, f.htz), d = Math.min(C.toss.reach, Math.hypot(f.htx - f.x, f.htz - f.z));
        f.htx = f.x + Math.sin(a) * d; f.htz = f.z + Math.cos(a) * d;
        tele({ type: 'line', x: f.x, z: f.z, w: 2.4, len: d + 1, angle: a, time: C.toss.out, color: G.hex('#ff712d') });
        G.audio.play('heavySwing', 1.2);
      } else if (ev === 'pull') { G.audio.play('dash', 0.9); }
      else if (ev === 'tollWind') { glint(f, 7); G.audio.play('telegraph', 1); G.ui.toast('它举锤敲向自己的钟：钟声一圈圈散开，迎着翻滚过去', 'warn'); }
      else if (ev === 'toll') {
        f.last = 'toll';
        G.audio.play('portal', 1.3); G.audio.play('boom', 0.8); G.fx.shake(0.45);
        f.wave = { r: 1.5, crossed: false };
        G.fx.ring(f.x, f.z, 1.5, C.toll.max, (C.toll.max - 1.5) / C.toll.speed, G.hex('#ffc552'), 1, 0.4);
      } else if (ev === 'crack') {
        G.audio.play('roar', 1.4); G.audio.play('crit', 1); G.fx.shake(1.0); G.fx.aberrate && G.fx.aberrate(0.8);
        G.fx.burst(f.x, 4, f.z, G.hex('#ffae4a'), { n: 90, speed: 12, up: 3, life: 1.2, size: 0.45, grav: 6 });
        G.fx.ring(f.x, f.z, 1, 12, 0.9, G.hex('#ff7a3a'), 1);
        if (dist < 7 && H.push) H.push(ang, 14);
        if (f.inst.flash) f.inst.flash(1, G.hex('#ffb35a'));
        G.ui.toast('铜钟裂开了，余烬之心露了出来：它会甩出锤子，再拽回来', 'warn');
      }
    }
    // the leap in the air: carried along to the mark
    if (f.state === 'air') {
      const k = Math.min(1, f.t / C.leap.air), e = k * k * (3 - 2 * k);
      G.world.move(L, f, G.lerp(f.fromX, f.tx, e) - f.x, G.lerp(f.fromZ, f.tz, e) - f.z);
    }
    // the thrown hammer: hits once on the way out and once on the way back
    if (f.state === 'tossOut' || f.state === 'tossHold' || f.state === 'tossBack') {
      const k = R3.tossK(f), hx = G.lerp(f.x, f.htx, k), hz = G.lerp(f.z, f.htz, k);
      const near = Math.hypot(H.x - hx, H.z - hz) < C.toss.r + H.r;
      if (near && f.state === 'tossOut' && !f.hit1) { f.hit1 = true; hitHero(f, C.toss.dmg, hx, hz, { knock: 12, heavy: true, parryable: false }); }
      if (near && f.state === 'tossBack' && !f.hit2) { f.hit2 = true; hitHero(f, C.toss.dmg * 0.8, hx, hz, { knock: 10, parryable: false }); }
      if (f.state === 'tossHold' && !f.landed2) { f.landed2 = true; G.audio.play('boom', 0.7); G.fx.shake(0.3); G.fx.burst(hx, 0.4, hz, G.hex('#b9d6ff'), { n: 26, speed: 6, up: 2.5, life: 0.6, size: 0.35, grav: 12 }); }
    } else f.landed2 = false;
    // the toll's ring: it hurts where its edge passes Bubu, once (a roll through the edge dodges it)
    if (f.wave) {
      f.wave.r += C.toll.speed * dt;
      if (!f.wave.crossed && Math.abs(dist - f.wave.r) < C.toll.band) { f.wave.crossed = true; hitHero(f, C.toll.dmg, f.x, f.z, { knock: 12, parryable: false }); }
      if (f.wave.r > C.toll.max) f.wave = null;
    }
    if (f.state !== 'crouch' && f.state !== 'air' && f.leapCue) { if (f.state !== 'stuck') { f.leapCue.alive = false; if (f.leapCue.root) f.leapCue.root.setEnabled(false); } f.leapCue = null; }
    f.inst.pose(f, dt);
  }

  const _update = G.foes.update;
  // This wrapper is the outermost one: it lifts the region-3 foes out of
  // G.foes.list before the inner wrappers run, so it also owns flushing the
  // delayed-hit queue — after every foe is back in the list, or a fire pot
  // landing this frame would miss the region-3 (and mist-forest) foes.
  if (G.next) G.next._laterOuter = true;
  G.foes.update = function (dt, L) {
    const mine = G.foes.list.filter(isR3);
    if (mine.length) G.foes.list = G.foes.list.filter((f) => !isR3(f));
    _update(dt, L);
    if (mine.length) {
      for (const f of mine) {
        f.t += 0; // timers advance inside the brains
        if (f.type === 'colossus') updateColossus(f, dt, L); else updateMinion(f, dt, L);
      }
      G.foes.list.push(...mine.filter((f) => !f.gone));
    }
    tick3(dt, L);
    if (G.next && G.next.runLater) G.next.runLater(dt);
  };

  // ---------------------------------------------------------------- per frame: water, arrival, the passage
  function inWater(L, x, z) { const rid = G.world.roomAt(L, x, z); return R3.WATER_ROOMS.includes(rid); }
  R3.inWater = inWater;
  let openT = -1;
  function tick3(dt, L) {
    if (!G.souls.active || !L || !L._region3 || L.astral) return;
    const P = G.hero, s = st3(), e = ext();
    // the passage opens a few seconds after 雾钟守望者 falls
    if (e.bellDead && !s.open) {
      if (openT < 0) openT = 3.2;
      openT -= dt;
      if (openT <= 0) { openPassage(L, true); openT = -1; }
    }
    const wet = inWater(L, P.x, P.z) && !R3.onWalk(L, P.x, P.z);
    P.wade = wet ? 0.82 : 1;
    P.sink = G.lerp(P.sink || 0, wet && P.alive ? R3.SINK : 0, Math.min(1, dt * 10));
    if (R3._waterTex) { R3._waterTex.uOffset = (R3._waterTex.uOffset + dt * 0.006) % 1; R3._waterTex.vOffset = (R3._waterTex.vOffset + dt * 0.004) % 1; }
    if (!G.TEST && P.alive && inWater(L, P.x, P.z)) {
      // rain rings on the water around Bubu, and a wake when he wades
      if (Math.random() < dt * 5) { const a = Math.random() * 6.28, d = 1.5 + Math.random() * 9; G.fx.ring(P.x + Math.sin(a) * d, P.z + Math.cos(a) * d, 0.08, 0.7 + Math.random() * 0.5, 0.9, G.hex('#8fb0dc'), 0.35, R3.WATER_Y + 0.02); }
      if (wet && Math.hypot(P.vx || 0, P.vz || 0) > 1 && Math.random() < dt * 3) G.fx.ring(P.x, P.z, 0.4, 1.4, 0.7, G.hex('#b9d2f4'), 0.45, R3.WATER_Y + 0.02);
    }
    ringBells(dt, L, P);
    if (wet && P.alive && P.act === 'roll' && Math.random() < dt * 30) G.fx.spawn(P.x + (Math.random() - 0.5) * 0.6, 0.25, P.z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 2, 2.2, (Math.random() - 0.5) * 2, 0.4, 0.2, 0, G.hex('#cfe2ff'), 0, 9);
    else if (wet && P.alive && Math.hypot(P.vx || 0, P.vz || 0) > 1 && Math.random() < dt * 6) G.fx.spawn(P.x, 0.2, P.z, 0, 1.2, 0, 0.3, 0.16, 0, G.hex('#cfe2ff'), 0, 0);
    const rid = G.world.roomAt(L, P.x, P.z);
    if (rid >= 21) {
      if (!s.seen) { s.seen = true; save(); G.souls.bigText && G.souls.bigText('沉钟水城', 'lit'); G.ui.banner('沉钟水城', '雾钟之下，水里还有一座城', 2.8); if (G.buddy && G.buddy.say) G.buddy.say('布布……水里有好多钟。', false); }
      // drizzle over the drowned town
      if (!G.TEST && P.alive && Math.random() < dt * 30) for (let i = 0; i < 2; i++) G.fx.spawn(P.x + (Math.random() - 0.5) * 22, 7, P.z + (Math.random() - 0.5) * 22, 0.4, -10, 0, 0.7, 0.08, 0, G.hex('#a8c0e8'), 0, 0);
    }
  }
  // the bells in the water: bump or hit one and it rings, and every foe nearby comes to see
  let toldBell = false;
  function ringBells(dt, L, P) {
    for (const b of R3._bells || []) {
      b.cd = Math.max(0, b.cd - dt); b.t += dt;
      if (b.sw) b.sw.rotation.z = b.base + Math.sin(b.t * 9) * 0.32 * Math.exp(-b.t * 1.4);
      if (!P.alive) continue;
      const d = Math.hypot(P.x - b.x, P.z - b.z);
      if (d < 0.95) { const k = (0.95 - d) / (d || 1); P.x += (P.x - b.x) * k; P.z += (P.z - b.z) * k; }
      const bump = d < R3.BELL.r && (P.act === 'roll' || Math.hypot(P.vx || 0, P.vz || 0) > 2.5);
      const hit = d < R3.BELL.hitR && P.act === 'atk';
      if ((bump || hit) && b.cd <= 0) ringBell(b, L);
    }
  }
  function ringBell(b, L) {
    b.cd = R3.BELL.cd; b.t = 0;
    G.audio.play('bell', 0.9 + Math.random() * 0.2);
    G.fx.ring(b.x, b.z, 0.6, R3.BELL.call * 0.6, 1.4, G.hex('#ffc56a'), 0.8, R3.WATER_Y + 0.05);
    G.fx.ring(b.x, b.z, 0.3, 4, 0.8, G.hex('#ffe2a0'), 0.9, R3.WATER_Y + 0.05);
    let called = 0;
    for (const f of G.foes.list) {
      if (!f.alive || Math.hypot(f.x - b.x, f.z - b.z) > R3.BELL.call) continue;
      if (isR3(f)) {
        if (f.type === 'colossus' || f.state === 'hang' || f.state === 'warn') continue;
        if (f.state === 'lurk') { if (Math.hypot(f.x - G.hero.x, f.z - G.hero.z) < 9) { f.state = 'rise'; f.t = 0; f.aggro = true; called++; } continue; }
      }
      if (!f.aggro) called++;
      f.aggro = true;
    }
    if (!toldBell && called) { toldBell = true; G.ui.toast('水里的钟响了，附近的敌人都被引过来了', 'warn'); }
  }
  R3.ringBell = ringBell;
  function openPassage(L, fresh) {
    const s = st3();
    for (const g of L._gates3 || []) if (g.gate === 'abyss') for (const i of g.tiles) L.locked[i] = 0;
    L.flowFrom = -1;
    if (s.open) return;
    s.open = true; save();
    if (fresh) {
      const r = L.rooms[17], g = (L._gates3 || []).find((q) => q.gate === 'abyss');
      const mid = g && g.tiles[Math.floor(g.tiles.length / 3)];
      const x = mid != null ? tw(mid % L.W) : tw(r.cx + 6), z = mid != null ? tw((mid / L.W) | 0) : tw(r.cy);
      G.fx.shake(0.8); G.audio.play('boom', 1.3); G.audio.play('door', 1);
      G.fx.burst(x, 0.5, z, G.hex('#9a8a7a'), { n: 70, speed: 9, up: 3, life: 1.2, size: 0.5, grav: 10 });
      G.ui.banner('地面裂开了', '钟声沉进水里，路往下走', 3);
      G.ui.toast('雾钟之庭东边的地面塌开，露出一条往下的台阶：通往沉钟水城', 'good');
    }
  }
  R3.openPassage = openPassage;

  // ---------------------------------------------------------------- interactables
  const addIt = (o) => G.game._.addInteract(Object.assign({ persistent: true, meshes: [] }, o));
  function propMeshes(kind, x, z) {
    if (G.TEST || !window.BABYLON || !BABYLON.MeshBuilder) return [];
    const B = BABYLON, M = B.MeshBuilder, sc = G.scene, out = [];
    const m = (k, hex, e) => G.stdMat(sc, 'r3p_' + k, { diffuse: G.hex(hex), emissive: G.hex(hex).scale(e || 0.3), specular: G.hex('#3a3550') });
    const put = (mesh, mat, dx, y, dz) => { mesh.material = mat; mesh.position.set(x + dx, y, z + dz); mesh.isPickable = false; out.push(mesh); return mesh; };
    if (kind === 'bonfire') {
      put(M.CreateCylinder('r3bf', { diameterTop: 1.3, diameterBottom: 1.7, height: 0.5, tessellation: 10 }, sc), m('bfstone', '#6a6680'), 0, 0.25, 0);
      put(M.CreateCylinder('r3bfb', { diameterTop: 0.9, diameterBottom: 1.4, height: 0.9, tessellation: 18 }, sc), m('bfbell', '#6e4628', 0.22), 0, 0.85, 0);
      put(M.CreateSphere('r3bff', { diameterX: 0.7, diameterY: 1.1, diameterZ: 0.7, segments: 8 }, sc), G.glowMat(sc, 'r3p_flame', G.hex('#ffb35a'), 2), 0, 1.55, 0);
    } else if (kind === 'stone') {
      put(M.CreateBox('r3ls', { width: 1.0, height: 1.8, depth: 0.34 }, sc), m('lore', '#8a86a0'), 0, 0.9, 0).rotation.z = 0.05;
      put(M.CreateSphere('r3lg', { diameter: 0.22, segments: 6 }, sc), G.glowMat(sc, 'r3p_rune', G.hex('#8fd0ff'), 1.4), 0, 1.4, 0.2);
    } else if (kind === 'chest') {
      put(M.CreateBox('r3c', { width: 1.15, height: 0.65, depth: 0.8 }, sc), m('chest', '#6e4628', 0.24), 0, 0.33, 0);
      put(M.CreateCylinder('r3cl', { diameter: 0.85, height: 1.2, tessellation: 12, arc: 0.5 }, sc), m('chestL', '#9a6a36', 0.24), 0, 0.66, 0).rotation.z = PI / 2;
      put(M.CreateSphere('r3cg', { diameter: 0.3, segments: 6 }, sc), G.glowMat(sc, 'r3p_glow', G.hex('#ffd36b'), 1.4), 0, 1.2, 0);
    } else if (kind === 'orb') put(M.CreateSphere('r3o', { diameter: 0.45, segments: 8 }, sc), G.glowMat(sc, 'r3p_glow', G.hex('#ffd36b'), 1.4), 0, 0.85, 0);
    return out;
  }
  function buildInteractables(L) {
    const e = ext(), s = st3();
    for (const b of R3.BONFIRES) {
      const r = L.rooms[b.room];
      const bf = { room: b.room, name: b.name, x: tw(r.cx), z: tw(r.cy) + (b.afterBoss ? 7 : 0), afterBoss: b.afterBoss };
      if (!G.souls.bonfires.some((q) => q.room === b.room)) G.souls.bonfires.push(bf);
      bf.it = addIt({ kind: 'bonfire3', x: bf.x, z: bf.z, r: 2.7, h: 2.6, label: D().lit.includes(b.room) ? '在篝火旁休息' : '点燃篝火', meshes: propMeshes('bonfire', bf.x, bf.z),
        update(o) {
          o.noUse = (b.afterBoss && !st3().bossDead) || R3.inBoss; o.label = D().lit.includes(b.room) ? '在篝火旁休息' : '点燃篝火';
          if (b.afterBoss) { const on = st3().bossDead; if (o._on !== on) { o._on = on; for (const m of o.meshes) m.setEnabled(on); } }
        },
        use() { N.restAt(bf); } });
    }
    for (const lore of R3.LORE) {
      const r = L.rooms[lore.room], x = tw(r.cx + lore.dx), z = tw(r.cy + lore.dy);
      addIt({ kind: 'lore3', x, z, r: 2.2, h: 2.2, label: '读' + lore.name, meshes: propMeshes('stone', x, z),
        use() { G.ui.toast(lore.text, 'relic'); if (!s.lore.includes(lore.id)) { s.lore.push(lore.id); save(); } } });
    }
    for (const it of R3.ITEMS) {
      if (s.items.includes(it.id)) continue;
      const r = L.rooms[it.room], x = tw(r.cx + it.dx), z = tw(r.cy + it.dy);
      addIt({ kind: 'r3item', x, z, r: 2.2, h: 2, label: (it.chest ? '打开' : '拾取') + it.name, meshes: propMeshes(it.chest ? 'chest' : 'orb', x, z),
        use(o) {
          s.items.push(it.id);
          if (it.id === 'r3_flask') { D().flasksMax += 1; G.hero.flasksMax = D().flasksMax; G.hero.flasks = Math.min(G.hero.flasks + 1, G.hero.flasksMax); }
          else e.mats += it.n || 1;
          save(); G.audio.play('relic'); G.ui.toast(it.text, 'good');
          G.fx.burst(x, 1.2, z, G.hex('#ffd36b'), { n: 30, speed: 5, up: 2, life: 0.9, size: 0.3, grav: -1 });
          G.game._.disposeInteract(o); o.noUse = true; o.r = 0;
        } });
    }
    // the passage out of 雾钟之庭 (locked until the watcher falls) and the water gate before the boss
    for (const g of L._gates3 || []) {
      const mid = g.tiles[Math.floor(g.tiles.length / 2)];
      const x = tw(mid % L.W), z = tw((mid / L.W) | 0);
      if (g.gate === 'abyss') {
        if (!s.open) for (const i of g.tiles) L.locked[i] = 1;
        if (e.bellDead) openPassage(L, false);
      } else if (g.gate === 'fog') {
        R3.fogAt = { x, z };
        addIt({ kind: 'fog3', x, z, r: 3, h: 3, label: '穿过水门', meshes: [],
          update(o, dt) {
            o.noUse = st3().bossDead || R3.inBoss;
            if (!o.noUse && !G.TEST && Math.random() < dt * 20) G.fx.spawn(x + (Math.random() - 0.5) * 5, Math.random() * 2.6, z + (Math.random() - 0.5) * 5, 0, 0.4, 0, 1.4, 0.6, 1.2, G.hex('#9fd0ff').scale(0.35), 0, 0);
          },
          use() { R3.startBoss(); } });
      }
    }
    buildTown(L);
  }

  // ---------------------------------------------------------------- events
  G.on('foeKilled', (f) => {
    if (!G.souls.active || G.souls.trial || f.type !== 'colossus') return;
    if (f.rush) { // a Boss Rush fight leaves the story alone: just open the arena again
      R3.inBoss = false;
      if (R3.locked) { G.world.setLocked(G.souls.level, G.souls.level.rooms[27], false); R3.locked = false; }
      return;
    }
    const s = st3();
    s.bossDead = true; R3.inBoss = false;
    if (R3.locked) { G.world.setLocked(G.souls.level, G.souls.level.rooms[27], false); R3.locked = false; }
    G.ui.setBoss(null);
    if (!D().lit.includes(27)) D().lit.push(27);
    D().bonfire = 27;
    N.achieve && N.ACHIEVEMENTS.some((a) => a.id === 'colossus') && N.achieve('colossus');
    save();
    G.souls.bigText && G.souls.bigText('钟声沉寂', 'win');
    if (G.audio.ready) G.audio.setMusic(G.souls.level.biome, 'explore');
  });
  G.on('heroDeath', () => { R3.inBoss = false; });
  if (N.ACHIEVEMENTS && !N.ACHIEVEMENTS.some((a) => a.id === 'colossus')) N.ACHIEVEMENTS.push({ id: 'colossus', name: '钟声沉寂', desc: '击败沉钟巨像' });
  if (N.BESTIARY) Object.assign(N.BESTIARY, R3.BESTIARY);

  // lighting: a cold blue-grey for the drowned town
  if (G.r2 && G.r2.scene && G.r2.scene.GRADES) {
    const S = G.r2.scene;
    S.GRADES.drowned = ['#8090b8', 0.028, 0.56, 0.72];
    const _grade = S.gradeFor;
    S.gradeFor = function (roomId) {
      if (roomId === 27) return 'boss';
      if (roomId === 21 || roomId === 25) return 'bonfire';
      if (roomId >= 21) return 'drowned';
      return _grade(roomId);
    };
  }

  const _start = G.souls.start;
  G.souls.start = function (newGame, trialPhase, owl) {
    R3.inBoss = false; openT = -1;
    _start(newGame, trialPhase, owl);
    if (trialPhase && G.souls.trial && G.souls.trial.kind === 'colossus') { startTrial(trialPhase); return; }
    if (owl || trialPhase) return;
    const L = G.souls.level;
    if (L && L._region3) buildInteractables(L);
  };
  const _leave = G.souls.leave;
  if (_leave) G.souls.leave = function () { R3.inBoss = false; for (const m of town) m.dispose(); town = []; for (const b of beams) b.dispose(); beams.length = 0; return _leave(); };
})();
