// 烬灯 ASHLIGHT round 2 stage 2 — animation upgrade.
// KayKit Character Animations (Rig_Medium, CC0) share the NPC/skeleton skeleton, so clips
// clone by bone name with no retargeting. Quaternius UAL (CC0) has a different skeleton:
// its clips go through Babylon AnimatorAvatar retargeting, guarded — if anything fails the
// target keeps its KayKit idle. Pack: assets/next/animations.json (scripts/ashlight-anim-pack.mjs).
(function () {
  const G = window.G;
  const N = G.next;
  const R2 = (G.r2 = G.r2 || {});
  const A = (R2.anim = { lib: {}, ualLib: {}, ready: false, ualReady: false });

  // clip durations (seconds, from the source files) for AI/TEST timing
  A.CLIPS = {
    Idle_A: 1.067, Idle_B: 2.133, Interact: 1.3, PickUp: 1.3, Hit_A: 0.667, Hit_B: 0.867,
    Death_A: 0.8, Throw: 1.367, Use_Item: 1.6, Walking_A: 1.067, Walking_B: 1.067,
    Running_A: 0.8, Dodge_Forward: 0.4, Dodge_Backward: 0.4, Dodge_Left: 0.4, Dodge_Right: 0.4,
    Waving: 2.133, Cheering: 1.667, Sit_Chair_Idle: 3.6, Hammering: 2.667, Working_A: 1.5,
    Holding_A: 1.0, Skeletons_Death_Resurrect: 2.7, Skeletons_Taunt_Longer: 3.0,
    Melee_Dualwield_Attack_Slice: 1.167, Melee_Unarmed_Attack_Punch_A: 1.167,
    Melee_2H_Attack_Spin: 2.4, Ranged_Bow_Draw: 1.333, Ranged_Bow_Release: 1.333,
    Zombie_Idle_Loop: 1.333, Zombie_Walk_Fwd_Loop: 1.333, Zombie_Scratch: 1.8,
    Sword_Regular_A: 0.433, Sword_Regular_B: 0.533, Sword_Regular_C: 2.0,
    Idle_Lantern_Loop: 2.5, Roll: 1.467,
  };
  if (G.rig) Object.assign(G.rig.CLIPS, A.CLIPS);

  const UAL_MAP = {
    root: 'root', pelvis: 'hips', spine_01: 'spine', spine_03: 'chest', Head: 'head',
    upperarm_l: 'upperarm.l', lowerarm_l: 'lowerarm.l', hand_l: 'hand.l',
    upperarm_r: 'upperarm.r', lowerarm_r: 'lowerarm.r', hand_r: 'hand.r',
    thigh_l: 'upperleg.l', calf_l: 'lowerleg.l', foot_l: 'foot.l', ball_l: 'toes.l',
    thigh_r: 'upperleg.r', calf_r: 'lowerleg.r', foot_r: 'foot.r', ball_r: 'toes.r',
  };
  A.UAL_MAP = UAL_MAP;

  function fromB64(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  A.load = async function () {
    if (G.TEST || A.ready || !window.BABYLON || !BABYLON.LoadAssetContainerAsync || !G.scene) return false;
    A.ready = true;
    try {
      const r = await fetch('assets/next/animations.json');
      if (!r.ok) return false;
      const pack = await r.json();
      const opts = { pluginExtension: '.glb' };
      const kc = await BABYLON.LoadAssetContainerAsync(fromB64(pack.kaykit), G.scene, opts);
      for (const g of kc.animationGroups) {
        A.lib[g.name] = g;
        if (G.rig && !G.rig.lib[g.name]) G.rig.lib[g.name] = g; // skeletons can borrow the new clips too
      }
      A._kc = kc;
      try {
        const uc = await BABYLON.LoadAssetContainerAsync(fromB64(pack.ual), G.scene, opts);
        // source hierarchy must exist in-scene for AnimatorAvatar; keep it invisible
        uc.addAllToScene();
        for (const n of uc.rootNodes) n.setEnabled(false);
        for (const g of uc.animationGroups) A.ualLib[g.name] = g;
        A._uc = uc; A.ualReady = true;
      } catch (e) { console.warn('UAL animation pack skipped', e); }
      return true;
    } catch (e) { console.warn('animation pack skipped', e); return false; }
  };

  // Play a KayKit clip on a spawned model entry (next-assets entry with .nodes Map).
  A.playOn = function (entry, clip, loop) {
    if (!entry || !entry.nodes) return false;
    entry._clips = entry._clips || {};
    let g = entry._clips[clip];
    if (!g) {
      const src = A.lib[clip] || (G.rig && G.rig.lib[clip]);
      if (!src) return false;
      g = src.clone(entry.key + '_' + clip, (t) => entry.nodes.get(t.name) || null);
      g.targetedAnimations.slice().forEach((ta) => { if (!ta.target) g.removeTargetedAnimation(ta.animation); });
      g.enableBlending = true; g.blendingSpeed = 0.12;
      entry._clips[clip] = g;
    }
    if (entry.playing && entry.playing !== g) entry.playing.stop();
    if (entry.borrowed && entry.borrowed !== g) entry.borrowed.stop();
    g.start(loop !== false);
    entry.playing = g; entry.clip = clip; entry._paused = false;
    return true;
  };

  // Retarget a UAL clip onto a Rig_Medium entry via AnimatorAvatar. Guarded: any failure
  // leaves the current animation untouched and returns false.
  A.playUAL = function (entry, clip, loop) {
    if (!entry || !A.ualReady || !BABYLON.AnimatorAvatar) return false;
    entry._clips = entry._clips || {};
    const cacheKey = 'ual:' + clip;
    try {
      let g = entry._clips[cacheKey];
      if (!g) {
        const src = A.ualLib[clip];
        if (!src) return false;
        const avatar = new BABYLON.AnimatorAvatar(entry.key + '_avatar', entry.root);
        g = avatar.retargetAnimationGroup(src, {
          mapNodeNames: UAL_MAP, rootNodeName: 'root', fixRootPosition: true,
        });
        if (!g) return false;
        g.enableBlending = true; g.blendingSpeed = 0.12;
        entry._clips[cacheKey] = g;
      }
      if (entry.playing && entry.playing !== g) entry.playing.stop();
      if (entry.borrowed && entry.borrowed !== g) entry.borrowed.stop();
      g.start(loop !== false);
      entry.playing = g; entry.clip = clip; entry._paused = false;
      return true;
    } catch (e) { console.warn('UAL retarget failed for', clip, e); return false; }
  };

  // NPC ambient behaviour: work/idle cycles, wave when Bubu comes close.
  const NPC_ACTS = {
    npc_mage: [['Hammering', 7], ['Working_A', 6], ['Idle_B', 4]],
    npc_rogue: [['Holding_A', 5], ['Idle_B', 5], ['PickUp', 2]],
    npc_knight: [['Idle_B', 7], ['Holding_A', 5]],
  };
  A.npcTick = function (dt) {
    if (!A.ready || !N.assets || !N.assets.roots) return;
    for (const e of N.assets.roots) {
      const acts = NPC_ACTS[e.key];
      if (!acts || e._paused) continue;
      const near = G.hero && Math.hypot(G.hero.x - e.x, G.hero.z - e.z) < 7;
      e._actT = (e._actT || 0) - dt;
      if (near && !e._waved) {
        e._waved = true; e._actT = 2.4;
        if (!A.playOn(e, 'Waving', false)) A.playOn(e, 'Idle_B', true);
        continue;
      }
      if (!near) e._waved = false;
      if (e._actT <= 0) {
        e._actI = ((e._actI || 0) + 1) % acts.length;
        const [clip, dur] = acts[e._actI];
        e._actT = dur;
        A.playOn(e, clip, true);
      }
    }
    // the graveyard kenney ghost drifts with the UAL zombie idle when retargeting works
    const ghost = N.assets.roots.find((e) => e.key === 'kenney_ghost');
    if (ghost && A.ualReady && !ghost._ualTried) {
      ghost._ualTried = true;
      // kenney ghost has no Rig_Medium bones; retarget targets its own nodes by map only
      // if names match — they don't, so this intentionally falls back to its idle.
      A.playUAL(ghost, 'Zombie_Idle_Loop', true);
    }
  };

  // Bubu squash-and-stretch: anticipation stretch on windup, squash on strike/landing/hurt.
  // hero.js animate() owns body position/rotation, never scale, so layering scale is safe.
  A.heroSquash = function () {
    const H = G.hero;
    if (!H || !H.body || G.TEST) return;
    let sq = 0;
    if (H.act === 'atk' && H.move) {
      const k = H.actT / H.move.dur, h0 = H.move.hit[0] / H.move.dur;
      sq = k < h0 ? -0.1 * (k / Math.max(h0, 0.01)) : 0.12 * Math.max(0, 1 - (k - h0) / 0.25);
    } else if (H.act === 'roll' && H.roll) {
      const k = H.actT / H.roll.dur;
      sq = k > 0.8 ? 0.14 * Math.sin((k - 0.8) / 0.2 * Math.PI) : -0.06 * Math.sin(k * Math.PI);
    } else if (H.act === 'hurt' || H.act === 'stagger') sq = 0.1;
    else if (H.act === 'free') sq = Math.sin(performance.now() / 1000 * 2.2) * 0.015; // breathing
    H.body.scaling.set(1 + sq * 0.7, 1 - sq, 1 + sq * 0.7);
  };

  // hook into the per-frame tick + souls entry
  const _tick = N.tick;
  N.tick = function (dt, L) { _tick(dt, L); A.npcTick(dt); A.heroSquash(); };
  const _start = G.souls.start;
  G.souls.start = function (newGame, trialPhase, owl) {
    _start(newGame, trialPhase, owl);
    A.load();
  };
  G.on('gesture', () => A.load());
})();
