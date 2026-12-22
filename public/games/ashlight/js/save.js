// 烬灯 ASHLIGHT — localStorage persistence
(function () {
  const G = window.G;
  const LEGACY = 'ashlight.save.v1';
  let key = null;

  const plain = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const fin = (n, d) => (typeof n === 'number' && Number.isFinite(n) ? n : d);
  const nonNegInt = (n, d) => Math.max(0, Math.floor(fin(n, d || 0)));
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const oneOf = (v, list, d) => (list.includes(v) ? v : d);

  // Souls-mode progression. Kept here (not only in souls.js) so defaults()
  // carries the full shape and merge() can fill a partial/old save field by
  // field instead of souls.js having to throw the whole record away.
  const BONFIRE_ROOMS = [0, 4, 8, 11, 12, 16, 17]; // + 雾林入口 / 钟塔前庭 / 雾钟之庭 (next.js region)
  const SOULS_ITEMS = ['note', 'shard', 'bag', 'ring', 'note2', 'note3', 'emberheart'];
  const SOULS_ROOM_COUNT = 21; // rooms 0..11 + 雾林钟塔 12..20 (next-data.js)
  function soulsDefaults() {
    return { v: 1, bonfire: 0, lit: [0], gate: false, items: [], bossDead: false, souls: 0,
      lv: { vit: 0, end: 0, str: 0 }, drop: null, flasksMax: 3, deaths: 0, kills: 0, time: 0, seen: [0] };
  }
  // Validate/repair a souls record of any vintage: unknown version numbers
  // migrate (recognisable fields are kept), junk values fall back per field.
  function cleanSouls(s) {
    const d = soulsDefaults();
    if (!plain(s)) return d;
    d.bossDead = !!s.bossDead;
    d.gate = !!s.gate;
    const lit = Array.isArray(s.lit) ? s.lit.filter((r) => BONFIRE_ROOMS.includes(r)) : [];
    d.lit = [...new Set([0, ...lit])];
    if (!d.bossDead) d.lit = d.lit.filter((r) => r !== 8); // boss bonfire cannot be lit before the boss
    if (!(plain(s.ext) && s.ext.bellDead)) d.lit = d.lit.filter((r) => r !== 17);
    d.bonfire = BONFIRE_ROOMS.includes(s.bonfire) && d.lit.includes(s.bonfire) ? s.bonfire : d.lit[d.lit.length - 1];
    d.items = Array.isArray(s.items) ? [...new Set(s.items.filter((id) => SOULS_ITEMS.includes(id)))] : [];
    d.seen = Array.isArray(s.seen)
      ? [...new Set([0, ...s.seen.filter((r) => Number.isInteger(r) && r >= 0 && r < SOULS_ROOM_COUNT)])] : [0];
    d.souls = nonNegInt(s.souls);
    const lv = plain(s.lv) ? s.lv : {};
    d.lv = { vit: Math.min(999, nonNegInt(lv.vit)), end: Math.min(999, nonNegInt(lv.end)), str: Math.min(999, nonNegInt(lv.str)) };
    d.flasksMax = clamp(Math.round(fin(s.flasksMax, 3)), 3, 8);
    d.deaths = nonNegInt(s.deaths);
    d.kills = nonNegInt(s.kills);
    d.time = Math.max(0, fin(s.time, 0));
    const dr = s.drop;
    d.drop = plain(dr) && Number.isFinite(dr.x) && Number.isFinite(dr.z) && fin(dr.n, 0) > 0
      ? { x: dr.x, z: dr.z, n: Math.floor(dr.n) } : null;
    if (plain(s.ext)) d.ext = s.ext; // expansion fields validated by next-data ensureExt
    return d;
  }

  function defaults() {
    return {
      v: 1,
      settings: { master: 0.8, music: 0.55, sfx: 0.8, quality: 'medium', shake: true, numbers: true, fps: false,
        view: 'mid', difficulty: 'normal', soulsGuide: 'wisp', soulsVista: 'ranges', mouseLook: true, mouseSens: 1, autoCam: true },
      meta: { stardust: 0, upgrades: {}, unlocks: { blade: true }, weapon: 'blade', seenIntro: false },
      stats: { runs: 0, wins: 0, deaths: 0, bestFloor: 0, kills: 0, bossKills: 0, playTime: 0, fastestWin: 0 },
      run: null,
      souls: soulsDefaults(),
    };
  }

  function merge(base, over) {
    if (!plain(over)) return base;
    for (const k in base) {
      if (over[k] === undefined) continue;
      if (plain(base[k]) && plain(over[k])) base[k] = merge(base[k], over[k]);
      else if (plain(base[k]) || Array.isArray(base[k])) {
        // type mismatch (e.g. settings saved as a string): keep the default
        if (Array.isArray(base[k]) && Array.isArray(over[k])) base[k] = over[k];
      } else base[k] = over[k];
    }
    // keep extra keys of nested maps (upgrades, unlocks)
    for (const k in over) if (base[k] === undefined) base[k] = over[k];
    return base;
  }

  // Repair the merged record field by field; anything unrecognisable falls
  // back to its default instead of poisoning the game at runtime.
  function clean(data) {
    const d = plain(data) ? data : defaults();
    const S = plain(d.settings) ? d.settings : (d.settings = defaults().settings);
    for (const k of ['master', 'music', 'sfx']) S[k] = clamp(fin(S[k], defaults().settings[k]), 0, 1);
    S.quality = oneOf(S.quality, ['low', 'medium', 'high'], 'medium');
    S.view = oneOf(S.view, ['low', 'mid', 'high'], 'mid');
    S.difficulty = oneOf(S.difficulty, ['normal', 'easy'], 'normal');
    S.soulsGuide = oneOf(S.soulsGuide, ['pillar', 'wisp', 'trail', 'off'], 'wisp');
    S.soulsVista = oneOf(S.soulsVista, ['ranges', 'base'], 'ranges');
    S.mouseSens = clamp(fin(S.mouseSens, 1), 0.2, 3);
    for (const k of ['shake', 'numbers', 'mouseLook', 'autoCam']) S[k] = S[k] !== false;
    S.fps = S.fps === true;
    const M = plain(d.meta) ? d.meta : (d.meta = defaults().meta);
    M.stardust = nonNegInt(M.stardust);
    M.upgrades = plain(M.upgrades) ? M.upgrades : {};
    for (const k in M.upgrades) M.upgrades[k] = nonNegInt(M.upgrades[k]);
    M.unlocks = plain(M.unlocks) ? M.unlocks : { blade: true };
    if (typeof M.weapon !== 'string' || !M.weapon) M.weapon = 'blade';
    M.seenIntro = !!M.seenIntro;
    const T = plain(d.stats) ? d.stats : (d.stats = defaults().stats);
    for (const k in defaults().stats) T[k] = Math.max(0, fin(T[k], 0));
    d.souls = cleanSouls(d.souls);
    d.v = 1;
    return d;
  }

  G.save = {
    data: defaults(),
    ok: true,
    cleanSouls,
    sanitize: clean,
    open(owner) {
      if (!/^[a-f0-9]{32}$/.test(owner)) throw new Error('无法确认存档账号，请重新登录。');
      key = LEGACY + ':' + owner;
      this.data = defaults();
      this.ok = true;
      // Never offer an unowned save to the next person on a shared device.
      return this.load();
    },
    load() {
      if (!key) throw new Error('尚未选择存档账号。');
      const ls = window.localStorage;
      let parsed = null, raw = null;
      try { raw = ls.getItem(key); } catch (e) { this.ok = false; }
      if (raw) {
        try { parsed = JSON.parse(raw); } catch (e) {
          // Keep the corrupt original for forensics, then fall back to .bak.
          try { ls.setItem(key + '.corrupt', raw); } catch (e2) { /* storage full/blocked */ }
          this.ok = false;
        }
      }
      if (!plain(parsed)) {
        try {
          const bak = ls.getItem(key + '.bak');
          if (bak) parsed = JSON.parse(bak);
        } catch (e) { parsed = null; }
      }
      this.data = clean(merge(defaults(), plain(parsed) ? parsed : {}));
      if (plain(parsed)) this.ok = true;
      if (this.data.run && !this.validRun(this.data.run)) this.data.run = null;
      return this.data;
    },
    validRun(r) { return r && typeof r.floor === 'number' && r.floor >= 1 && r.floor <= G.TOTAL_FLOORS && Array.isArray(r.relics) && G.WEAPONS[r.weapon]; },
    // Returns whether the save actually landed, so callers can toast honestly.
    write() {
      if (!key) return false;
      try {
        const ls = window.localStorage;
        const prev = ls.getItem(key);
        if (prev) { try { JSON.parse(prev); ls.setItem(key + '.bak', prev); } catch (e) { /* don't overwrite a good .bak with junk */ } }
        ls.setItem(key, JSON.stringify(this.data));
        this.ok = true;
        return true;
      } catch (e) { this.ok = false; return false; }
    },
    reset() { const s = this.data.settings; this.data = defaults(); this.data.settings = s; return this.write(); },
    get settings() { return this.data.settings; },
    get meta() { return this.data.meta; },
    get stats() { return this.data.stats; },
    upg(id) { return this.data.meta.upgrades[id] || 0; },
  };
})();
