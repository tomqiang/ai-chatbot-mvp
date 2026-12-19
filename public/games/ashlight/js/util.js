// 烬灯 ASHLIGHT — shared namespace, math and random helpers
(function () {
  const G = (window.G = window.G || {});
  G.VERSION = '4.2.0';
  G.TILE = 2; // world units per grid tile

  // seeded RNG (mulberry32)
  G.makeRng = function (seed) {
    let a = seed >>> 0;
    const r = function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.range = (lo, hi) => lo + (hi - lo) * r();
    r.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * r()); // inclusive
    r.pick = (arr) => arr[Math.floor(r() * arr.length)];
    r.chance = (p) => r() < p;
    r.shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    };
    r.weighted = (items, wf) => {
      let tot = 0;
      for (const it of items) tot += wf(it);
      let x = r() * tot;
      for (const it of items) { x -= wf(it); if (x <= 0) return it; }
      return items[items.length - 1];
    };
    return r;
  };
  G.rng = G.makeRng((Date.now() ^ 0x9e3779b9) >>> 0); // non-seeded gameplay randomness
  G.newSeed = () => (Math.random() * 4294967296) >>> 0;

  G.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  G.dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
  G.dist = (ax, az, bx, bz) => Math.sqrt(G.dist2(ax, az, bx, bz));
  G.angTo = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az); // yaw: 0 = +z
  G.lerpAngle = (a, b, t) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };
  G.wrapAng = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  G.angDiff = (a, b) => G.wrapAng(b - a);
  G.easeOut = (t) => 1 - (1 - t) * (1 - t);
  G.easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  G.hex = function (h) { return BABYLON.Color3.FromHexString(h); };
  G.hex4 = function (h, a) { const c = BABYLON.Color3.FromHexString(h); return new BABYLON.Color4(c.r, c.g, c.b, a == null ? 1 : a); };
  G.mixColor = (a, b, t) => new BABYLON.Color3(G.lerp(a.r, b.r, t), G.lerp(a.g, b.g, t), G.lerp(a.b, b.b, t));

  G.fmtTime = function (s) {
    s = Math.floor(s);
    const m = Math.floor(s / 60), ss = s % 60;
    const h = Math.floor(m / 60);
    return (h ? h + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0');
  };

  G.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // simple event bus
  const handlers = {};
  G.on = (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); };
  G.emit = (ev, a, b, c) => { const h = handlers[ev]; if (h) for (const f of h) f(a, b, c); };

  // material cache helpers
  G.mats = {};
  G.stdMat = function (scene, key, opts) {
    if (G.mats[key] && !G.mats[key].isDisposed) return G.mats[key];
    const m = new BABYLON.StandardMaterial(key, scene);
    m.diffuseColor = opts.diffuse || new BABYLON.Color3(0.6, 0.6, 0.6);
    m.specularColor = opts.specular || new BABYLON.Color3(0.08, 0.08, 0.08);
    if (opts.emissive) m.emissiveColor = opts.emissive;
    if (opts.alpha != null) m.alpha = opts.alpha;
    if (opts.noLight) m.disableLighting = true;
    if (opts.specPower) m.specularPower = opts.specPower;
    if (opts.backFace === false) m.backFaceCulling = false;
    G.mats[key] = m;
    return m;
  };
  G.glowMat = function (scene, key, color, intensity) {
    const k = key + '_glow';
    if (G.mats[k] && !G.mats[k].isDisposed) return G.mats[k];
    const m = new BABYLON.StandardMaterial(k, scene);
    m.diffuseColor = BABYLON.Color3.Black();
    m.specularColor = BABYLON.Color3.Black();
    m.emissiveColor = color.scale(intensity || 1);
    m.disableLighting = true;
    G.mats[k] = m;
    return m;
  };
  // rounded-square "blob" (superellipsoid). p: roundness of the top half (2 = sphere, 4 = boxy),
  // pb: the bottom half. Returns the mesh plus surf(x, y) -> {z, nx, ny, nz} on its front face (local units).
  // exponent at height y (unit direction): with blend, the sides stay straight near the middle and round off on top
  G.blobE = function (y, p, pb, blend) {
    if (y < 0) return pb || p;
    if (!blend) return p;
    const t = Math.min(1, y * blend);
    return pb + (p - pb) * t * t * (3 - 2 * t);
  };
  G.blob = function (scene, name, w, h, d, p, pb, seg, blend) {
    const m = BABYLON.MeshBuilder.CreateSphere(name, { diameter: 1, segments: seg || 24, updatable: true }, scene);
    const pos = m.getVerticesData(BABYLON.VertexBuffer.PositionKind);
    for (let i = 0; i < pos.length; i += 3) {
      let x = pos[i], y = pos[i + 1], z = pos[i + 2];
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      const e = G.blobE(y, p, pb, blend);
      const r = Math.pow(Math.pow(Math.abs(x), e) + Math.pow(Math.abs(y), e) + Math.pow(Math.abs(z), e), 1 / e);
      pos[i] = x / r * 0.5 * w; pos[i + 1] = y / r * 0.5 * h; pos[i + 2] = z / r * 0.5 * d;
    }
    const ind = m.getIndices(), nor = [];
    BABYLON.VertexData.ComputeNormals(pos, ind, nor);
    m.updateVerticesData(BABYLON.VertexBuffer.PositionKind, pos);
    m.updateVerticesData(BABYLON.VertexBuffer.NormalKind, nor);
    m.refreshBoundingInfo();
    m.surf = function (x, y) {
      const e = G.blobE(y / (h / 2) * 0.8, p, pb, blend);
      const X = Math.min(0.999, Math.abs(2 * x / w)), Y = Math.min(0.999, Math.abs(2 * y / h));
      const k = Math.max(0.0001, 1 - Math.pow(X, e) - Math.pow(Y, e));
      const z = d / 2 * Math.pow(k, 1 / e);
      // gradient of the implicit surface
      const gx = Math.sign(x) * Math.pow(X, e - 1) / (w / 2), gy = Math.sign(y) * Math.pow(Y, e - 1) / (h / 2), gz = Math.pow(2 * z / d, e - 1) / (d / 2);
      const gl = Math.hypot(gx, gy, gz) || 1;
      return { z, nx: gx / gl, ny: gy / gl, nz: gz / gl };
    };
    return m;
  };
  // "bun" head: a smooth superquadric of revolution. Front profile goes from a flat, square-cornered bottom
  // (exponent eb) to a round dome (et); plan view is a rounded rectangle (q); taper narrows the top a little.
  // Built on a lat/long grid so the shading has no creases, with the seam normals averaged.
  G.bun = function (scene, name, o) {
    const w = o.w, h = o.h, d = o.d, eb = o.eb || 4, et = o.et || 2, q = o.q || 2.3, taper = o.taper || 0;
    const nv = o.nv || 40, nu = o.nu || 48;
    const sp = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), 2 / e);
    const prof = (v) => { // v in [-pi/2, pi/2] -> [R, Y]
      const sv = Math.sin(v), t = Math.min(1, Math.max(0, (sv + (o.t0 || 0.3)) / (o.tw || 0.45)));
      const e = eb + (et - eb) * t * t * (3 - 2 * t);
      const Y = h / 2 * sp(sv, e), R0 = w / 2 * Math.pow(Math.abs(Math.cos(v)), 2 / e);
      return [R0 * (1 - taper * (Y / h + 0.5)), Y];
    };
    const pos = [], ind = [], uvs = [];
    for (let i = 0; i <= nv; i++) {
      const v = -Math.PI / 2 + Math.PI * i / nv, [R, Y] = prof(v);
      for (let j = 0; j <= nu; j++) {
        const u = 2 * Math.PI * j / nu;
        pos.push(R * sp(Math.sin(u), q), Y, R * d / w * sp(Math.cos(u), q));
        uvs.push(j / nu, i / nv);
      }
    }
    for (let i = 0; i < nv; i++) for (let j = 0; j < nu; j++) {
      const a = i * (nu + 1) + j, b = a + nu + 1;
      ind.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const nor = [];
    BABYLON.VertexData.ComputeNormals(pos, ind, nor);
    for (let i = 0; i <= nv; i++) { // weld the seam and the poles
      const a = i * (nu + 1) * 3, b = (i * (nu + 1) + nu) * 3;
      for (let k = 0; k < 3; k++) { const m = (nor[a + k] + nor[b + k]) / 2; nor[a + k] = nor[b + k] = m; }
    }
    for (const i of [0, nv]) for (let j = 0; j <= nu; j++) { const a = (i * (nu + 1) + j) * 3; nor[a] = 0; nor[a + 1] = i ? 1 : -1; nor[a + 2] = 0; }
    const m = new BABYLON.Mesh(name, scene), vd = new BABYLON.VertexData();
    vd.positions = pos; vd.indices = ind; vd.normals = nor; vd.uvs = uvs; vd.applyToMesh(m, true);
    // front surface height z(x, y) and its normal, for sticking face parts on
    m.surf = function (x, y) {
      const z = (xx, yy) => { // plan superellipse: (x/R)^q + (z/Rz)^q = 1 with q interpreted like sp(): exponent 2/q
        let lo = -Math.PI / 2, hi = Math.PI / 2;
        for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (prof(mid)[1] < yy) lo = mid; else hi = mid; }
        const R = prof((lo + hi) / 2)[0], X = Math.min(0.999, Math.abs(xx) / Math.max(1e-4, R));
        return R * d / w * Math.pow(Math.max(1e-6, 1 - Math.pow(X, q)), 1 / q);
      };
      const e = 0.01, z0 = z(x, y), dx = (z(x + e, y) - z(x - e, y)) / (2 * e), dy = (z(x, y + e) - z(x, y - e)) / (2 * e);
      const l = Math.hypot(dx, dy, 1);
      return { z: z0, nx: -dx / l, ny: -dy / l, nz: 1 / l };
    };
    return m;
  };
  // ink outline as an inverted hull: a slightly fattened copy drawn back-faces-only in flat ink.
  // Same look in every browser (no stencil / outline pass), and it follows the mesh as a child.
  G.inkMat = function (scene, hex) {
    const k = 'ink_' + hex;
    if (G.mats[k] && !G.mats[k].isDisposed) return G.mats[k];
    const m = new BABYLON.StandardMaterial(k, scene);
    m.disableLighting = true; m.emissiveColor = G.hex(hex); m.diffuseColor = BABYLON.Color3.Black(); m.specularColor = BABYLON.Color3.Black();
    m.backFaceCulling = true; m.cullBackFaces = false; // cull the front faces: only the rim shows
    m.fogEnabled = true;
    G.mats[k] = m;
    return m;
  };
  G.inkHull = function (mesh, hex, w, mode) {
    if (G.TEST) return null;
    const pos = mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind), nor = mesh.getVerticesData(BABYLON.VertexBuffer.NormalKind), ind = mesh.getIndices();
    if (!pos || !nor || !ind) return null;
    const sc = mesh.scaling, p2 = new Float32Array(pos.length);
    if (mode === 'scale') { // boxes: flat normals would crack at the corners, so grow about the centre instead
      let ex = 0, ey = 0, ez = 0;
      for (let i = 0; i < pos.length; i += 3) { ex = Math.max(ex, Math.abs(pos[i])); ey = Math.max(ey, Math.abs(pos[i + 1])); ez = Math.max(ez, Math.abs(pos[i + 2])); }
      const kx = 1 + w / (ex || 1), ky = 1 + w / (ey || 1), kz = 1 + w / (ez || 1);
      for (let i = 0; i < pos.length; i += 3) { p2[i] = pos[i] * kx; p2[i + 1] = pos[i + 1] * ky; p2[i + 2] = pos[i + 2] * kz; }
    } else for (let i = 0; i < pos.length; i += 3) {
      p2[i] = pos[i] + nor[i] * w / Math.abs(sc.x || 1);
      p2[i + 1] = pos[i + 1] + nor[i + 1] * w / Math.abs(sc.y || 1);
      p2[i + 2] = pos[i + 2] + nor[i + 2] * w / Math.abs(sc.z || 1);
    }
    const h = new BABYLON.Mesh(mesh.name + '_ink', mesh.getScene());
    const vd = new BABYLON.VertexData(); vd.positions = p2; vd.indices = ind; vd.normals = nor; vd.applyToMesh(h);
    h.parent = mesh; h.material = G.inkMat(mesh.getScene(), hex); h.isPickable = false;
    if (mesh.hasThinInstances && mesh._thinInstanceDataStorage && mesh._thinInstanceDataStorage.matrixData) {
      h.thinInstanceSetBuffer('matrix', mesh._thinInstanceDataStorage.matrixData, 16, true);
      h.thinInstanceRefreshBoundingInfo(false);
    }
    mesh.inkHull = h;
    if (G.polish && G.polish.screenInk) h.isVisible = false; // the screen-space line draws it instead
    return h;
  };
  // put a flat "decal" mesh on a blob's front face at local (x, y), pushed out by lift
  G.stick = function (m, blob, x, y, lift) {
    const s = blob.surf(x, y), L = lift || 0;
    m.position.set(blob.position.x + x + s.nx * L, blob.position.y + y + s.ny * L, blob.position.z + s.z + s.nz * L);
    m.rotation.set(-Math.asin(Math.max(-1, Math.min(1, s.ny))), Math.atan2(s.nx, s.nz), 0);
    return m;
  };
  G.clearMats = function () { for (const k in G.mats) { try { G.mats[k].dispose(); } catch (e) {} } G.mats = {}; };

  // radial gradient texture without a canvas (works in headless tests too)
  G.radialTexture = function (scene, size, hard) {
    const n = size || 64;
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n * 2 - 1, dy = (y + 0.5) / n * 2 - 1;
      const d = Math.sqrt(dx * dx + dy * dy);
      let v = G.clamp(1 - d, 0, 1);
      v = hard ? Math.pow(v, 0.6) : v * v;
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(v * 255);
      data[i + 3] = Math.round(v * 255);
    }
    const t = BABYLON.RawTexture.CreateRGBATexture(data, n, n, scene, false, false, BABYLON.Texture.BILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
    return t;
  };
  G.ringTexture = function (scene, size) {
    const n = size || 128;
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n * 2 - 1, dy = (y + 0.5) / n * 2 - 1;
      const d = Math.sqrt(dx * dx + dy * dy);
      let v = Math.exp(-Math.pow((d - 0.86) / 0.07, 2)) + (d < 0.9 ? 0.18 * d : 0);
      if (d > 1) v = 0;
      v = G.clamp(v, 0, 1);
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(v * 255);
      data[i + 3] = Math.round(v * 255);
    }
    const t = BABYLON.RawTexture.CreateRGBATexture(data, n, n, scene, false, false, BABYLON.Texture.BILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
    return t;
  };
})();
// keep an instancing source mesh alive but out of sight (instances need an enabled source)
window.G.hideBase = function (m) { m.position.set(0, -5000, 0); m.isPickable = false; };
