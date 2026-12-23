// 烬灯 ASHLIGHT — floor generation, tile collision, flow field and level meshes
(function () {
  const G = window.G;
  const V3 = BABYLON.Vector3, M = BABYLON.Matrix;
  const T = G.TILE;
  const VOID = 0, FLOOR = 1, WALL = 2, BRIDGE = 3;
  const W_ = (G.world = { VOID, FLOOR, WALL, BRIDGE, level: null, meshes: [] });

  // ------------------------------------------------------------------ generation
  function newLevel(w, h) {
    return {
      W: w, H: h, tiles: new Uint8Array(w * h), roomId: new Int16Array(w * h).fill(-1), locked: new Uint8Array(w * h),
      crystal: new Uint8Array(w * h), wallH: new Float32Array(w * h), rooms: [], edges: [], decor: [],
      flow: new Int16Array(w * h), flowFrom: -1,
    };
  }
  const idx = (L, x, y) => y * L.W + x;
  const inb = (L, x, y) => x >= 0 && y >= 0 && x < L.W && y < L.H;
  W_.tile = (L, x, y) => (inb(L, x, y) ? L.tiles[y * L.W + x] : VOID);
  W_.toWorld = (t) => t * T + T / 2;
  W_.toTile = (w) => Math.floor(w / T);

  function carveRoom(L, room, rng) {
    const { cx, cy, w, h, shape } = room;
    const x0 = cx - Math.floor(w / 2), y0 = cy - Math.floor(h / 2);
    room.x0 = x0; room.y0 = y0; room.x1 = x0 + w - 1; room.y1 = y0 + h - 1;
    room.tiles = [];
    const rx = w / 2, ry = h / 2, cut = Math.floor(Math.min(w, h) * 0.28);
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      if (!inb(L, x, y)) continue;
      const lx = x - x0, ly = y - y0;
      let ok = true;
      if (shape === 'oct') {
        const dx = Math.min(lx, w - 1 - lx), dy = Math.min(ly, h - 1 - ly);
        ok = dx + dy >= cut;
      } else if (shape === 'round') {
        const nx = (lx + 0.5 - rx) / rx, ny = (ly + 0.5 - ry) / ry;
        ok = nx * nx + ny * ny <= 1.02;
      } else if (shape === 'cross') {
        const bx = Math.floor(w * 0.28), by = Math.floor(h * 0.28);
        ok = !((lx < bx || lx >= w - bx) && (ly < by || ly >= h - by));
      }
      if (ok) { const i = idx(L, x, y); L.tiles[i] = FLOOR; L.roomId[i] = room.id; room.tiles.push(i); }
    }
  }

  function carveBridge(L, ax, ay, bx, by, horizontalFirst) {
    const put = (x, y) => {
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const xx = x + ox, yy = y + oy;
        if (!inb(L, xx, yy)) continue;
        const i = idx(L, xx, yy);
        if (L.tiles[i] === VOID) L.tiles[i] = BRIDGE;
      }
    };
    const line = (x0, y0, x1, y1) => {
      const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
      let x = x0, y = y0;
      put(x, y);
      while (x !== x1 || y !== y1) { if (x !== x1) x += dx; else y += dy; put(x, y); }
    };
    if (horizontalFirst) { const mx = Math.round((ax + bx) / 2); line(ax, ay, mx, ay); line(mx, ay, mx, by); line(mx, by, bx, by); }
    else { const my = Math.round((ay + by) / 2); line(ax, ay, ax, my); line(ax, my, bx, my); line(bx, my, bx, by); }
  }

  function findDoors(L) {
    for (const r of L.rooms) {
      const set = new Set();
      for (const i of r.tiles) {
        const x = i % L.W, y = (i / L.W) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = x + dx, yy = y + dy;
          if (!inb(L, xx, yy)) continue;
          const j = idx(L, xx, yy);
          if (L.tiles[j] === BRIDGE) set.add(j * 4 + (dx === 1 ? 0 : dx === -1 ? 1 : dy === 1 ? 2 : 3));
        }
      }
      r.doors = [...set].map((k) => ({ i: k >> 2, dir: k & 3 }));
    }
  }

  // flood fill over walkable tiles of a room (+ its door tiles); returns count reached
  function roomConnected(L, r) {
    const ok = (i) => L.roomId[i] === r.id && (L.tiles[i] === FLOOR);
    const start = r.tiles.find((i) => ok(i));
    if (start == null) return false;
    const seen = new Uint8Array(L.W * L.H);
    const q = [start]; seen[start] = 1; let n = 0;
    while (q.length) {
      const i = q.pop(); n++;
      const x = i % L.W, y = (i / L.W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (!inb(L, xx, yy)) continue;
        const j = idx(L, xx, yy);
        if (!seen[j] && ok(j)) { seen[j] = 1; q.push(j); }
      }
    }
    const total = r.tiles.filter((i) => ok(i)).length;
    if (n !== total) return false;
    // every door must touch a reachable floor tile
    for (const d of r.doors) {
      const x = d.i % L.W, y = (d.i / L.W) | 0;
      let touch = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = idx(L, x + dx, y + dy);
        if (inb(L, x + dx, y + dy) && seen[j]) touch = true;
      }
      if (!touch) return false;
    }
    return true;
  }

  function nearDoor(L, r, x, y, d) {
    for (const dr of r.doors) {
      const dx = dr.i % L.W, dy = (dr.i / L.W) | 0;
      if (Math.abs(dx - x) <= d && Math.abs(dy - y) <= d) return true;
    }
    return false;
  }

  function decorateRoom(L, r, rng, intensity) {
    // obstacles: pillars, crystals, holes, ruin lines
    const tries = Math.round(rng.int(2, 5) * intensity);
    for (let k = 0; k < tries * 3 && k < 40; k++) {
      const kind = rng.weighted(['pillar', 'crystal', 'hole', 'ruin'], (q) => ({ pillar: 3, crystal: 2, hole: 2, ruin: 2 }[q]));
      const sz = kind === 'pillar' ? 2 : kind === 'crystal' ? 1 : kind === 'hole' ? rng.int(2, 3) : 1;
      const len = kind === 'ruin' ? rng.int(3, 5) : sz;
      const horiz = rng.chance(0.5);
      const ww = kind === 'ruin' ? (horiz ? len : 1) : sz, hh = kind === 'ruin' ? (horiz ? 1 : len) : sz;
      const x = rng.int(r.x0 + 2, r.x1 - 1 - ww), y = rng.int(r.y0 + 2, r.y1 - 1 - hh);
      if (Math.abs(x + ww / 2 - r.cx) < 3 && Math.abs(y + hh / 2 - r.cy) < 3) continue;
      let ok = true; const cells = [];
      for (let yy = y - 1; yy <= y + hh && ok; yy++) for (let xx = x - 1; xx <= x + ww && ok; xx++) {
        if (!inb(L, xx, yy)) { ok = false; break; }
        const i = idx(L, xx, yy);
        const inner = xx >= x && xx < x + ww && yy >= y && yy < y + hh;
        if (inner) { if (L.tiles[i] !== FLOOR || L.roomId[i] !== r.id) ok = false; else cells.push(i); }
        else if (L.tiles[i] !== FLOOR && kind !== 'ruin') ok = false; // keep a ring of floor around
      }
      if (!ok || nearDoor(L, r, x, y, 3) || nearDoor(L, r, x + ww - 1, y + hh - 1, 3)) continue;
      const before = cells.map((i) => L.tiles[i]);
      const h = kind === 'pillar' ? rng.range(3.2, 5.5) : kind === 'ruin' ? rng.range(1.0, 2.2) : rng.range(1.2, 2);
      for (const i of cells) {
        if (kind === 'hole') { L.tiles[i] = VOID; }
        else { L.tiles[i] = WALL; L.wallH[i] = h * rng.range(0.8, 1.1); if (kind === 'crystal') L.crystal[i] = 1; }
      }
      if (!roomConnected(L, r)) { cells.forEach((i, n) => { L.tiles[i] = before[n]; L.crystal[i] = 0; }); }
    }
    // ruined walls along the island edge (purely the border, keeps doors open)
    const edge = r.tiles.filter((i) => {
      if (L.tiles[i] !== FLOOR) return false;
      const x = i % L.W, y = (i / L.W) | 0;
      if (nearDoor(L, r, x, y, 2)) return false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (W_.tile(L, x + dx, y + dy) === VOID) return true;
      return false;
    });
    const segs = Math.round(rng.int(1, 4) * intensity);
    for (let s = 0; s < segs && edge.length; s++) {
      const startI = rng.pick(edge);
      const run = rng.int(2, 6);
      const bucket = [startI];
      const sx = startI % L.W, sy = (startI / L.W) | 0;
      for (const e of edge) {
        const x = e % L.W, y = (e / L.W) | 0;
        if (e !== startI && Math.abs(x - sx) + Math.abs(y - sy) < run && bucket.length < run) bucket.push(e);
      }
      const before = bucket.map((i) => L.tiles[i]);
      const h = rng.range(1.4, 3.4);
      for (const i of bucket) { L.tiles[i] = WALL; L.wallH[i] = h * rng.range(0.6, 1.15); }
      if (!roomConnected(L, r)) bucket.forEach((i, n) => { L.tiles[i] = before[n]; });
    }
    decorateProps(L, r, rng, intensity);
    // purely visual rubble
    for (let k = 0; k < 6; k++) {
      const i = rng.pick(r.tiles);
      if (L.tiles[i] === FLOOR) L.decor.push({ type: 'rubble', x: W_.toWorld(i % L.W) + rng.range(-0.7, 0.7), z: W_.toWorld((i / L.W) | 0) + rng.range(-0.7, 0.7), s: rng.range(0.2, 0.55), r: rng.range(0, 6.28) });
    }
  }

  function decorateProps(L, r, rng, intensity) {
    // props along the room's edges: crates, barrels, pots and stone lanterns (visual only), in little clusters
    const edgeTiles = r.tiles.filter((i) => {
      if (L.tiles[i] !== FLOOR) return false;
      const x = i % L.W, y = (i / L.W) | 0;
      if (nearDoor(L, r, x, y, 2)) return false;
      if (Math.abs(x - r.cx) < 3 && Math.abs(y - r.cy) < 3) return false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = W_.tile(L, x + dx, y + dy); if (t === VOID || t === WALL) return true; }
      return false;
    });
    const clusters = Math.min(16, Math.round(edgeTiles.length / rng.range(4, 6) * Math.max(0.8, intensity)));
    for (let c = 0; c < clusters && edgeTiles.length; c++) {
      const i = rng.pick(edgeTiles), x = i % L.W, y = (i / L.W) | 0;
      // lean the cluster towards the wall / drop it borders
      let ox = 0, oy = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = W_.tile(L, x + dx, y + dy); if (t === VOID || t === WALL) { ox += dx; oy += dy; } }
      const bx = W_.toWorld(x) + ox * 0.45, bz = W_.toWorld(y) + oy * 0.45;
      const main = rng.weighted(['crate', 'barrel', 'pot', 'lantern'], (q) => ({ crate: 3, barrel: 3, pot: 3, lantern: 2 }[q]));
      const n = main === 'lantern' ? 1 : rng.int(1, 3);
      for (let k = 0; k < n; k++) {
        const kind = k === 0 ? main : rng.pick(['crate', 'barrel', 'pot', 'pot']);
        L.decor.push({ type: 'prop', kind, x: bx + rng.range(-0.55, 0.55) - ox * k * 0.1, z: bz + rng.range(-0.55, 0.55) - oy * k * 0.1,
          r: rng.range(0, 6.28), s: rng.range(0.85, 1.15), stack: kind === 'crate' && rng.chance(0.35), lean: kind === 'barrel' && rng.chance(0.2) });
      }
    }
  }

  function roomBfs(L, fromId) {
    const dist = L.rooms.map(() => -1);
    dist[fromId] = 0; const q = [fromId];
    while (q.length) { const a = q.shift(); for (const b of L.rooms[a].links) if (dist[b] < 0) { dist[b] = dist[a] + 1; q.push(b); } }
    return dist;
  }

  W_.generate = function (floor, seed, biome) {
    const rng = G.makeRng(seed);
    const isBoss = floor % G.FLOORS_PER_REGION === 0;
    return isBoss ? genBoss(floor, rng, biome) : genNormal(floor, rng, biome);
  };

  function genNormal(floor, rng, biome) {
    const CW = floor <= 1 ? 3 : 4, CH = 3, CELL = 21;
    const L = newLevel(CW * CELL + 4, CH * CELL + 4);
    L.floor = floor; L.biome = biome; L.isBoss = false;
    const nRooms = Math.min(CW * CH - 1, 6 + Math.min(3, Math.floor(floor / 2)));
    const cells = new Map();
    const key = (x, y) => x + ',' + y;
    const sx = rng.int(0, CW - 1), sy = rng.int(0, CH - 1);
    cells.set(key(sx, sy), { x: sx, y: sy, id: 0 });
    const list = [cells.get(key(sx, sy))];
    const edges = [];
    let guard = 0;
    while (list.length < nRooms && guard++ < 500) {
      const a = rng.pick(list);
      const [dx, dy] = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]]);
      const nx = a.x + dx, ny = a.y + dy;
      if (nx < 0 || ny < 0 || nx >= CW || ny >= CH || cells.has(key(nx, ny))) continue;
      const c = { x: nx, y: ny, id: list.length };
      cells.set(key(nx, ny), c); list.push(c); edges.push([a.id, c.id]);
    }
    // a couple of loops
    let extra = 0;
    for (const a of list) for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const b = cells.get(key(a.x + dx, a.y + dy));
      if (!b || extra >= 2) continue;
      if (edges.some(([p, q]) => (p === a.id && q === b.id) || (p === b.id && q === a.id))) continue;
      if (rng.chance(0.3)) { edges.push([a.id, b.id]); extra++; }
    }
    for (const c of list) {
      const w = rng.int(12, 16), h = rng.int(12, 16);
      const jx = Math.floor((CELL - w) / 2) - 1, jy = Math.floor((CELL - h) / 2) - 1;
      const room = {
        id: c.id, cell: c, w, h,
        cx: 2 + c.x * CELL + Math.floor(CELL / 2) + rng.int(-Math.max(0, jx), Math.max(0, jx)),
        cy: 2 + c.y * CELL + Math.floor(CELL / 2) + rng.int(-Math.max(0, jy), Math.max(0, jy)),
        shape: c.id === 0 ? 'oct' : rng.pick(['rect', 'oct', 'oct', 'round', 'cross']),
        links: [], type: 'combat', cleared: false, visited: false, seen: false,
      };
      L.rooms.push(room);
      carveRoom(L, room, rng);
    }
    for (const [a, b] of edges) {
      const A = L.rooms[a], B = L.rooms[b];
      A.links.push(b); B.links.push(a);
      carveBridge(L, A.cx, A.cy, B.cx, B.cy, A.cell.y === B.cell.y);
    }
    L.edges = edges;
    findDoors(L);
    // room roles
    const dist = roomBfs(L, 0);
    let exit = 0;
    for (let i = 0; i < L.rooms.length; i++) if (dist[i] > dist[exit]) exit = i;
    L.rooms[0].type = 'start'; L.rooms[0].cleared = true;
    L.rooms[exit].type = 'exit';
    const rest = rng.shuffle(L.rooms.filter((r) => r.type === 'combat'));
    const roles = ['treasure'];
    if (floor >= 2 || rng.chance(0.5)) roles.push('shop');
    if (rng.chance(0.55)) roles.push('shrine');
    if (floor >= 2) roles.push('elite');
    for (const role of roles) { if (rest.length > 3) rest.pop().type = role; }
    for (const r of L.rooms) {
      if (r.type === 'combat' || r.type === 'exit' || r.type === 'elite') {
        r.reward = r.type === 'elite' ? 'relic_rare' : rng.chance(0.42) ? 'relic' : rng.chance(0.5) ? 'embers' : 'heal';
        decorateRoom(L, r, rng, r.type === 'elite' ? 1.2 : 1);
      } else if (r.type !== 'start') {
        decorateRoom(L, r, rng, 0.35);
      } else decorateProps(L, r, rng, 1);
      if (r.type === 'treasure' || r.type === 'shop' || r.type === 'shrine') r.cleared = true;
    }
    L.exitRoom = exit;
    L.start = { x: W_.toWorld(L.rooms[0].cx), z: W_.toWorld(L.rooms[0].cy) };
    L.rooms[0].visited = L.rooms[0].seen = true;
    addLamps(L, rng);
    return L;
  }

  function genBoss(floor, rng, biome) {
    const L = newLevel(86, 46);
    L.floor = floor; L.biome = biome; L.isBoss = true;
    const mk = (id, cx, cy, w, h, shape, type) => {
      const r = { id, cx, cy, w, h, shape, type, links: [], cleared: type !== 'boss', visited: false, seen: false, cell: { x: id, y: 0 } };
      L.rooms.push(r); carveRoom(L, r, rng); return r;
    };
    const A = mk(0, 10, 23, 13, 13, 'oct', 'start');
    const B = mk(1, 30, 23, 13, 11, 'rect', 'shop');
    const C = mk(2, 62, 23, 31, 31, 'round', 'boss');
    for (const [a, b] of [[0, 1], [1, 2]]) {
      L.rooms[a].links.push(b); L.rooms[b].links.push(a);
      carveBridge(L, L.rooms[a].cx, L.rooms[a].cy, L.rooms[b].cx, L.rooms[b].cy, true);
    }
    L.edges = [[0, 1], [1, 2]];
    findDoors(L);
    decorateRoom(L, A, rng, 0.4); decorateRoom(L, B, rng, 0.3);
    // arena: a ring of tall pillars on the rim for drama (no collisions in the fighting area)
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const x = Math.round(C.cx + Math.cos(a) * 14), y = Math.round(C.cy + Math.sin(a) * 14);
      const i = idx(L, x, y);
      if (L.tiles[i] === FLOOR && !nearDoor(L, C, x, y, 3)) { L.tiles[i] = WALL; L.wallH[i] = rng.range(5, 8); L.crystal[i] = k % 2; }
    }
    A.visited = A.seen = true;
    L.exitRoom = 2;
    L.start = { x: W_.toWorld(A.cx), z: W_.toWorld(A.cy) };
    addLamps(L, rng);
    return L;
  }

  // ------------------------------------------------------------------ souls mode: one hand-made, connected map
  // Rooms are islands linked by bridges. 灯火营地 (hub) → 墓园前庭 → 断碑回廊 → 弩手之桥 → 钟楼篝火 → 骷髅广场 → 雾门前厅 → 守灯人之庭 (boss).
  // 侧室 hangs off the bridge and has a gate back to 墓园前庭 that opens only from its own side (a shortcut).
  // West of the plaza the 熔火回廊 leads to the 余烬祭坛 (its own bonfire); the altar bridges back down to 侧室,
  // closing a loop 侧室 → 弩手之桥 → 钟楼篝火 → 骷髅广场 → 熔火回廊 → 余烬祭坛 → 侧室.
  W_.SOULS_ROOMS = [
    // id, cx, cy, w, h, shape, name
    [0, 14, 78, 15, 15, 'oct', '灯火营地'],
    [1, 38, 78, 15, 13, 'rect', '墓园前庭'],
    [2, 62, 78, 15, 15, 'cross', '断碑回廊'],
    [3, 62, 54, 13, 11, 'rect', '弩手之桥'],
    [4, 86, 54, 11, 11, 'oct', '钟楼篝火'],
    [5, 38, 54, 11, 11, 'rect', '侧室'],
    [6, 86, 30, 17, 17, 'round', '骷髅广场'],
    [7, 110, 30, 11, 9, 'rect', '雾门前厅'],
    [8, 138, 30, 27, 27, 'round', '守灯人之庭'],
    [9, 110, 54, 9, 9, 'oct', '秘密小室'],
    [10, 62, 30, 15, 13, 'cross', '熔火回廊'],
    [11, 38, 30, 13, 13, 'oct', '余烬祭坛'],
  ];
  W_.generateAstral = function () {
    const L = newLevel(45,45);
    L.souls = L.astral = true;
    L.floor = 1; L.biome = G.SOULS_BIOME || G.BIOMES[0];
    const room = {id:0, cx:22, cy:22, w:37, h:37, shape:'round', name:'星陨天坛',
      type:'boss', links:[], cleared:true, visited:true, seen:true, doors:[], cell:{x:0,y:0}};
    L.rooms.push(room);
    carveRoom(L,room,G.makeRng(55));
    L.center = W_.toWorld(room.cx);
    L.radius = room.w*T/2;
    L.start = {x:L.center,z:L.center-10};
    return L;
  };

  W_.generateSouls = function () {
    const rng = G.makeRng(4242);
    const L = newLevel(160, 100);
    L.floor = 1; L.biome = G.SOULS_BIOME || G.BIOMES[0]; L.isBoss = false; L.souls = true;
    for (const [id, cx, cy, w, h, shape, name] of W_.SOULS_ROOMS) {
      const r = { id, cx, cy, w, h, shape, name, type: id === 8 ? 'boss' : id === 0 || id === 4 || id === 11 ? 'bonfire' : 'souls', links: [], cleared: true, visited: false, seen: false, cell: { x: id, y: 0 } };
      L.rooms.push(r); carveRoom(L, r, rng);
    }
    const links = [[0, 1, 1], [1, 2, 1], [2, 3, 0], [3, 4, 1], [3, 5, 1], [5, 1, 0], [4, 6, 0], [6, 7, 1], [7, 8, 1], [4, 9, 1], [6, 10, 1], [10, 11, 1], [11, 5, 0]];
    L.edges = [];
    for (const [a, b, hz] of links) {
      const A = L.rooms[a], B = L.rooms[b];
      A.links.push(b); B.links.push(a); L.edges.push([a, b]);
      const before = L.tiles.slice();
      carveBridge(L, A.cx, A.cy, B.cx, B.cy, !!hz);
      // remember which tiles each bridge added (the shortcut gate closes one of them)
      const added = [];
      for (let i = 0; i < L.tiles.length; i++) if (before[i] !== L.tiles[i]) added.push(i);
      (L.bridges = L.bridges || {})[a + '-' + b] = added;
    }
    findDoors(L);
    // ruins and props: busier rooms where fights happen, calm ones around bonfires
    const inten = { 1: 0.55, 2: 0.7, 3: 0.35, 5: 0.5, 6: 0.6, 7: 0.3, 9: 0.2, 10: 0.85, 11: 0.4 };
    for (const r of L.rooms) {
      if (inten[r.id]) decorateRoom(L, r, rng, inten[r.id]);
      else if (r.id !== 8) decorateProps(L, r, rng, 0.8);
    }
    // keep the middle of each fighting room and of the bonfires clear of obstacles
    for (const r of L.rooms) {
      const keep = r.id === 8 ? 0 : r.id === 0 || r.id === 4 || r.id === 11 ? 3 : 2;
      for (let y = r.cy - keep; y <= r.cy + keep; y++) for (let x = r.cx - keep; x <= r.cx + keep; x++) {
        const i = idx(L, x, y);
        if (L.roomId[i] === r.id && L.tiles[i] === WALL) { L.tiles[i] = FLOOR; L.wallH[i] = 0; L.crystal[i] = 0; }
      }
    }
    L.decor = L.decor.filter((d) => { const rid = W_.roomAt(L, d.x, d.z); if (rid < 0) return true; const r = L.rooms[rid]; return Math.hypot(d.x - W_.toWorld(r.cx), d.z - W_.toWorld(r.cy)) > (r.id === 0 || r.id === 4 || r.id === 11 ? 7 : 3); });
    // the boss arena: tall pillars on the rim, nothing in the fighting area
    const C = L.rooms[8];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = Math.round(C.cx + Math.cos(a) * 12.5), y = Math.round(C.cy + Math.sin(a) * 12.5);
      const i = idx(L, x, y);
      if (L.tiles[i] === FLOOR && !nearDoor(L, C, x, y, 3)) { L.tiles[i] = WALL; L.wallH[i] = rng.range(5, 8); L.crystal[i] = 0; }
    }
    // the plaza: broken columns in a ring
    const P6 = L.rooms[6];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      const x = Math.round(P6.cx + Math.cos(a) * 5.5), y = Math.round(P6.cy + Math.sin(a) * 5.5);
      const i = idx(L, x, y);
      if (L.tiles[i] === FLOOR && !nearDoor(L, P6, x, y, 2)) { L.tiles[i] = WALL; L.wallH[i] = k % 3 === 0 ? 1.2 : rng.range(2.4, 4.2); }
    }
    // the molten west: rings of glowing crystal pillars mark 熔火回廊 and the 余烬祭坛,
    // and four stone lanterns stand around the altar bonfire (warm landmark vs the dusk-blue east)
    for (const [rid, rx, ry, n, h0, h1] of [[10, 5.2, 4.2, 8, 2.2, 4.6], [11, 5, 5, 8, 2.6, 5]]) {
      const R = L.rooms[rid];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + Math.PI / n;
        const x = Math.round(R.cx + Math.cos(a) * rx), y = Math.round(R.cy + Math.sin(a) * ry);
        const i = idx(L, x, y);
        if (L.tiles[i] === FLOOR && L.roomId[i] === rid && !nearDoor(L, R, x, y, 2)) {
          L.tiles[i] = WALL; L.wallH[i] = rng.range(h0, h1); L.crystal[i] = 1;
        }
      }
    }
    const A11 = L.rooms[11];
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      L.decor.push({ type: 'prop', kind: 'lantern', x: W_.toWorld(A11.cx) + Math.cos(a) * 3.4,
        z: W_.toWorld(A11.cy) + Math.sin(a) * 3.4, r: a, s: 1.25 });
    }
    L.start = { x: W_.toWorld(L.rooms[0].cx), z: W_.toWorld(L.rooms[0].cy) - 3 };
    for (const r of L.rooms) r.visited = r.seen = r.id === 0;
    addLamps(L, rng);
    return L;
  };

  W_.generateCamp = function () {
    const L = newLevel(30, 30);
    L.floor = 0; L.biome = G.CAMP_BIOME; L.isBoss = false; L.camp = true;
    const r = { id: 0, cx: 15, cy: 15, w: 17, h: 17, shape: 'round', type: 'camp', links: [], cleared: true, visited: true, seen: true, doors: [] };
    L.rooms.push(r); carveRoom(L, r, G.makeRng(7));
    const rng = G.makeRng(11);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + 0.3;
      const x = Math.round(15 + Math.cos(a) * 7), y = Math.round(15 + Math.sin(a) * 7);
      const i = idx(L, x, y);
      if (k % 3 !== 0 && L.tiles[i] === FLOOR) { L.tiles[i] = WALL; L.wallH[i] = rng.range(1.2, 3.6); }
    }
    L.start = { x: W_.toWorld(15) - 3, z: W_.toWorld(15) - 2 };
    return L;
  };

  function addLamps(L, rng) {
    // lanterns on bridge posts
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      const i = idx(L, x, y);
      if (L.tiles[i] !== BRIDGE) continue;
      const voidSide = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => W_.tile(L, x + dx, y + dy) === VOID);
      if (voidSide.length === 1 && (x + y) % 3 === 0) {
        const [dx, dy] = voidSide[0];
        L.decor.push({ type: 'post', x: W_.toWorld(x) + dx * 0.85, z: W_.toWorld(y) + dy * 0.85, lamp: (x * 7 + y * 13) % 4 === 0 });
      }
    }
  }

  // ------------------------------------------------------------------ collision
  W_.solid = function (L, tx, ty) {
    if (!inb(L, tx, ty)) return true;
    const i = ty * L.W + tx, t = L.tiles[i];
    return t === VOID || t === WALL || L.locked[i] === 1;
  };
  W_.solidShot = function (L, tx, ty) {
    if (!inb(L, tx, ty)) return true;
    const i = ty * L.W + tx, t = L.tiles[i];
    return t === WALL || L.locked[i] === 1;
  };
  // move a circle {x,z,r} by dx,dz with tile collision; returns true if blocked
  W_.move = function (L, e, dx, dz) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.35));
    let blocked = false;
    for (let s = 0; s < steps; s++) {
      e.x += dx / steps; e.z += dz / steps;
      if (resolve(L, e)) blocked = true;
    }
    return blocked;
  };
  function resolve(L, e) {
    if (L.astral) {
      const x=e.x-L.center, z=e.z-L.center, d=Math.hypot(x,z);
      if (d <= L.radius-e.r) return false;
      const k=(L.radius-e.r)/d;
      e.x=L.center+x*k; e.z=L.center+z*k;
      return true;
    }
    const r = e.r;
    let hit = false;
    for (let iter = 0; iter < 2; iter++) {
      const tx0 = Math.floor((e.x - r) / T), tx1 = Math.floor((e.x + r) / T);
      const tz0 = Math.floor((e.z - r) / T), tz1 = Math.floor((e.z + r) / T);
      for (let ty = tz0; ty <= tz1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        if (!W_.solid(L, tx, ty)) continue;
        const bx0 = tx * T, bx1 = bx0 + T, bz0 = ty * T, bz1 = bz0 + T;
        const cx = G.clamp(e.x, bx0, bx1), cz = G.clamp(e.z, bz0, bz1);
        let ddx = e.x - cx, ddz = e.z - cz;
        const d2 = ddx * ddx + ddz * ddz;
        if (d2 >= r * r) continue;
        hit = true;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2), push = r - d;
          e.x += (ddx / d) * push; e.z += (ddz / d) * push;
        } else {
          // centre inside the box: push out along the shallowest axis
          const pl = e.x - bx0, pr = bx1 - e.x, pt = e.z - bz0, pb = bz1 - e.z;
          const m = Math.min(pl, pr, pt, pb);
          if (m === pl) e.x = bx0 - r; else if (m === pr) e.x = bx1 + r; else if (m === pt) e.z = bz0 - r; else e.z = bz1 + r;
        }
      }
    }
    return hit;
  }
  W_.blockedAt = function (L, x, z) { return W_.solid(L, Math.floor(x / T), Math.floor(z / T)); };
  W_.shotBlocked = function (L, x, z) { return W_.solidShot(L, Math.floor(x / T), Math.floor(z / T)); };
  W_.los = function (L, x0, z0, x1, z1) {
    const d = G.dist(x0, z0, x1, z1), n = Math.ceil(d / 0.5);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (W_.solidShot(L, Math.floor(G.lerp(x0, x1, t) / T), Math.floor(G.lerp(z0, z1, t) / T))) return false;
    }
    return true;
  };
  W_.roomAt = function (L, x, z) {
    const tx = Math.floor(x / T), tz = Math.floor(z / T);
    if (!inb(L, tx, tz)) return -1;
    return L.roomId[tz * L.W + tx];
  };
  // tile is inside a room and at least `margin` tiles away from void/bridge
  W_.deepInRoom = function (L, x, z, margin) {
    const tx = Math.floor(x / T), tz = Math.floor(z / T);
    const id = W_.roomAt(L, x, z);
    if (id < 0) return -1;
    for (let dy = -margin; dy <= margin; dy++) for (let dx = -margin; dx <= margin; dx++) {
      const t = W_.tile(L, tx + dx, tz + dy);
      if (t === BRIDGE) return -1;
    }
    return id;
  };
  W_.randomPointInRoom = function (L, room, rng, avoidX, avoidZ, minD) {
    for (let k = 0; k < 60; k++) {
      const i = rng.pick(room.tiles);
      if (L.tiles[i] !== FLOOR) continue;
      const x = i % L.W, y = (i / L.W) | 0;
      let ok = true;
      for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1; dx++) if (W_.solid(L, x + dx, y + dy)) { ok = false; break; }
      if (!ok) continue;
      const wx = W_.toWorld(x), wz = W_.toWorld(y);
      if (avoidX != null && G.dist(wx, wz, avoidX, avoidZ) < minD) continue;
      return { x: wx, z: wz };
    }
    return { x: W_.toWorld(room.cx), z: W_.toWorld(room.cy) };
  };
  // nearest world point to (x,z) whose 3x3 tile neighbourhood is open floor (optionally inside one room)
  W_.freeSpot = function (L, x, z, roomId) {
    const tx = Math.floor(x / T), tz = Math.floor(z / T);
    for (let rad = 0; rad < 12; rad++) {
      let best = null, bd = 1e9;
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        const xx = tx + dx, yy = tz + dy;
        if (!inb(L, xx, yy) || L.tiles[idx(L, xx, yy)] !== FLOOR) continue;
        if (roomId != null && L.roomId[idx(L, xx, yy)] !== roomId) continue;
        let ok = true;
        for (let oy = -1; oy <= 1 && ok; oy++) for (let ox = -1; ox <= 1; ox++) { const t = W_.tile(L, xx + ox, yy + oy); if (t === VOID || t === WALL) { ok = false; break; } }
        if (!ok) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = { x: W_.toWorld(xx), z: W_.toWorld(yy) }; }
      }
      if (best) return best;
    }
    return { x, z };
  };
  W_.setLocked = function (L, room, on) {
    for (const d of room.doors) L.locked[d.i] = on ? 1 : 0;
    L.flowFrom = -1;
    if (room.barriers) for (const b of room.barriers) b.setEnabled(on);
  };

  // flow field toward a world point (BFS, 8-neighbour, no corner cutting)
  const DIRS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];
  W_.buildFlow = function (L, x, z) {
    const tx = Math.floor(x / T), tz = Math.floor(z / T);
    const from = tz * L.W + tx;
    if (from === L.flowFrom) return;
    L.flowFrom = from;
    const f = L.flow; f.fill(32000);
    if (!inb(L, tx, tz)) return;
    // Dijkstra-lite with a bucket queue (costs 10/14)
    const buckets = [[from]]; f[from] = 0;
    for (let c = 0; c < buckets.length; c++) {
      const b = buckets[c]; if (!b) continue;
      for (let k = 0; k < b.length; k++) {
        const i = b[k];
        if (f[i] !== c) continue;
        if (c > 1400) continue;
        const x0 = i % L.W, y0 = (i / L.W) | 0;
        for (const [dx, dy, cost] of DIRS) {
          const xx = x0 + dx, yy = y0 + dy;
          if (W_.solid(L, xx, yy)) continue;
          if (dx && dy && (W_.solid(L, x0 + dx, y0) || W_.solid(L, x0, y0 + dy))) continue;
          const j = yy * L.W + xx, nc = c + cost;
          if (nc < f[j]) { f[j] = nc; (buckets[nc] = buckets[nc] || []).push(j); }
        }
      }
    }
  };
  // direction (unit) toward the flow target from a world point; null if unreachable
  W_.flowDir = function (L, x, z) {
    const tx = Math.floor(x / T), tz = Math.floor(z / T);
    if (!inb(L, tx, tz)) return null;
    const here = L.flow[tz * L.W + tx];
    let best = here, bx = 0, bz = 0;
    for (const [dx, dy] of DIRS) {
      const xx = tx + dx, yy = tz + dy;
      if (!inb(L, xx, yy)) continue;
      if (dx && dy && (W_.solid(L, tx + dx, tz) || W_.solid(L, tx, tz + dy))) continue;
      const v = L.flow[yy * L.W + xx];
      if (v < best) { best = v; bx = W_.toWorld(xx) - x; bz = W_.toWorld(yy) - z; }
    }
    if (best >= here) return null;
    const d = Math.sqrt(bx * bx + bz * bz) || 1;
    return { x: bx / d, z: bz / d, d: here };
  };

  // ------------------------------------------------------------------ meshes
  function tinted(c, k) { return new BABYLON.Color3(c.r * k, c.g * k, c.b * k); }
  function setThin(mesh, mats, cols) {
    const n = mats.length / 16;
    if (!n) { mesh.setEnabled(false); return; }
    mesh.thinInstanceSetBuffer('matrix', mats, 16, true);
    if (cols) mesh.thinInstanceSetBuffer('color', cols, 4, true);
    mesh.thinInstanceRefreshBoundingInfo(false);
  }
  const mtx = new M();
  function pushM(arr, sx, sy, sz, ry, x, y, z) {
    M.ComposeToRef(new V3(sx, sy, sz), BABYLON.Quaternion.RotationYawPitchRoll(ry, 0, 0), new V3(x, y, z), mtx);
    for (let k = 0; k < 16; k++) arr.push(mtx.m[k]);
  }
  function pushC(arr, c, a) { arr.push(c.r, c.g, c.b, a == null ? 1 : a); }

  W_.build = function (L, scene, opts) {
    W_.dispose();
    W_.level = L; W_.kitOn = false; W_.blobs = []; W_.occ = []; W_.flowers = new Map();
    const kitOn = !!(G.kit && G.kit.ready);
    const B = kitOn ? G.lookBiome(L.biome) : L.biome, rng = G.makeRng(L.floor * 977 + 13);
    const mk = (m) => { W_.meshes.push(m); return m; };
    if (L.astral) {
      W_.barrierMat = W_.runeMat = null;
      W_.shadowCasters = [];
      if (!G.TEST) G.astral.build(scene,L,mk,opts?.low);
      return L;
    }
    const kitSide = kitOn && !L.camp;
    const cFloor = kitSide ? tinted(G.hex(B.wall), 0.92) : G.hex(B.floor), cFloor2 = kitSide ? tinted(G.hex(B.wall), 0.82) : G.hex(B.floor2), cBridge = G.hex(B.bridge), cWall = G.hex(B.wall), cWallTop = G.hex(B.wallTop);
    const cRock = G.hex(B.rock), cAccent = G.hex(B.accent), cCrystal = G.hex(B.crystal);

    const matStd = (name, spec) => {
      const m = new BABYLON.StandardMaterial(name, scene);
      m.diffuseColor = BABYLON.Color3.White(); m.specularColor = new BABYLON.Color3(spec, spec, spec); m.specularPower = 32;
      W_.meshes.push(m); return m;
    };
    const floorMat = matStd('floorM', 0.06), wallMat = matStd('wallM', 0.05), rockMat = matStd('rockM', 0.02), bridgeMat = matStd('bridgeM', 0.08);
    rockMat.emissiveColor = tinted(G.hex(B.rock), 0.45);
    const capMat = matStd('capM', 0.04), decoMat = matStd('decoM', 0.05);
    const tx = (m, kind, sz) => { const t = G.tex && G.tex.get(scene, kind, sz); if (t) m.diffuseTexture = t; };
    tx(floorMat, B.floorTex || 'stone'); tx(wallMat, 'brick'); tx(bridgeMat, 'plank', 256); tx(rockMat, 'noise', 256); tx(capMat, B.capTex || 'grass', 256);
    const lowQ = opts && opts.low, fancy = !G.TEST && !lowQ;
    const ink = G.hex('#3a2a2a');
    const inkQ = [];
    const outline = (m, w, box) => { if (fancy) inkQ.push([m, w || 0.04, box]); };
    const cCap = G.hex(B.cap || B.wallTop);
    const crystalMat = new BABYLON.StandardMaterial('crystM', scene);
    crystalMat.diffuseColor = tinted(cCrystal, 0.4); crystalMat.emissiveColor = tinted(cCrystal, 0.9); crystalMat.specularColor = new BABYLON.Color3(1, 1, 1); crystalMat.specularPower = 64;
    crystalMat.metadata = { glow: true }; W_.meshes.push(crystalMat);
    const glowMat = new BABYLON.StandardMaterial('lampM', scene);
    glowMat.disableLighting = true; glowMat.emissiveColor = tinted(cAccent, 1.1); glowMat.diffuseColor = BABYLON.Color3.Black();
    glowMat.metadata = { glow: true }; W_.meshes.push(glowMat);

    // floor slabs
    const floorBox = mk(BABYLON.MeshBuilder.CreateBox('floorTiles', { width: T, height: 2.2, depth: T }, scene));
    floorBox.material = floorMat; floorBox.receiveShadows = true; floorBox.isPickable = false;
    const wallBox = mk(BABYLON.MeshBuilder.CreateBox('wallTiles', { width: T, height: 1, depth: T }, scene));
    wallBox.material = wallMat; wallBox.receiveShadows = true; wallBox.isPickable = false; outline(wallBox, 0.05, true);
    const capBox = mk(BABYLON.MeshBuilder.CreateBox('wallCaps', { width: T, height: 1, depth: T }, scene));
    capBox.material = capMat; capBox.receiveShadows = true; capBox.isPickable = false; outline(capBox, 0.05, true);
    const bridgeBox = mk(BABYLON.MeshBuilder.CreateBox('bridgeTiles', { width: T, height: 0.5, depth: T }, scene));
    bridgeBox.material = bridgeMat; bridgeBox.receiveShadows = true; bridgeBox.isPickable = false;
    const rockCone = mk(BABYLON.MeshBuilder.CreateCylinder('rocks', { diameterTop: T * 1.25, diameterBottom: 0.25, height: 1, tessellation: 6 }, scene));
    rockCone.material = rockMat; rockCone.isPickable = false;
    const crystal = mk(BABYLON.MeshBuilder.CreateCylinder('crystals', { diameterTop: 0, diameterBottom: 0.7, height: 1, tessellation: 5 }, scene));
    crystal.material = crystalMat; crystal.isPickable = false;

    const fM = [], fC = [], wM = [], wC = [], bM = [], bC = [], rM = [], rC = [], cM = [], cC = [], kM = [], kC = [];
    const treeSpots = [];
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      const i = y * L.W + x, t = L.tiles[i];
      if (t === VOID) continue;
      const wx = W_.toWorld(x), wz = W_.toWorld(y);
      const n = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const nv = Math.abs(n);
      if (t === BRIDGE) {
        const plank = (L.W > 0 && ((x + y) & 1)) ? 1 : 0.86;
        pushM(bM, 1, 1, 0.94, 0, wx, -0.25 - nv * 0.04, wz); pushC(bC, tinted(cBridge, plank * (0.9 + nv * 0.2)));
      } else {
        // soft, low-contrast colour drift (no checkerboard, no seams between slabs)
        const sn = 0.5 + 0.25 * Math.sin(x * 0.37 + y * 0.21) + 0.17 * Math.sin(x * 0.13 - y * 0.41 + 1.7) + 0.08 * (nv - 0.5);
        const col = G.mixColor(cFloor, cFloor2, G.clamp(sn, 0, 1) * 0.75);
        const sunk = L.sunk && L.sunk.has(L.roomId[i]) ? L.sunkDepth || 0.6 : 0; // flooded rooms (沉钟水城): the paving lies under the water
        pushM(fM, 1, 1, 1, 0, wx, -1.1 - sunk, wz); pushC(fC, tinted(col, (0.97 + nv * 0.05) * (sunk ? 0.6 : 1)));
        if (t === WALL) {
          const h = L.wallH[i] || 2;
          if (L.crystal[i]) {
            for (let k = 0; k < 3; k++) {
              const s = (0.6 + k * 0.25) * (L.camp ? 1 : 1.1);
              pushM(cM, s, h * (0.5 + k * 0.3), s, k * 2.1 + nv, wx + Math.cos(k * 2.1) * 0.35, h * (0.5 + k * 0.3) / 2, wz + Math.sin(k * 2.1) * 0.35);
              pushC(cC, BABYLON.Color3.White());
            }
            pushM(wM, 0.9, 0.4, 0.9, 0, wx, 0.2, wz); pushC(wC, cWall);
          } else {
            // stack of brick blocks (so the brick texture is never stretched), lighter towards the top
            // (with the kit, one plain core block: the brick panels go on its open faces in buildKit)
            const n = kitSide ? 0 : Math.ceil(h - 0.05);
            if (kitSide) { pushM(wM, 0.96, h, 0.96, 0, wx, h / 2, wz); pushC(wC, tinted(cWall, 0.9)); }
            for (let k = 0; k < n; k++) {
              const sh = Math.min(1, h - k), jit = ((x * 7 + y * 13 + k * 5) % 5) / 5;
              const shade = 0.78 + 0.22 * Math.min(1, (k + 1) / Math.max(1, n)) + jit * 0.06;
              pushM(wM, 0.98 - (k & 1) * 0.02, sh, 0.98 - (k & 1) * 0.02, 0, wx, k + sh / 2, wz);
              pushC(wC, tinted(G.mixColor(cWall, cWallTop, Math.min(1, k / 4) * 0.8 + nv * 0.2), shade));
            }
            // a soft grassy / snowy / lilac cap with a little overhang
            const capH = 0.22 + nv * 0.08;
            pushM(kM, 1.06, capH, 1.06, 0, wx, h + capH / 2 - 0.03, wz); pushC(kC, tinted(cCap, 0.92 + nv * 0.14));
            treeSpots.push({ x: wx, z: wz, h, nv });
          }
        }
        // hanging rocks under island edges
        let edge = false;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (W_.tile(L, x + dx, y + dy) === VOID) edge = true;
        if (edge || nv > 0.93) {
          const h = 2 + nv * 6 + (edge ? 1 : 0);
          pushM(rM, 0.9 + nv * 0.3, h, 0.9 + nv * 0.3, nv * 6, wx, -2.2 - h / 2 + 0.05, wz); pushC(rC, tinted(cRock, 0.8 + nv * 0.4));
        }
      }
    }
    // soft moss / snow / lilac patches over the paving, following a smooth noise field so rooms look overgrown, not tiled
    const patch = mk(BABYLON.MeshBuilder.CreateCylinder('patches', { diameter: 1, height: 0.05, tessellation: 12 }, scene));
    patch.material = capMat; patch.isPickable = false; patch.receiveShadows = true;
    const paM = [], paC = [], s1 = L.floor * 1.7, s2 = L.floor * 2.9;
    if (!L.camp && !L.souls) for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      const i = y * L.W + x;
      if (L.tiles[i] !== FLOOR) continue;
      const f = Math.sin(x * 0.33 + s1) * Math.cos(y * 0.29 + s2) + 0.6 * Math.sin((x - y) * 0.21 + s2) + 0.35 * Math.sin(x * 0.9 + y * 0.7);
      if (f < (kitOn ? 1.0 : 0.65)) continue;
      const h1 = Math.abs(Math.sin(x * 91.3 + y * 47.1)), h2 = Math.abs(Math.sin(x * 13.7 + y * 71.9));
      const n = f > 1.05 ? 3 : f > 0.8 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const d = (1.0 + (k ? h2 : h1) * 1.2 + (f - 0.65) * 1.2) * (kitOn ? 0.6 : 1);
        pushM(paM, d, 1 + k * 0.3, d * (0.8 + h2 * 0.35), h1 * 6, W_.toWorld(x) + (h1 - 0.5) * 1.2 * (k ? -1 : 1), (kitOn ? 0.045 : 0.02) + k * 0.012, W_.toWorld(y) + (h2 - 0.5) * 1.2);
        pushC(paC, tinted(cCap, 0.82 + h2 * 0.18 + k * 0.05));
      }
    }
    setThin(patch, new Float32Array(paM), new Float32Array(paC));
    // bridge rails: pillars under bridges for structure
    setThin(floorBox, new Float32Array(fM), new Float32Array(fC));
    setThin(wallBox, new Float32Array(wM), new Float32Array(wC));
    setThin(bridgeBox, new Float32Array(bM), new Float32Array(bC));
    setThin(rockCone, new Float32Array(rM), new Float32Array(rC));
    setThin(crystal, new Float32Array(cM), new Float32Array(cC));
    setThin(capBox, new Float32Array(kM), new Float32Array(kC));
    W_.shadowCasters = [wallBox, crystal, capBox];
    buildDecor(L, scene, B, rng, { mk, decoMat, capMat, glowMat, outline, treeSpots, lowQ, fancy, kitOn });

    // decor: posts with lamps, rubble
    const post = mk(BABYLON.MeshBuilder.CreateCylinder('posts', { diameter: 0.22, height: 1.4, tessellation: 6 }, scene));
    post.material = wallMat; post.isPickable = false;
    const lamp = mk(BABYLON.MeshBuilder.CreateSphere('lamps', { diameter: 0.34, segments: 6 }, scene));
    lamp.material = glowMat; lamp.isPickable = false;
    const rub = mk(BABYLON.MeshBuilder.CreatePolyhedron('rubble', { type: 1, size: 0.5 }, scene));
    rub.material = wallMat; rub.isPickable = false;
    const pM = [], pC = [], lM = [], lC = [], ruM = [], ruC = [];
    for (const d of L.decor) {
      if (kitOn) continue; // the kit draws posts, rubble and props itself
      if (d.type === 'post') {
        pushM(pM, 1, 1, 1, 0, d.x, 0.7, d.z); pushC(pC, cWallTop);
        if (d.lamp) { pushM(lM, 1, 1, 1, 0, d.x, 1.55, d.z); pushC(lC, BABYLON.Color3.White()); }
      } else if (d.type === 'rubble') {
        pushM(ruM, d.s, d.s * 0.6, d.s, d.r, d.x, d.s * 0.2, d.z); pushC(ruC, tinted(cWall, 1.3));
      }
    }
    // edge props (thin instances, one mesh per part)
    const woodMat = matStd('propWoodM', 0.04); tx(woodMat, 'plank', 256);
    const clayMat = matStd('propClayM', 0.12), stoneMat = matStd('propStoneM', 0.03); tx(stoneMat, 'noise', 256);
    const cWood = G.hex('#b57f4c'), cBand = G.hex('#5a3a2a'), cClay = G.mixColor(G.hex(B.accent), G.hex('#fff4e6'), 0.35), cStone = G.mixColor(cWallTop, G.hex('#d8d0c4'), 0.5);
    const crateM = mk(BABYLON.MeshBuilder.CreateBox('crates', { size: 0.72 }, scene)); crateM.material = woodMat; crateM.isPickable = false; outline(crateM, 0.03, true);
    const barrelM = mk(BABYLON.MeshBuilder.CreateCylinder('barrels', { diameterTop: 0.56, diameterBottom: 0.56, height: 0.82, tessellation: 12 }, scene)); barrelM.material = woodMat; barrelM.isPickable = false; outline(barrelM, 0.03);
    const bandM = mk(BABYLON.MeshBuilder.CreateTorus('barrelBands', { diameter: 0.6, thickness: 0.05, tessellation: 14 }, scene)); bandM.material = wallMat; bandM.isPickable = false;
    const vaseShape = [[0, 0], [0.2, 0.02], [0.3, 0.16], [0.32, 0.3], [0.24, 0.46], [0.13, 0.54], [0.12, 0.62], [0.17, 0.66], [0, 0.66]].map(([a, b]) => new BABYLON.Vector3(a, b, 0));
    const potM = mk(BABYLON.MeshBuilder.CreateLathe('pots', { shape: vaseShape, tessellation: 14 }, scene)); potM.material = clayMat; potM.isPickable = false; outline(potM, 0.025);
    const potBand = mk(BABYLON.MeshBuilder.CreateTorus('potBands', { diameter: 0.66, thickness: 0.05, tessellation: 14 }, scene)); potBand.material = clayMat; potBand.isPickable = false;
    const lbaseM = mk(BABYLON.MeshBuilder.CreateCylinder('lanternBase', { diameterTop: 0.34, diameterBottom: 0.5, height: 0.7, tessellation: 6 }, scene)); lbaseM.material = stoneMat; lbaseM.isPickable = false; outline(lbaseM, 0.03);
    const lboxM = mk(BABYLON.MeshBuilder.CreateBox('lanternBox', { width: 0.5, height: 0.4, depth: 0.5 }, scene)); lboxM.material = stoneMat; lboxM.isPickable = false; outline(lboxM, 0.03, true);
    const lglowM = mk(BABYLON.MeshBuilder.CreateBox('lanternGlow', { width: 0.52, height: 0.22, depth: 0.3 }, scene)); lglowM.material = glowMat; lglowM.isPickable = false;
    const lroofM = mk(BABYLON.MeshBuilder.CreateCylinder('lanternRoof', { diameterTop: 0.08, diameterBottom: 0.86, height: 0.3, tessellation: 4 }, scene)); lroofM.material = stoneMat; lroofM.isPickable = false; outline(lroofM, 0.03);
    const P_ = { cr: [[], []], ba: [[], []], bb: [[], []], po: [[], []], pb: [[], []], lb: [[], []], lx: [[], []], lg: [[], []], lr: [[], []] };
    const put = (k, sx, sy, sz, ry, x, y, z, c) => { pushM(P_[k][0], sx, sy, sz, ry, x, y, z); pushC(P_[k][1], c); };
    for (const d of L.decor) {
      if (d.type !== 'prop' || kitOn) continue;
      const s = d.s, j = ((d.x * 13.1 + d.z * 7.7) % 1 + 1) % 1;
      if (d.kind === 'crate') {
        put('cr', s, s, s, d.r, d.x, 0.36 * s, d.z, tinted(cWood, 0.85 + j * 0.25));
        if (d.stack) put('cr', s * 0.7, s * 0.7, s * 0.7, d.r + 0.5, d.x + 0.05, 0.72 * s + 0.25 * s, d.z - 0.04, tinted(cWood, 0.95 + j * 0.2));
      } else if (d.kind === 'barrel') {
        put('ba', s, s, s, d.r, d.x, 0.41 * s, d.z, tinted(cWood, 0.8 + j * 0.2));
        for (const h of [0.14, 0.68]) put('bb', s, s, s, 0, d.x, h * s, d.z, cBand);
      } else if (d.kind === 'pot') {
        const ps = s * (0.8 + j * 0.5);
        put('po', ps, ps, ps, d.r, d.x, 0, d.z, tinted(cClay, 0.85 + j * 0.3));
        put('pb', ps * 0.98, ps, ps * 0.98, 0, d.x, 0.3 * ps, d.z, tinted(cClay, 0.6));
      } else if (d.kind === 'lantern') {
        put('lb', s, s, s, 0, d.x, 0.35 * s, d.z, cStone);
        put('lx', s, s, s, d.r, d.x, 0.9 * s, d.z, cStone);
        put('lg', s, s, s, d.r, d.x, 0.9 * s, d.z, BABYLON.Color3.White());
        put('lr', s, s, s, d.r + Math.PI / 4, d.x, 1.25 * s, d.z, tinted(cStone, 0.85));
      }
    }
    const setP = (m, k) => { if (P_[k][0].length) setThin(m, new Float32Array(P_[k][0]), new Float32Array(P_[k][1])); else m.setEnabled(false); };
    setP(crateM, 'cr'); setP(barrelM, 'ba'); setP(bandM, 'bb'); setP(potM, 'po'); setP(potBand, 'pb'); setP(lbaseM, 'lb'); setP(lboxM, 'lx'); setP(lglowM, 'lg'); setP(lroofM, 'lr');
    W_.shadowCasters.push(crateM, barrelM, potM, lbaseM, lboxM);
    setThin(post, new Float32Array(pM), new Float32Array(pC));
    setThin(lamp, new Float32Array(lM), new Float32Array(lC));
    setThin(rub, new Float32Array(ruM), new Float32Array(ruC));

    // rune circle at the centre of special rooms + door barriers
    const barrierMat = new BABYLON.StandardMaterial('barrierM', scene);
    barrierMat.metadata = { glow: true }; barrierMat.disableLighting = true; barrierMat.emissiveColor = tinted(cAccent, 1); barrierMat.alpha = 0.55; barrierMat.backFaceCulling = false;
    barrierMat.diffuseColor = BABYLON.Color3.Black();
    W_.meshes.push(barrierMat);
    const runeMat = new BABYLON.StandardMaterial('runeM', scene);
    runeMat.metadata = { glow: true }; runeMat.disableLighting = true; runeMat.emissiveColor = tinted(cAccent, 0.55); runeMat.diffuseColor = BABYLON.Color3.Black();
    W_.meshes.push(runeMat);
    for (const r of L.rooms) {
      r.barriers = [];
      for (const d of r.doors || []) {
        const x = d.i % L.W, y = (d.i / L.W) | 0;
        const b = mk(BABYLON.MeshBuilder.CreateBox('bar', { width: d.dir < 2 ? 0.16 : T, height: 2.4, depth: d.dir < 2 ? T : 0.16 }, scene));
        b.position.set(W_.toWorld(x), 1.2, W_.toWorld(y));
        b.material = barrierMat; b.isPickable = false; b.setEnabled(false);
        r.barriers.push(b);
      }
      if (r.type !== 'combat' && r.type !== 'start' && r.type !== 'souls' && r.type !== 'bonfire' && !(L.souls && r.type === 'boss')) {
        const rad = r.type === 'boss' ? 9 : 3.2;
        const ring = mk(BABYLON.MeshBuilder.CreateTorus('rune', { diameter: rad * 2, thickness: 0.12, tessellation: 64 }, scene));
        ring.position.set(W_.toWorld(r.cx), 0.03, W_.toWorld(r.cy)); ring.scaling.y = 0.05; ring.material = runeMat; ring.isPickable = false;
        if (r.type === 'boss') {
          const ring2 = mk(BABYLON.MeshBuilder.CreateTorus('rune2', { diameter: rad * 1.3, thickness: 0.08, tessellation: 64 }, scene));
          ring2.position.copyFrom(ring.position); ring2.scaling.y = 0.05; ring2.material = runeMat; ring2.isPickable = false;
        }
      }
    }
    W_.barrierMat = barrierMat; W_.runeMat = runeMat;

    // sky dome with a vertical gradient (vertex colours)
    const sky = mk(BABYLON.MeshBuilder.CreateSphere('sky', { diameter: 900, segments: 16, sideOrientation: BABYLON.Mesh.BACKSIDE }, scene));
    const top = G.hex(B.skyTop), bot = G.hex(B.skyBottom);
    const pos = sky.getVerticesData(BABYLON.VertexBuffer.PositionKind);
    const cols = [];
    for (let k = 0; k < pos.length; k += 3) {
      const t = G.clamp((pos[k + 1] / 450 + 0.35) / 1.0, 0, 1);
      const c = G.mixColor(bot, top, Math.pow(t, 0.7));
      cols.push(c.r, c.g, c.b, 1);
    }
    sky.setVerticesData(BABYLON.VertexBuffer.ColorKind, cols);
    const skyMat = new BABYLON.StandardMaterial('skyM', scene);
    skyMat.disableLighting = true; skyMat.emissiveColor = BABYLON.Color3.White(); skyMat.diffuseColor = BABYLON.Color3.Black(); skyMat.fogEnabled = false; skyMat.backFaceCulling = false;
    sky.material = skyMat; sky.infiniteDistance = true; sky.isPickable = false; sky.applyFog = false;
    W_.meshes.push(skyMat);

    if (!G.TEST && G.vista) G.vista.build(scene, L, B, sky, mk, lowQ);

    // distant floating islands: rocky cones with grassy/snowy tops, some with trees
    const far = mk(BABYLON.MeshBuilder.CreateCylinder('farRocks', { diameterTop: 2, diameterBottom: 0.3, height: 1, tessellation: 7 }, scene));
    far.material = rockMat; far.isPickable = false;
    const farTop = mk(BABYLON.MeshBuilder.CreateCylinder('farTops', { diameter: 2.15, height: 1, tessellation: 7 }, scene));
    farTop.material = capMat; farTop.isPickable = false;
    const faM = [], faC = [], ftM = [], ftC = [];
    const cx = L.W * T / 2, cz = L.H * T / 2, R0 = Math.max(L.W, L.H) * T * 0.62;
    W_.farIslands = [];
    for (let k = 0; k < (L.souls ? 0 : lowQ ? 22 : 44); k++) {
      const a = rng.range(0, Math.PI * 2), d = R0 + rng.range(12, 140);
      const s = rng.range(3, 13), y = rng.range(-50, 6);
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      pushM(faM, s, s * rng.range(1.2, 2.4), s, rng.range(0, 6), x, y - s * 0.9, z);
      pushC(faC, tinted(cRock, rng.range(0.8, 1.3)));
      pushM(ftM, s, s * 0.14, s, rng.range(0, 6), x, y - s * 0.9 + s * 0.6, z);
      pushC(ftC, tinted(cCap, rng.range(0.85, 1.1)));
      W_.farIslands.push({ x, y: y - s * 0.9 + s * 0.67, z, s });
    }
    setThin(far, new Float32Array(faM), new Float32Array(faC));
    setThin(farTop, new Float32Array(ftM), new Float32Array(ftC));
    buildFarTrees(scene, B, rng, mk, decoMat);
    if (kitOn) buildKit(L, scene, B, G.makeRng(L.floor * 3571 + 7), { mk, glowMat, lowQ });
    // ink outlines once every thin-instance buffer is final
    for (const [m, w, box] of inkQ) {
      if (!m.isEnabled() || m.isDisposed()) continue;
      const h = G.inkHull(m, '#3a2a2a', w, box ? 'scale' : null);
      if (h) { h.receiveShadows = false; W_.meshes.push(h); }
    }
    // soft contact shadows under props, posts and trees
    if (G.polish && !lowQ) {
      const R = { crate: 0.75, barrel: 0.6, pot: 0.42, lantern: 0.4 };
      for (const d of L.decor) {
        if (d.type === 'prop') W_.blobs.push([d.x, 0, d.z, (R[d.kind] || 0.5) * (d.s || 1), 0.4]);
        else if (d.type === 'post') W_.blobs.push([d.x, 0, d.z, 0.62, 0.42]);
      }
      G.polish.staticBlobs(scene, W_.blobs, mk);
    }
    return L;
  };


  // ---------------- pastel kit: tiled floors, brick panels, torches, banners and props from js/assets.js ----------------
  function buildKit(L, scene, B, rng, o) {
    const K = G.kit, mat = K.material(scene, B.look || 'ash'), floorMat = K.material(scene, (B.look || 'ash') + '_floor');
    const bufs = {}, cols = {};
    // tall props the third-person camera can get stuck behind: remembered so souls.js can fade them out of the way
    const OCC = /^(barrier|torch_lit|column|crates_stacked|barrel_large|box_large|keg|barrel_small_stack|trunk_medium_A|table_small_decorated_A|banner_)/;
    const occ = [];
    const add = (name, sx, sy, sz, ry, x, y, z, c) => {
      (bufs[name] = bufs[name] || []);
      if (OCC.test(name)) occ.push({ name, i: bufs[name].length / 16, x, y, z, sx, sy, sz });
      pushM(bufs[name], sx, sy, sz, ry, x, y, z);
      if (c) { (cols[name] = cols[name] || []); pushC(cols[name], c); }
    };
    const addU = (name, s, ry, x, y, z) => add(name, s, s, s, ry, x, y, z);
    const lamps = [];
    const quarter = () => Math.floor(rng() * 4) * Math.PI / 2;
    const camp = !!L.camp, DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const banners = ['banner_patternA_red', 'banner_thin_white', 'banner_shield_blue'];
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      const i = y * L.W + x, t = L.tiles[i];
      if (t === VOID) continue;
      const wx = W_.toWorld(x), wz = W_.toWorld(y);
      if (t === FLOOR && L.sunk && L.sunk.has(L.roomId[i])) continue; // flooded rooms: the paving is under the water
      if (t === FLOOR && !camp) {
        let edgeVoid = false, nearWall = false;
        for (const [dx, dy] of DIRS) { const n = W_.tile(L, x + dx, y + dy); if (n === VOID) edgeVoid = true; if (n === WALL) nearWall = true; }
        const r = rng();
        const name = r < 0.03 ? 'floor_tile_large_rocks' : 'floor_tile_large';
        // soft, slow variation in the paving so a big room doesn't read as one flat sheet
        const v = 0.95 + 0.04 * Math.sin(x * 0.31 + L.floor) * Math.cos(y * 0.27 - L.floor) + rng.range(-0.012, 0.012);
        add(name, 0.5, 0.5, 0.5, quarter(), wx, 0, wz, new BABYLON.Color3(v, v * (0.985 + 0.015 * Math.sin(x * 0.2 + y * 0.3)), v));
        // a low stone railing along stretches of the island edge (never in front of a door)
        const room0 = L.rooms[L.roomId[i]];
        if (edgeVoid && room0 && !nearDoor(L, room0, x, y, 2) && Math.sin(x * 0.61 + y * 0.47 + L.floor * 1.3) + 0.4 * Math.sin(x * 1.7 - y * 1.1) > 0.15) {
          for (const [dx, dy] of DIRS) if (W_.tile(L, x + dx, y + dy) === VOID) add('barrier', 0.5, 0.62, 0.5, Math.atan2(dx, dy), wx + dx * 0.86, 0, wz + dy * 0.86);
        }
        // a little clutter against the walls, away from doors
        const room = L.rooms[L.roomId[i]];
        if (nearWall && room && !nearDoor(L, room, x, y, 2) && rng() < 0.08) {
          let ox = 0, oz = 0;
          for (const [dx, dy] of DIRS) if (W_.tile(L, x + dx, y + dy) === WALL) { ox += dx; oz += dy; }
          const px = wx + ox * 0.55 + rng.range(-0.4, 0.4), pz = wz + oz * 0.55 + rng.range(-0.4, 0.4);
          const pick = rng.pick([['candle_melted', 0.7], ['candle_lit', 0.6], ['coin_stack_small', 0.6], ['bottle_A_green', 0.7], ['bottle_B_brown', 0.7], ['plate_stack', 0.55]]);
          addU(pick[0], pick[1], rng.range(0, 6.28), px, 0.02, pz);
          if (pick[0] === 'candle_lit') lamps.push([px, 0.68, pz, 0.35]);
        }
      } else if (t === BRIDGE) {
        const across = W_.tile(L, x - 1, y) === BRIDGE || W_.tile(L, x + 1, y) === BRIDGE;
        add('floor_wood_large', 0.5, 0.5, 0.5, across ? 0 : Math.PI / 2, wx, 0, wz);
      } else if (t === WALL && !L.crystal[i] && !camp) {
        const h = L.wallH[i] || 2;
        const segs = Math.max(1, Math.round(h / 2)), sy = h / (4 * segs);
        for (const [dx, dy] of DIRS) {
          const nx = x + dx, ny = y + dy, nt = W_.tile(L, nx, ny);
          if (nt === WALL) { const ni = ny * L.W + nx; if (!L.crystal[ni] && (L.wallH[ni] || 2) > h - 0.4) continue; }
          const ry = Math.atan2(dx, dy), cx = wx + dx * 0.75, cz = wz + dy * 0.75;
          const r = rng();
          const first = r < 0.12 ? 'wall_cracked' : (r < 0.2 && h > 2.4) ? 'wall_window_closed' : (r < 0.26 && h > 2.4) ? 'wall_arched' : (r < 0.34 && h < 2) ? 'wall_broken' : 'wall';
          for (let k = 0; k < segs; k++) add(k ? 'wall' : first, 0.497, sy, 0.5, ry, cx, k * h / segs, cz);
          if (nt !== FLOOR) continue;
          const d = rng();
          if (h >= 1.7 && d < 0.11) {
            const ty = Math.min(h - 0.7, 1.3);
            addU('torch_mounted', 0.68, ry, wx + dx * 1.0, ty, wz + dy * 1.0);
            lamps.push([wx + dx * 1.3, ty + 0.44, wz + dy * 1.3, 0.55]);
          } else if (h >= 2.6 && d < 0.19) {
            addU(rng.pick(banners), 0.5, ry, cx, h - 0.3 - 1.87, cz);
          }
        }
      }
    }
    // props, posts and rubble placed by the generator
    for (const d of L.decor) {
      if (d.type === 'prop') {
        const s = d.s, r = rng();
        if (d.kind === 'crate') {
          if (d.stack) addU('crates_stacked', s * 0.45, d.r, d.x, 0, d.z);
          else addU(r < 0.25 ? 'box_small_decorated' : 'box_large', s * 0.55, d.r, d.x, 0, d.z);
        } else if (d.kind === 'barrel') {
          if (r < 0.5) addU('barrel_large', s * 0.42, d.r, d.x, 0, d.z);
          else if (r < 0.75) addU('barrel_small_stack', s * 0.5, d.r, d.x, 0, d.z);
          else addU('keg', s * 0.4, d.r, d.x, 0, d.z);
        } else if (d.kind === 'pot') {
          const p = rng.pick([['candle_triple', 0.75], ['bottle_A_green', 0.75], ['bottle_B_brown', 0.75], ['plate_stack', 0.6], ['coin_stack_small', 0.7], ['trunk_medium_A', 0.75], ['stool', 0.8], ['box_small', 0.55], ['table_small_decorated_A', 0.6]]);
          addU(p[0], p[1] * s, d.r, d.x, 0, d.z);
        } else if (d.kind === 'lantern') {
          addU('torch_lit', s, d.r, d.x, 0.4 * s, d.z);
          lamps.push([d.x, 0.4 * s + 0.62 * s, d.z, 0.7]);
        }
      } else if (d.type === 'post') {
        if (d.lamp) { addU('torch_lit', 1.25, 0, d.x, 0.5, d.z); lamps.push([d.x, 1.3, d.z, 0.8]); }
        else addU('column', 0.9, 0, d.x, 0, d.z);
      } else if (d.type === 'rubble') {
        addU('rubble_half', d.s * 0.16, d.r, d.x + 0.3 * d.s, 0, d.z);
      }
    }
    for (const name in bufs) {
      const m = K.clone(name, /^floor_tile/.test(name) ? floorMat : mat); if (!m) continue;
      o.mk(m);
      setThin(m, new Float32Array(bufs[name]), cols[name] ? new Float32Array(cols[name]) : null);
      if (!/^floor/.test(name)) W_.shadowCasters.push(m);
      for (const e of occ) if (e.name === name) e.mesh = m;
    }
    // size of each remembered prop from its model's bounds
    W_.occ = [];
    for (const e of occ) {
      if (!e.mesh) continue;
      const bb = e.mesh.getBoundingInfo ? K.tmpl[e.name].getBoundingInfo().boundingBox : null;
      const ext = bb ? Math.max(Math.abs(bb.minimum.x), Math.abs(bb.maximum.x), Math.abs(bb.minimum.z), Math.abs(bb.maximum.z)) : 1;
      e.r = Math.max(0.3, ext * e.sx); e.h = e.y + (bb ? bb.maximum.y * e.sy : 1.5);
      W_.occ.push(e);
    }
    // little warm flames (they glow and catch the bloom)
    if (lamps.length) {
      const fl = o.mk(BABYLON.MeshBuilder.CreateSphere('kitFlames', { diameter: 0.3, segments: 6 }, scene));
      fl.material = o.glowMat; fl.isPickable = false;
      const fM = [], fC = [];
      for (const [x, y, z, s] of lamps) { pushM(fM, s, s * 1.3, s, 0, x, y, z); pushC(fC, BABYLON.Color3.White()); }
      setThin(fl, new Float32Array(fM), new Float32Array(fC));
    }
    W_.kitOn = true;
  }

  // ---------------- storybook decor: grass, flowers, mushrooms, trees and bushes ----------------
  function mergeParts(name, parts, scene) {
    const m = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, false);
    m.name = name; return m;
  }
  function buildDecor(L, scene, B, rng, o) {
    const { mk, decoMat, outline, treeSpots, lowQ, kitOn } = o;
    const tuftCols = (B.tuft || ['#9ad870']).map(G.hex), flowerCols = (B.flowers || ['#ff8fae']).map(G.hex);
    // meshes (one draw call each, thin instances)
    // A single instanced clump. Curved, tapered leaves are rooted below
    // the floor, with upward normals to keep both sides soft in moonlight.
    const leaves = new BABYLON.VertexData();
    const pos = [], norm = [], idx = [];
    for (let k=0; k<9; k++) {
      const a = k*2.4, x = Math.cos(a), z = Math.sin(a);
      const height = .22+.16*((k*7)%9)/8, bend = .06+.15*(k%4)/3;
      const base = pos.length/3;
      for (let j=0; j<4; j++) {
        const t = j/3, r = .034+bend*t*t, w = .036*(1-t*t);
        for (const side of [-1,1]) {
          pos.push(x*r-z*w*side, -.045+height*t, z*r+x*w*side);
          norm.push(x*.46,.887,z*.46);
        }
        const i = base+2*j;
        if (j>0) idx.push(i-2,i-1,i);
        if (j>0 && j<3) idx.push(i,i-1,i+1);
      }
    }
    leaves.positions=pos; leaves.normals=norm; leaves.indices=idx;
    // grass and flowers have their own material so they can sway in the wind and part around Bubu
    const grassMat = decoMat.clone('grassM'); W_.meshes.push(grassMat);
    if (G.polish) G.polish.windify(grassMat);
    grassMat.backFaceCulling = false;
    const tuft = mk(new BABYLON.Mesh('tufts',scene));
    leaves.applyToMesh(tuft);
    tuft.material = grassMat; tuft.isPickable = false;
    const petals = [];
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * Math.PI * 2;
      const p = BABYLON.MeshBuilder.CreateSphere('petal', { diameter: 0.13, segments: 4 }, scene);
      p.position.set(Math.cos(a) * 0.075, 0.32, Math.sin(a) * 0.075); p.scaling.y = 0.45; petals.push(p);
    }
    const head = mk(mergeParts('flowerHeads', petals, scene)); head.material = grassMat; head.isPickable = false;
    const centreMat = new BABYLON.StandardMaterial('flowerCentreM', scene);
    centreMat.diffuseColor = G.hex('#ffd36b'); centreMat.emissiveColor = G.hex('#5a3a08'); W_.meshes.push(centreMat);
    if (G.polish) G.polish.windify(centreMat);
    // centres and stems are moved up in their own geometry, so every instance stands at y 0 and sways from its foot
    const centre = mk(BABYLON.MeshBuilder.CreateSphere('flowerCentres', { diameter: 0.08, segments: 4 }, scene)); centre.material = centreMat; centre.isPickable = false;
    centre.bakeTransformIntoVertices(BABYLON.Matrix.Compose(new BABYLON.Vector3(1, 0.6, 1), BABYLON.Quaternion.Identity(), new BABYLON.Vector3(0, 0.33, 0)));
    const stem = mk(BABYLON.MeshBuilder.CreateCylinder('stems', { diameter: 0.025, height: 0.32, tessellation: 4 }, scene)); stem.material = grassMat; stem.isPickable = false;
    stem.bakeTransformIntoVertices(BABYLON.Matrix.Translation(0, 0.16, 0));
    const mushCap = mk(BABYLON.MeshBuilder.CreateSphere('mushCaps', { diameter: 0.4, segments: 8, slice: 0.5 }, scene)); mushCap.material = decoMat; mushCap.isPickable = false; outline(mushCap, 0.02);
    const mushStem = mk(BABYLON.MeshBuilder.CreateCylinder('mushStems', { diameterTop: 0.1, diameterBottom: 0.15, height: 0.22, tessellation: 7 }, scene)); mushStem.material = decoMat; mushStem.isPickable = false;
    if (L.souls) {
      // Use the same root space for both halves so the cap follows its stem.
      mushCap.bakeTransformIntoVertices(BABYLON.Matrix.Scaling(1,.8,1));
      mushCap.bakeTransformIntoVertices(BABYLON.Matrix.Translation(0,.2,0));
      mushStem.bakeTransformIntoVertices(BABYLON.Matrix.Translation(0,.11,0));
      mushCap.material = mushStem.material = grassMat;
    }
    const dotMat = new BABYLON.StandardMaterial('mushDotM', scene); dotMat.diffuseColor = BABYLON.Color3.White(); dotMat.emissiveColor = new BABYLON.Color3(0.3, 0.3, 0.3); W_.meshes.push(dotMat);
    const pebble = mk(BABYLON.MeshBuilder.CreateSphere('pebbles', { diameter: 0.3, segments: 5 }, scene)); pebble.material = decoMat; pebble.isPickable = false;

    const tM = [], tC = [], hM = [], hC = [], cM = [], sM = [], sC = [], mcM = [], mcC = [], msM = [], msC = [], pbM = [], pbC = [];
    const stemCol = G.hex(B.id === 'frost' ? '#7aa0b8' : B.id === 'void' ? '#6a5aa0' : '#5a9a48');
    const mushCol = G.hex(B.mush || '#ff6a5a'), white = G.hex('#fff6ea');
    // Keep decorative placement independent of loot, collision and encounters.
    const moss = G.makeRng(7513);
    const purple = G.hex('#c099ef'), sage = G.hex('#72ab9b');
    const dens = (lowQ ? 0.5 : 1) * (L.camp ? 1.35 : 1);
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      const i = y * L.W + x;
      if (L.tiles[i] !== FLOOR) continue;
      if (L.sunk && L.sunk.has(L.roomId[i])) continue; // no grass or flowers under the water
      const wx = W_.toWorld(x), wz = W_.toWorld(y);
      if (L.souls && L.roomId[i] === 8 && Math.hypot(x-L.rooms[8].cx,y-L.rooms[8].cy)<11) continue;
      // Leave the title characters a clear patch of ground.
      if (L.camp && G.game.state==='title' && Math.abs(wx-W_.toWorld(15)+2.3)<2.2 && Math.abs(wz-W_.toWorld(15)+3.3)<1.95) continue;
      // a little more growth near walls and island edges
      let nearWall = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = W_.tile(L, x + dx, y + dy); if (t === WALL || t === VOID) nearWall = true; }
      if (L.souls && moss() < (nearWall ? .67 : .052)*dens) {
        const cx=wx+moss.range(-.55,.55), cz=Math.round((wz+moss.range(-.4,.4))*1.21)/1.21;
        const count=nearWall ? moss.int(4,8) : moss.int(2,4);
        for (let k=0;k<count;k++) {
          const x0=cx+moss.range(-.49,.49), z0=cz+moss.range(-.083,.083), s=moss.range(.42,nearWall ? 1.16 : .72);
          pushM(tM,s,s,s,moss()*6.28,x0,0,z0);
          pushC(tC,tinted(sage,moss.range(.53,1.14)));
        }
        if (moss() < (nearWall ? .35 : .21)) {
          const caps=moss.int(2,4);
          for (let k=0;k<caps;k++) {
            const x0=cx+.21*k, z0=cz+.12*Math.sin(k*4.2), s=moss.range(.79,1.16)/(1+.31*k);
            pushM(msM,s,s,s,0,x0,0,z0); pushC(msC,white);
            pushM(mcM,s,s,s,0,x0,0,z0); pushC(mcC,tinted(purple,moss.range(.71,1.05)));
          }
        }
      }
      const nt = L.souls ? 0 : Math.floor((nearWall ? 2.6 : 0.9) * dens * (kitOn && !L.camp ? (nearWall ? 0.45 : 0.08) : 1) + rng());
      for (let k = 0; k < nt; k++) {
        const px = wx + rng.range(-0.9, 0.9), pz = wz + rng.range(-0.9, 0.9), s = rng.range(0.7, 1.3);
        pushM(tM, s, s * rng.range(0.8, 1.2), s, rng.range(0, 6.28), px, 0, pz); pushC(tC, tinted(rng.pick(tuftCols), rng.range(0.62, 0.93)));
      }
      if (rng() < (nearWall ? 0.35 : L.souls ? 0.038 : 0.12) * dens) {
        const n = 1 + rng.int(0, 3), col = rng.pick(flowerCols);
        const bx = wx + rng.range(-0.6, 0.6), bz = wz + rng.range(-0.6, 0.6);
        for (let k = 0; k < n; k++) {
          const px = bx + rng.range(-0.3, 0.3), pz = bz + rng.range(-0.3, 0.3), s = rng.range(0.8, 1.2);
          pushM(hM, s, s, s, rng.range(0, 6.28), px, 0.0, pz); pushC(hC, col);
          pushM(cM, s, s, s, 0, px, 0, pz);
          pushM(sM, 1, s, 1, 0, px, 0, pz); pushC(sC, stemCol);
          W_.flowers.set(Math.round(px * 1.5) + ',' + Math.round(pz * 1.5), col);
        }
      }
      if (!L.souls && rng() < (nearWall ? 0.07 : 0.015) * dens) {
        const n = 1 + rng.int(0, 2);
        for (let k = 0; k < n; k++) {
          const px = wx + rng.range(-0.7, 0.7), pz = wz + rng.range(-0.7, 0.7), s = rng.range(0.6, 1.3);
          pushM(msM, s, s, s, 0, px, 0.11 * s, pz); pushC(msC, white);
          pushM(mcM, s, s * 0.8, s, rng.range(0, 6), px, 0.2 * s, pz); pushC(mcC, tinted(mushCol, rng.range(0.9, 1.1)));
        }
      }
      if (rng() < 0.06 * dens) {
        const s = rng.range(0.5, 1.4);
        pushM(pbM, s, s * 0.5, s * rng.range(0.8, 1.2), rng.range(0, 6), wx + rng.range(-0.8, 0.8), 0.04, wz + rng.range(-0.8, 0.8));
        pushC(pbC, tinted(G.hex(B.wallTop), rng.range(1.0, 1.25)));
      }
    }
    const cC = [];
    for (let k = 0; k < cM.length / 16; k++) pushC(cC, BABYLON.Color3.White());
    setThin(tuft, new Float32Array(tM), new Float32Array(tC));
    setThin(head, new Float32Array(hM), new Float32Array(hC));
    setThin(centre, new Float32Array(cM), new Float32Array(cC));
    setThin(stem, new Float32Array(sM), new Float32Array(sC));
    setThin(mushCap, new Float32Array(mcM), new Float32Array(mcC));
    setThin(mushStem, new Float32Array(msM), new Float32Array(msC));
    setThin(pebble, new Float32Array(pbM), new Float32Array(pbC));

    // trees and bushes on top of low walls / ruins (they sit on blocked tiles, so they never get in the way)
    const T_ = B.tree || { trunk: '#7a5038', leaves: ['#7fc86a'], shape: 'round' };
    const leafCols = T_.leaves.map(G.hex);
    const leafMat = new BABYLON.StandardMaterial('leafM', scene);
    leafMat.diffuseColor = BABYLON.Color3.White(); leafMat.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);
    if (T_.glow) { leafMat.emissiveColor = new BABYLON.Color3(0.22, 0.16, 0.3); leafMat.metadata = { glow: true }; }
    W_.meshes.push(leafMat);
    const trunk = mk(BABYLON.MeshBuilder.CreateCylinder('trunks', { diameterTop: 0.22, diameterBottom: 0.36, height: 1, tessellation: 7 }, scene));
    trunk.material = decoMat; trunk.isPickable = false; outline(trunk, 0.03);
    const canopy = mk(T_.shape === 'pine'
      ? BABYLON.MeshBuilder.CreateCylinder('canopies', { diameterTop: 0, diameterBottom: 1.6, height: 1.5, tessellation: 9 }, scene)
      : BABYLON.MeshBuilder.CreateIcoSphere('canopies', { radius: 0.75, subdivisions: 2 }, scene));
    canopy.material = leafMat; canopy.isPickable = false; outline(canopy, 0.04);
    const trM = [], trC = [], caM = [], caC = [];
    const trunkCol = G.hex(T_.trunk);
    for (const sp of treeSpots) {
      const r = rng();
      if (G.game.state === 'title' && L.camp) continue;
      if (sp.h > 3.2 || r > (lowQ ? 0.25 : 0.42)) continue;
      const base = sp.h + 0.18;
      if (r < 0.22) { // tree
        const th = rng.range(0.9, 1.5), s = rng.range(0.85, 1.25);
        pushM(trM, s, th, s, rng.range(0, 6), sp.x + rng.range(-0.2, 0.2), base + th / 2, sp.z + rng.range(-0.2, 0.2)); pushC(trC, trunkCol);
        W_.blobs.push([sp.x, base - 0.06, sp.z, 0.9 * s, 0.38]);
        if (T_.shape === 'pine') {
          for (let k = 0; k < 3; k++) {
            const ks = s * (1.15 - k * 0.28);
            pushM(caM, ks, ks, ks, rng.range(0, 6), sp.x, base + th + 0.35 + k * 0.62, sp.z); pushC(caC, k === 2 ? leafCols[leafCols.length - 1] : rng.pick(leafCols));
          }
        } else {
          const col = rng.pick(leafCols);
          pushM(caM, s * 1.2, s * 1.05, s * 1.2, rng.range(0, 6), sp.x, base + th + 0.5 * s, sp.z); pushC(caC, col);
          for (let k = 0; k < 2; k++) { const a = rng.range(0, 6.28); pushM(caM, s * 0.75, s * 0.7, s * 0.75, 0, sp.x + Math.cos(a) * 0.55 * s, base + th + 0.25 * s, sp.z + Math.sin(a) * 0.55 * s); pushC(caC, tinted(col, rng.range(0.9, 1.12))); }
        }
      } else { // bush
        const s = rng.range(0.55, 0.85), col = rng.pick(leafCols);
        pushM(caM, s, s * 0.75, s, rng.range(0, 6), sp.x + rng.range(-0.3, 0.3), base + 0.3 * s, sp.z + rng.range(-0.3, 0.3)); pushC(caC, tinted(col, rng.range(0.85, 1.05)));
      }
    }
    setThin(trunk, new Float32Array(trM), new Float32Array(trC));
    setThin(canopy, new Float32Array(caM), new Float32Array(caC));
    W_.shadowCasters.push(trunk, canopy);
    W_.leafMat = leafMat;
  }
  function buildFarTrees(scene, B, rng, mk, decoMat) {
    const T_ = B.tree; if (!T_ || !W_.farIslands) return;
    const leafCols = T_.leaves.map(G.hex);
    const canopy = mk(T_.shape === 'pine'
      ? BABYLON.MeshBuilder.CreateCylinder('farCanopies', { diameterTop: 0, diameterBottom: 1.6, height: 2, tessellation: 7 }, scene)
      : BABYLON.MeshBuilder.CreateIcoSphere('farCanopies', { radius: 0.8, subdivisions: 1 }, scene));
    canopy.material = W_.leafMat || decoMat; canopy.isPickable = false;
    const M = [], C = [];
    for (const fi of W_.farIslands) {
      const n = Math.floor(fi.s / 3.5 + rng());
      for (let k = 0; k < n; k++) {
        const a = rng.range(0, 6.28), d = rng.range(0, fi.s * 0.35), s = rng.range(0.7, 1.6) * Math.min(2.2, fi.s / 5);
        pushM(M, s, s * 1.2, s, 0, fi.x + Math.cos(a) * d, fi.y + s * 0.8, fi.z + Math.sin(a) * d); pushC(C, rng.pick(leafCols));
      }
    }
    setThin(canopy, new Float32Array(M), new Float32Array(C));
  }

  // the flower colour at a spot, if Bubu is walking through a flower patch
  W_.flowerAt = function (x, z) {
    if (!W_.flowers || !W_.flowers.size) return null;
    const cx = Math.round(x * 1.5), cz = Math.round(z * 1.5);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const c = W_.flowers.get((cx + dx) + ',' + (cz + dz)); if (c) return c; }
    return null;
  };
  W_.dispose = function () {
    for (const m of W_.meshes) { try { m.dispose(); } catch (e) {} }
    W_.meshes = [];
    W_.level = null;
  };
})();
