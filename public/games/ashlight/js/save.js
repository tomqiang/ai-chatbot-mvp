// 烬灯 ASHLIGHT — localStorage persistence
(function () {
  const G = window.G;
  const LEGACY = 'ashlight.save.v1';
  let key = null;

  function defaults() {
    return {
      v: 1,
      settings: { master: 0.8, music: 0.55, sfx: 0.8, quality: 'medium', shake: true, numbers: true, fps: false, view: 'mid' },
      meta: { stardust: 0, upgrades: {}, unlocks: { blade: true }, weapon: 'blade', seenIntro: false },
      stats: { runs: 0, wins: 0, deaths: 0, bestFloor: 0, kills: 0, bossKills: 0, playTime: 0, fastestWin: 0 },
      run: null,
    };
  }

  function merge(base, over) {
    if (!over || typeof over !== 'object') return base;
    for (const k in base) {
      if (over[k] === undefined) continue;
      if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) base[k] = merge(base[k], over[k]);
      else base[k] = over[k];
    }
    // keep extra keys of nested maps (upgrades, unlocks)
    for (const k in over) if (base[k] === undefined) base[k] = over[k];
    return base;
  }

  G.save = {
    data: defaults(),
    ok: true,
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
      try {
        const raw = window.localStorage.getItem(key);
        if (raw) this.data = merge(defaults(), JSON.parse(raw));
      } catch (e) { this.ok = false; this.data = defaults(); }
      if (this.data.run && !this.validRun(this.data.run)) this.data.run = null;
      return this.data;
    },
    validRun(r) { return r && typeof r.floor === 'number' && r.floor >= 1 && r.floor <= G.TOTAL_FLOORS && Array.isArray(r.relics) && G.WEAPONS[r.weapon]; },
    write() {
      if (!key) return;
      try { window.localStorage.setItem(key, JSON.stringify(this.data)); this.ok = true; }
      catch (e) { this.ok = false; }
    },
    reset() { const s = this.data.settings; this.data = defaults(); this.data.settings = s; this.write(); },
    get settings() { return this.data.settings; },
    get meta() { return this.data.meta; },
    get stats() { return this.data.stats; },
    upg(id) { return this.data.meta.upgrades[id] || 0; },
  };
})();
