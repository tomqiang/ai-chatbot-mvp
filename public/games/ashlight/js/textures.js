// 烬灯 ASHLIGHT — procedural storybook textures (drawn once on a canvas, cached).
// All textures are near-white greys so the per-instance biome colours tint them.
(function () {
  const G = window.G;
  const X = (G.tex = { cache: {} });

  function rnd(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  const grey = (v, a) => { const c = Math.round(G.clamp(v, 0, 1) * 255); return `rgba(${c},${c},${c},${a == null ? 1 : a})`; };
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function speckle(ctx, R, S, n, lo, hi, size) {
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = grey(lo + R() * (hi - lo), 0.5);
      const s = 1 + R() * size;
      ctx.beginPath(); ctx.arc(R() * S, R() * S, s, 0, Math.PI * 2); ctx.fill();
    }
  }
  // one rounded stone with a soft top-left highlight
  function stone(ctx, R, x, y, w, h, base) {
    const r = Math.min(w, h) * (0.22 + R() * 0.12);
    rr(ctx, x, y, w, h, r);
    const g = ctx.createLinearGradient(x, y, x + w * 0.6, y + h);
    g.addColorStop(0, grey(base + 0.07)); g.addColorStop(1, grey(base - 0.06));
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(2, w * 0.03); ctx.strokeStyle = grey(base - 0.26, 0.7); ctx.stroke();
    // little shine
    ctx.fillStyle = grey(1, 0.22);
    ctx.beginPath(); ctx.ellipse(x + w * 0.3, y + h * 0.26, w * 0.16, h * 0.07, -0.3, 0, Math.PI * 2); ctx.fill();
  }

  const DRAW = {
    stone(ctx, S, R) {
      ctx.fillStyle = grey(0.62); ctx.fillRect(0, 0, S, S);
      const g = S / 2, m = S * 0.025;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        // sometimes one big slab, sometimes two halves
        if (R() < 0.35) {
          const horiz = R() < 0.5;
          for (let k = 0; k < 2; k++) {
            const x = i * g + m + (horiz ? 0 : k * g / 2), y = j * g + m + (horiz ? k * g / 2 : 0);
            stone(ctx, R, x, y, (horiz ? g : g / 2) - m * 2, (horiz ? g / 2 : g) - m * 2, 0.86 + R() * 0.1);
          }
        } else stone(ctx, R, i * g + m + R() * m, j * g + m + R() * m, g - m * 2.6, g - m * 2.6, 0.86 + R() * 0.1);
      }
      speckle(ctx, R, S, 260, 0.6, 0.95, 2.2);
      // a couple of hairline cracks
      ctx.strokeStyle = grey(0.55, 0.45); ctx.lineWidth = 2;
      for (let c = 0; c < 3; c++) {
        let x = R() * S, y = R() * S; ctx.beginPath(); ctx.moveTo(x, y);
        for (let k = 0; k < 4; k++) { x += (R() - 0.5) * S * 0.12; y += (R() - 0.5) * S * 0.12; ctx.lineTo(x, y); }
        ctx.stroke();
      }
    },
    snow(ctx, S, R) {
      ctx.fillStyle = grey(0.96); ctx.fillRect(0, 0, S, S);
      // soft drifts
      for (let i = 0; i < 26; i++) {
        const x = R() * S, y = R() * S, r = S * (0.06 + R() * 0.14);
        const g = ctx.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
        g.addColorStop(0, grey(1, 0.6)); g.addColorStop(1, grey(0.86, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      // a few stones peeking through
      for (let i = 0; i < 5; i++) { const w = S * (0.08 + R() * 0.1); stone(ctx, R, R() * (S - w), R() * (S - w), w, w * 0.7, 0.78); }
      speckle(ctx, R, S, 160, 0.82, 1, 1.6);
      // glitter
      for (let i = 0; i < 40; i++) { ctx.fillStyle = grey(1, 0.95); const x = R() * S, y = R() * S; ctx.fillRect(x, y, 2, 2); }
    },
    tiles(ctx, S, R) {
      // dreamy palace tiles: a 3x3 grid with star inlays
      ctx.fillStyle = grey(0.55); ctx.fillRect(0, 0, S, S);
      const n = 3, g = S / n, m = S * 0.02;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const b = ((i + j) & 1) ? 0.9 : 0.82;
        rr(ctx, i * g + m, j * g + m, g - m * 2, g - m * 2, g * 0.12);
        ctx.fillStyle = grey(b + R() * 0.05); ctx.fill();
        ctx.fillStyle = grey(1, 0.18); ctx.fillRect(i * g + m * 3, j * g + m * 3, g * 0.5, m * 1.5);
        if (R() < 0.3) { // star inlay
          const cx = i * g + g / 2, cy = j * g + g / 2, r = g * 0.16;
          ctx.beginPath();
          for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 - Math.PI / 2, rr2 = k & 1 ? r * 0.45 : r; ctx.lineTo(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2); }
          ctx.closePath(); ctx.fillStyle = grey(1, 0.55); ctx.fill();
        }
      }
      speckle(ctx, R, S, 120, 0.7, 1, 1.4);
    },
    grass(ctx, S, R) {
      ctx.fillStyle = grey(0.85); ctx.fillRect(0, 0, S, S);
      for (let i = 0; i < 40; i++) {
        const x = R() * S, y = R() * S, r = S * (0.05 + R() * 0.12);
        ctx.fillStyle = grey(0.78 + R() * 0.2, 0.35); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.lineCap = 'round';
      for (let i = 0; i < 900; i++) {
        const x = R() * S, y = R() * S, l = 4 + R() * 9;
        ctx.strokeStyle = grey(0.7 + R() * 0.3, 0.55); ctx.lineWidth = 1.5 + R() * 1.5;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (R() - 0.5) * 5, y - l); ctx.stroke();
      }
    },
    brick(ctx, S, R) {
      ctx.fillStyle = grey(0.58); ctx.fillRect(0, 0, S, S);
      const rows = 4, h = S / rows, m = S * 0.018;
      for (let j = 0; j < rows; j++) {
        const off = (j & 1) ? -S / 4 : 0;
        for (let i = -1; i < 3; i++) {
          const w = S / 2, x = off + i * w;
          stone(ctx, R, x + m, j * h + m, w - m * 2, h - m * 2, 0.84 + R() * 0.12);
        }
      }
      speckle(ctx, R, S, 180, 0.6, 0.95, 1.8);
      // a soft darker band at the bottom (ambient occlusion feel)
      const g = ctx.createLinearGradient(0, S * 0.8, 0, S);
      g.addColorStop(0, grey(0, 0)); g.addColorStop(1, grey(0, 0.12));
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    },
    plank(ctx, S, R) {
      ctx.fillStyle = grey(0.5); ctx.fillRect(0, 0, S, S);
      const n = 4, w = S / n, m = S * 0.012;
      for (let i = 0; i < n; i++) {
        const b = 0.82 + R() * 0.12;
        rr(ctx, m, i * w + m, S - m * 2, w - m * 2, w * 0.18);
        ctx.fillStyle = grey(b); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = grey(b - 0.3, 0.6); ctx.stroke();
        ctx.strokeStyle = grey(b - 0.12, 0.6); ctx.lineWidth = 1.6;
        for (let k = 0; k < 4; k++) { // grain
          const y = i * w + w * (0.22 + k * 0.18 + (R() - 0.5) * 0.06);
          ctx.beginPath(); ctx.moveTo(S * 0.05, y);
          ctx.bezierCurveTo(S * 0.35, y + (R() - 0.5) * 8, S * 0.65, y + (R() - 0.5) * 8, S * 0.95, y); ctx.stroke();
        }
        for (const x of [S * 0.08, S * 0.92]) { ctx.fillStyle = grey(0.35); ctx.beginPath(); ctx.arc(x, i * w + w / 2, S * 0.012, 0, Math.PI * 2); ctx.fill(); }
      }
    },
    noise(ctx, S, R) {
      ctx.fillStyle = grey(0.9); ctx.fillRect(0, 0, S, S);
      speckle(ctx, R, S, 500, 0.75, 1, 3);
    },
  };

  // returns a (cached) BABYLON texture, or null in tests / without a canvas
  X.get = function (scene, kind, size) {
    if (G.TEST) return null;
    const key = kind + ':' + (size || 512);
    const c = X.cache[key];
    if (c && !c.isDisposed && c.getScene && c.getScene() === scene) return c;
    try {
      const S = size || 512;
      const t = new BABYLON.DynamicTexture('tex_' + kind, { width: S, height: S }, scene, true);
      const ctx = t.getContext();
      if (!ctx) { t.dispose(); return null; }
      DRAW[kind](ctx, S, rnd(kind.length * 7919 + S));
      t.update(true);
      t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
      t.anisotropicFilteringLevel = 4;
      X.cache[key] = t;
      return t;
    } catch (e) { return null; }
  };
})();
