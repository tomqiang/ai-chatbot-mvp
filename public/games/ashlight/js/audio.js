// 烬灯 ASHLIGHT — generated sound effects and adaptive music (WebAudio, no assets)
(function () {
  const G = window.G;
  const A = (G.audio = { ctx: null, ready: false, last: {}, intensity: 0, targetIntensity: 0, musicOn: false });
  let master, sfxBus, musicBus, musicLP, comp, noiseBuf, verb, verbSend;
  let duckFactor = 1; // death-silence ducking, multiplied into the music volume

  A.init = function () {
    if (A.ctx || G.TEST) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { A.ctx = new AC(); } catch (e) { return; }
    const c = A.ctx;
    comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    master = c.createGain(); sfxBus = c.createGain(); musicBus = c.createGain();
    musicLP = c.createBiquadFilter(); musicLP.type = 'lowpass'; musicLP.frequency.value = 18000; musicLP.Q.value = 0.9;
    sfxBus.connect(master); musicBus.connect(musicLP); musicLP.connect(master); master.connect(comp); comp.connect(c.destination);
    // cheap reverb: generated impulse
    verb = c.createConvolver();
    const len = c.sampleRate * 2.2, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    verb.buffer = ir;
    verbSend = c.createGain(); verbSend.gain.value = 0.32;
    verbSend.connect(verb); verb.connect(master);
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    A.applyVolumes();
    A.ready = true;
  };
  A.resume = function () { if (A.ctx && A.ctx.state === 'suspended') A.ctx.resume(); };
  A.applyVolumes = function () {
    if (!A.ctx) return;
    const s = G.save.settings, t = A.ctx.currentTime;
    master.gain.setTargetAtTime(s.master, t, 0.05);
    sfxBus.gain.setTargetAtTime(s.sfx, t, 0.05);
    musicBus.gain.setTargetAtTime(s.music * 0.55 * duckFactor, t, 0.05);
  };

  function env(g, t, a, peak, d, end) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(end || 0.0001, 0.0001), t + a + d);
  }
  function osc(type, f0, f1, t, dur, vol, dest, opts) {
    const c = A.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    if (opts && opts.detune) o.detune.value = opts.detune;
    env(g, t, (opts && opts.a) || 0.005, vol, dur);
    o.connect(g); g.connect(dest || sfxBus);
    if (opts && opts.verb) g.connect(verbSend);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  function noise(t, dur, vol, ftype, f0, f1, q, opts) {
    const c = A.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf; s.loop = true;
    f.type = ftype || 'lowpass'; f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
    f.Q.value = q || 1;
    env(g, t, (opts && opts.a) || 0.004, vol, dur);
    s.connect(f); f.connect(g); g.connect((opts && opts.dest) || sfxBus);
    if (opts && opts.verb) g.connect(verbSend);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  const SFX = {
    swing(p) { const t = A.ctx.currentTime; noise(t, 0.16, 0.22 * (p || 1), 'bandpass', 900, 3800, 2.2); osc('sine', 420, 180, t, 0.1, 0.05); },
    heavySwing() { const t = A.ctx.currentTime; noise(t, 0.3, 0.3, 'bandpass', 300, 1800, 1.4); osc('triangle', 160, 60, t, 0.25, 0.12); },
    hit(p) { const t = A.ctx.currentTime; const k = p || 1; osc('sine', 180 * k, 50, t, 0.12, 0.35); noise(t, 0.07, 0.25, 'highpass', 2500, 1200, 0.8); osc('square', 900 * k, 300, t, 0.04, 0.05); },
    crit() { const t = A.ctx.currentTime; osc('sine', 220, 45, t, 0.18, 0.45); noise(t, 0.12, 0.3, 'bandpass', 4000, 1500, 1.5); osc('triangle', 1400, 2200, t, 0.08, 0.08, null, { verb: true }); },
    hurt() { const t = A.ctx.currentTime; osc('sawtooth', 220, 70, t, 0.25, 0.22); noise(t, 0.2, 0.25, 'lowpass', 1800, 300, 1); },
    dash() { const t = A.ctx.currentTime; noise(t, 0.22, 0.22, 'bandpass', 600, 3000, 1.2, { a: 0.02 }); },
    bolt() { const t = A.ctx.currentTime; osc('square', 880, 1760, t, 0.08, 0.06); osc('sine', 660, 220, t, 0.14, 0.12, null, { verb: true }); },
    enemyShot() { const t = A.ctx.currentTime; osc('triangle', 520, 260, t, 0.12, 0.07); },
    boom(p) { const t = A.ctx.currentTime; const k = p || 1; noise(t, 0.6 * k, 0.5, 'lowpass', 1600, 80, 0.8, { verb: true }); osc('sine', 110, 30, t, 0.5 * k, 0.5); },
    pickup(n) { // embers picked up in a quick chain climb a pentatonic scale
      const t = A.ctx.currentTime, steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
      const f = 880 * Math.pow(2, steps[Math.min(steps.length - 1, n | 0)] / 12) * (1 + (Math.random() - 0.5) * 0.01);
      osc('sine', f, f * 1.25, t, 0.08, 0.07); osc('triangle', f * 2, f * 2, t + 0.015, 0.05, 0.02);
    },
    heal() { const t = A.ctx.currentTime; [523, 659, 784].forEach((f, i) => osc('sine', f, f, t + i * 0.06, 0.3, 0.1, null, { verb: true })); },
    relic() { const t = A.ctx.currentTime; [392, 494, 587, 784, 988].forEach((f, i) => osc('triangle', f, f, t + i * 0.07, 0.5, 0.09, null, { verb: true })); },
    nova() { const t = A.ctx.currentTime; noise(t, 0.6, 0.35, 'bandpass', 200, 4000, 1.5, { verb: true }); osc('sine', 80, 400, t, 0.4, 0.3); },
    door(open) { const t = A.ctx.currentTime; osc('sawtooth', open ? 80 : 120, open ? 160 : 60, t, 0.5, 0.12, null, { verb: true }); osc('sine', open ? 330 : 220, open ? 440 : 165, t, 0.5, 0.08, null, { verb: true }); },
    die(p) { const t = A.ctx.currentTime, k = Math.max(0.2, Math.min(2.5, p || 1)); osc('triangle', 300 / Math.sqrt(k), 60, t, 0.25 * k, 0.12 * k); noise(t, 0.2 * k, 0.12 * k, 'lowpass', 1200, 200); },
    roar() { const t = A.ctx.currentTime; for (let i = 0; i < 4; i++) osc('sawtooth', 55 + i * 3, 38, t, 1.4, 0.12, null, { detune: i * 9, a: 0.15, verb: true }); noise(t, 1.2, 0.25, 'lowpass', 600, 120, 2, { a: 0.1 }); },
    ui() { const t = A.ctx.currentTime; osc('sine', 660, 990, t, 0.07, 0.06); osc('sine', 1320, 1320, t + 0.03, 0.05, 0.025); },
    pop() { const t = A.ctx.currentTime; osc('sine', 700, 1500, t, 0.09, 0.07); osc('triangle', 1800, 2400, t + 0.02, 0.05, 0.03); },
    boop() { const t = A.ctx.currentTime; osc('sine', 520, 360, t, 0.12, 0.08); },
    cheer() { const t = A.ctx.currentTime; [523, 659, 784, 1047, 1319].forEach((f, i) => osc('triangle', f, f * 1.01, t + i * 0.055, 0.28, 0.07, null, { verb: true })); noise(t + 0.25, 0.25, 0.06, 'highpass', 5000, 8000, 1); },
    squeak() { const t = A.ctx.currentTime; osc('sine', 1100, 1600, t, 0.06, 0.05); osc('sine', 1600, 1200, t + 0.06, 0.06, 0.04); },
    hug() { const t = A.ctx.currentTime; [392, 523, 659, 784].forEach((f, i) => osc('sine', f, f, t + i * 0.08, 0.45, 0.07, null, { verb: true })); },
    deny() { const t = A.ctx.currentTime; osc('square', 200, 140, t, 0.12, 0.06); },
    // shield block: a metallic clang (two inharmonic partials ringing out) over a short thud
    block() { const t = A.ctx.currentTime; osc('triangle', 1530, 1480, t, 0.32, 0.09, null, { verb: true }); osc('sine', 2370, 2300, t, 0.22, 0.05); osc('square', 640, 560, t, 0.06, 0.05); osc('sine', 140, 60, t, 0.12, 0.3); noise(t, 0.06, 0.25, 'bandpass', 3500, 2000, 2); },
    zap() { const t = A.ctx.currentTime; noise(t, 0.15, 0.25, 'highpass', 3000, 6000, 1); osc('square', 1200, 300, t, 0.12, 0.05); },
    telegraph() { const t = A.ctx.currentTime; osc('sine', 300, 600, t, 0.35, 0.09, null, { a: 0.1 }); },
    step() { const t = A.ctx.currentTime; noise(t, 0.05, 0.04, 'lowpass', 500, 200, 1); },
    portal() { const t = A.ctx.currentTime; [262, 330, 392, 523, 659].forEach((f, i) => osc('sine', f, f * 2, t + i * 0.05, 0.8, 0.07, null, { verb: true })); },
    flaskEmpty() { SFX.deny(); },
    bell(p) { const t = A.ctx.currentTime, f = 196 * (p || 1); [[1, 0.11, 2.8], [2.76, 0.05, 1.7], [5.4, 0.03, 1.0], [2, 0.05, 2.2]].forEach(([m, v, d]) => osc('sine', f * m, f * m * 0.995, t, d, v, null, { verb: true })); noise(t, 0.08, 0.05, 'bandpass', 2400, 1800, 3); },
    laser() { const t = A.ctx.currentTime; osc('sawtooth', 110, 90, t, 0.9, 0.08, null, { a: 0.1, verb: true }); noise(t, 0.9, 0.12, 'bandpass', 2000, 900, 4, { a: 0.1 }); },
  };
  let dangerNow = 0;
  A.setDanger = function (d) {
    if (!A.ctx || !musicLP || Math.abs(d - dangerNow) < 0.03) return;
    dangerNow = d;
    musicLP.frequency.setTargetAtTime(18000 * Math.pow(600 / 18000, d), A.ctx.currentTime, 0.25);
  };
  A.play = function (name, p) {
    if (!A.ready || !SFX[name]) return;
    const now = A.ctx.currentTime;
    if (A.last[name] && now - A.last[name] < 0.035) return;
    A.last[name] = now;
    try { SFX[name](p); } catch (e) { /* audio must never break the game */ }
  };

  // ---------------- generative music ----------------
  let mus = null;
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  A.setMusic = function (biome, mode) {
    if (!A.ready) return;
    const key = biome.id + ':' + mode;
    if (mus && mus.key === key) return;
    A.stopMusic();
    const c = A.ctx, t = c.currentTime;
    const m = biome.music;
    const bus = c.createGain(); bus.gain.setValueAtTime(0.0001, t); bus.gain.exponentialRampToValueAtTime(1, t + 2.5); bus.connect(musicBus);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.7; lp.connect(bus);
    const drones = [];
    [0, 7, 12].forEach((iv, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = i === 2 ? 'triangle' : 'sawtooth'; o.frequency.value = mtof(m.root - 12 + iv); o.detune.value = (i - 1) * 6;
      g.gain.value = i === 2 ? 0.05 : 0.06; o.connect(g); g.connect(lp); o.start(t); drones.push(o);
    });
    const lfo = c.createOscillator(), lfoG = c.createGain();
    lfo.frequency.value = 0.07; lfoG.gain.value = 380; lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start(t);
    const percBus = c.createGain(); percBus.gain.value = 0; percBus.connect(bus);
    mus = { key, bus, lp, drones, lfo, percBus, m, mode, step: 0, next: t + 0.2, timer: null };
    mus.timer = setInterval(schedule, 90);
  };
  A.stopMusic = function () {
    if (!mus || !A.ctx) return;
    const old = mus; mus = null;
    clearInterval(old.timer);
    const t = A.ctx.currentTime;
    old.bus.gain.cancelScheduledValues(t);
    old.bus.gain.setValueAtTime(Math.max(old.bus.gain.value, 0.0001), t);
    old.bus.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    setTimeout(() => { old.drones.forEach((o) => o.stop()); old.lfo.stop(); old.bus.disconnect(); }, 1400);
  };
  // death silence: pull the music down (factor 0..1) without stopping the scheduler, so
  // respawning is just restoreMusic(). Souls mode should call duckMusic(0.08) when Bubu dies
  // and restoreMusic() on respawn (or stopMusic() for a full stop; setMusic then restarts it).
  A.duckMusic = function (factor) {
    duckFactor = Math.max(0, Math.min(1, factor == null ? 0.1 : factor));
    if (A.ctx && musicBus) A.applyVolumes();
  };
  A.restoreMusic = function () { A.duckMusic(1); };
  function schedule() {
    if (!mus || !A.ctx) return;
    const c = A.ctx;
    A.intensity = G.damp(A.intensity, A.targetIntensity, 1.5, 0.09);
    const boss = mus.mode === 'boss';
    const inten = boss ? 1 : A.intensity;
    mus.percBus.gain.setTargetAtTime(inten * 0.9, c.currentTime, 0.3);
    mus.lp.frequency.setTargetAtTime(700 + inten * 1600, c.currentTime, 0.5);
    const spb = 60 / (mus.m.tempo * (boss ? 1.25 : 1)) / 2; // eighth notes
    if (mus.next < c.currentTime - spb) { // fell behind (hitch, background tab): drop the backlog, don't burst-schedule it
      mus.step += Math.floor((c.currentTime - mus.next) / spb);
      mus.next = c.currentTime + 0.06;
    }
    while (mus.next < c.currentTime + 0.3) {
      const t = mus.next, s = mus.step, sc = mus.m.scale;
      // bell arpeggio
      if (mus.mode !== 'menu' || s % 2 === 0) {
        if ((s % 4 === 0 && Math.random() < 0.75) || Math.random() < 0.18 + inten * 0.25) {
          const deg = sc[(s * 3 + Math.floor(Math.random() * 3)) % sc.length];
          const oct = Math.random() < 0.3 ? 24 : 12;
          const f = mtof(mus.m.root + oct + deg);
          const o = c.createOscillator(), g = c.createGain();
          o.type = 'sine'; o.frequency.value = f;
          env(g, t, 0.01, 0.07, 1.6);
          o.connect(g); g.connect(mus.bus); g.connect(verbSend); o.start(t); o.stop(t + 1.8);
        }
      }
      // percussion layer (combat)
      if (inten > 0.05) {
        if (s % 4 === 0 || (boss && s % 8 === 6)) { // kick
          const o = c.createOscillator(), g = c.createGain();
          o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.18);
          env(g, t, 0.003, 0.5, 0.22); o.connect(g); g.connect(mus.percBus); o.start(t); o.stop(t + 0.3);
        }
        if (s % 2 === 1 || (boss && Math.random() < 0.3)) { // hat
          const sN = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
          sN.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = 7000;
          env(g, t, 0.002, s % 4 === 3 ? 0.08 : 0.04, 0.05);
          sN.connect(f); f.connect(g); g.connect(mus.percBus); sN.start(t, Math.random() * 0.5); sN.stop(t + 0.1);
        }
        if (s % 8 === 4) { // snare
          const sN = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
          sN.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
          env(g, t, 0.002, 0.18, 0.16);
          sN.connect(f); f.connect(g); g.connect(mus.percBus); g.connect(verbSend); sN.start(t, Math.random() * 0.5); sN.stop(t + 0.25);
        }
        if (s % 2 === 0) { // bass pulse
          const deg = mus.m.scale[[0, 0, 3, 2][Math.floor(s / 8) % 4] % mus.m.scale.length];
          const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
          o.type = 'sawtooth'; o.frequency.value = mtof(mus.m.root - 12 + deg);
          f.type = 'lowpass'; f.frequency.value = 400;
          env(g, t, 0.005, 0.12, spb * 1.6);
          o.connect(f); f.connect(g); g.connect(mus.percBus); o.start(t); o.stop(t + spb * 2);
        }
      }
      mus.next += spb; mus.step++;
    }
  }
})();
