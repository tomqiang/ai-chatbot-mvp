// 烬灯 ASHLIGHT — souls mode enemies: animated skeletons (KayKit, CC0) and the boss 守灯人
// Each foe is a rig.js character driven by a small state machine. Attacks are data: a clip, the part of it that
// hurts (hit), how far it reaches, how wide it swings, how long the foe keeps turning toward Bubu before committing.
(function () {
  const G = window.G;
  const V3 = BABYLON.Vector3;
  const F = (G.foes = { list: [], shots: [], boss: null });
  const C = () => G.rig.CLIPS;

  // ---------------------------------------------------------------- definitions
  // hit: [from, to] as fractions of the clip; track: fraction of the clip during which the foe still turns to Bubu
  const A = (o) => Object.assign({ spd: 1, arc: 80, reach: 2.3, range: 2.6, min: 0, track: 0.25, turn: 2.6, lunge: 0, lungeAt: [0.25, 0.5], weight: 1, cd: 0, knock: 7 }, o);
  F.DEFS = {
    minion: {
      name: '骷髅兵', body: 'Skeleton_Minion', right: 'Skeleton_Blade', scale: 1.0, hp: 75, poise: 18, souls: 40, r: 0.55,
      walk: 1.9, run: 4.4, sight: 13, armor: false,
      attacks: [
        A({ clip: '1H_Melee_Attack_Chop', spd: 0.92, dmg: 12, hit: [0.42, 0.55], reach: 2.2, arc: 70, lunge: 1.6, weight: 3 }),
        A({ clip: '1H_Melee_Attack_Slice_Diagonal', spd: 0.95, dmg: 11, hit: [0.36, 0.5], reach: 2.2, arc: 100, lunge: 1.2, weight: 2 }),
        A({ clip: '1H_Melee_Attack_Stab', spd: 1.05, dmg: 15, hit: [0.4, 0.5], reach: 2.6, arc: 40, range: 3.6, lunge: 2.8, weight: 1, cd: 3 }),
      ],
    },
    warrior: {
      name: '骷髅战士', body: 'Skeleton_Warrior', right: 'Skeleton_Axe', left: 'Skeleton_Shield_Large_A', scale: 1.12, hp: 170, poise: 44, souls: 120, r: 0.65,
      walk: 1.7, run: 3.6, sight: 13, armor: true, block: 0.5, turn: 2.2,
      attacks: [
        A({ clip: '1H_Melee_Attack_Chop', spd: 0.85, dmg: 22, hit: [0.43, 0.56], reach: 2.5, arc: 70, lunge: 1.8, weight: 3 }),
        A({ clip: '1H_Melee_Attack_Slice_Horizontal', spd: 0.88, dmg: 19, hit: [0.4, 0.56], reach: 2.6, arc: 150, lunge: 1.2, weight: 2 }),
        A({ clip: 'Block_Attack', spd: 1.0, dmg: 14, hit: [0.3, 0.45], reach: 2.0, arc: 70, range: 2.2, knock: 13, weight: 1 }),
        A({ clip: '1H_Melee_Attack_Jump_Chop', spd: 0.9, dmg: 28, hit: [0.5, 0.62], reach: 2.6, arc: 60, range: 6.5, min: 3.5, lunge: 4.5, lungeAt: [0.2, 0.5], weight: 1.2, cd: 5 }),
      ],
    },
    rogue: {
      name: '骷髅弩手', body: 'Skeleton_Rogue', right: 'Skeleton_Crossbow', scale: 1.0, hp: 60, poise: 14, souls: 70, r: 0.55,
      walk: 2.0, run: 4.0, sight: 18, armor: false, ranged: { keep: [6, 12], clip: 'Ranged_Bow_Release', at: 0.4, dmg: 12, speed: 17, cd: 3.0 },
      attacks: [A({ clip: 'Unarmed_Melee_Attack_Kick', spd: 1.0, dmg: 12, hit: [0.35, 0.5], reach: 2.0, arc: 70, knock: 14, weight: 1 })],
      dodge: 0.45,
    },
    mage: {
      name: '骷髅术士', body: 'Skeleton_Mage', right: 'Skeleton_Staff', scale: 1.0, hp: 65, poise: 14, souls: 110, r: 0.55,
      walk: 1.6, run: 3.2, sight: 17, armor: false, ranged: { keep: [7, 13], clip: 'Spellcast_Shoot', at: 0.5, dmg: 18, speed: 8.5, cd: 3.4, orb: true },
      summon: { clip: 'Spellcast_Summon', every: 16, n: 2 },
      attacks: [A({ clip: '1H_Melee_Attack_Chop', spd: 1.0, dmg: 14, hit: [0.42, 0.55], reach: 2.2, arc: 70, weight: 1 })],
    },
    // 重型霸体: slow, armoured, huge poise; long recovery after each swing is the opening to circle behind it
    brute: {
      name: '蛮力骨卫', body: 'Skeleton_Warrior', right: 'Skeleton_Axe', scale: 1.45, hp: 380, poise: 90, souls: 260, r: 0.85,
      walk: 1.5, run: 3.0, sight: 13, armor: true, turn: 1.7,
      attacks: [
        A({ clip: '2H_Melee_Attack_Chop', spd: 0.62, dmg: 34, hit: [0.46, 0.58], reach: 3.2, arc: 70, range: 3.4, lunge: 1.2, shock: { r: 2.6, dmg: 14 }, weight: 3, track: 0.2, knock: 12 }),
        A({ clip: '2H_Melee_Attack_Slice', spd: 0.6, dmg: 30, hit: [0.42, 0.56], reach: 3.3, arc: 150, range: 3.4, lunge: 1.0, weight: 2, track: 0.2, knock: 11 }),
        A({ clip: '1H_Melee_Attack_Jump_Chop', spd: 0.65, dmg: 38, hit: [0.5, 0.62], reach: 3.0, arc: 70, range: 7, min: 3.5, lunge: 4.2, lungeAt: [0.2, 0.5], shock: { r: 2.8, dmg: 16 }, weight: 1, cd: 6, track: 0.15, knock: 13 }),
      ],
    },
    // 快速突进: dual blades, fast chains and a lunging stab; sidesteps incoming swings, but hp/poise are thin
    assassin: {
      name: '影刺骷髅', body: 'Skeleton_Rogue', right: 'Skeleton_Blade', left: 'Skeleton_Blade', scale: 0.95, hp: 85, poise: 16, souls: 150, r: 0.5,
      walk: 2.4, run: 5.6, sight: 15, armor: false, turn: 3.4, dodge: 0.5,
      attacks: [
        A({ clip: 'Melee_Dualwield_Attack_Slice', spd: 1.75, dmg: 13, hit: [0.32, 0.46], reach: 2.3, arc: 100, lunge: 1.4, weight: 3 }),
        A({ clip: '1H_Melee_Attack_Slice_Horizontal', spd: 1.45, dmg: 12, hit: [0.34, 0.48], reach: 2.3, arc: 130, lunge: 1.2, weight: 2 }),
        A({ clip: '1H_Melee_Attack_Stab', spd: 1.35, dmg: 18, hit: [0.36, 0.48], reach: 3.0, arc: 40, range: 5.5, min: 2, lunge: 4.5, lungeAt: [0.15, 0.4], weight: 2, cd: 2.5, track: 0.2 }),
      ],
    },
    // 自爆: runs in, stops and lights its core for 1.2s (glowing, beeping, ring shown), then explodes.
    // Killing it during the fuse stops the blast; the fuse itself does not move or flinch.
    exploder: {
      name: '烬爆骷髅', body: 'Skeleton_Minion', scale: 0.9, hp: 45, poise: 10, souls: 90, r: 0.5,
      walk: 2.2, run: 5.0, sight: 14, armor: false, turn: 2.6,
      fuse: { range: 2.6, time: 1.2, radius: 3.4, dmg: 34 },
      attacks: [],
    },
    owl: {
      name:'蚀月天鸮', title:'星穹之主', scale:3.1, hp:1680, poise:118, souls:3800, r:2.28,
      armor:true, boss:true, attacks:[],
    },
    boss: {
      name: '守灯人', title: '骨王', body: 'Skeleton_Warrior', right: 'Skeleton_Axe', scale: 2.35, hp: 1750, poise: 120, souls: 3000, r: 1.5,
      walk: 2.3, run: 5.2, sight: 40, armor: true, boss: true, turn: 1.8,
      attacks: [
        A({ clip: '2H_Melee_Attack_Chop', spd: 0.82, dmg: 44, hit: [0.43, 0.52], reach: 4.3, arc: 60, range: 4.4, lunge: 1.5, shock: { r: 3.2, dmg: 16 }, weight: 3 }),
        A({ clip: '2H_Melee_Attack_Slice', spd: 0.8, dmg: 42, hit: [0.4, 0.56], reach: 4.8, arc: 170, range: 4.6, lunge: 1.2, weight: 3 }),
        A({ clip: '2H_Melee_Attack_Stab', spd: 0.85, dmg: 46, hit: [0.4, 0.5], reach: 4.0, arc: 40, range: 8.5, min: 3, lunge: 6.5, lungeAt: [0.28, 0.48], weight: 2 }),
        A({ clip: '2H_Melee_Attack_Spin', spd: 0.85, dmg: 26, hits: [[0.24, 0.36], [0.44, 0.56], [0.64, 0.76]], reach: 4.5, arc: 360, range: 4.2, lunge: 3.5, lungeAt: [0.2, 0.8], weight: 1.4, cd: 7 }),
        A({ clip: '1H_Melee_Attack_Jump_Chop', spd: 0.72, dmg: 50, hit: [0.53, 0.62], reach: 3.6, arc: 70, range: 14, min: 6, lunge: 0, leap: true, lungeAt: [0.18, 0.52], shock: { r: 4.4, dmg: 22 }, weight: 1.6, cd: 6, track: 0.2 }),
        A({ clip: 'Unarmed_Melee_Attack_Kick', spd: 0.9, dmg: 24, hit: [0.36, 0.5], reach: 3.4, arc: 90, range: 3.0, knock: 20, weight: 1, cd: 4 }),
      ],
    },
  };

  // ---------------------------------------------------------------- spawning
  F.init = function (scene) {
    F.scene = scene;
    F.boltMat = G.glowMat(scene, 'foe_bolt_glow', G.hex('#ffd9a0'), 1.2);
    F.orbMat = G.glowMat(scene, 'foe_orb_glow', G.hex('#b77dff'), 1.8);
  };
  F.clear = function () {
    for (const f of F.list) { if (f.marks) endVigil(f); f.inst.dispose(); }
    for (const s of F.shots) s.mesh.dispose();
    F.list = []; F.shots = []; F.boss = null;
  };
  // o: { type, x, z, facing, room, ambush, summoned }
  F.spawn = function (o) {
    const def = F.DEFS[o.type];
    const inst = o.type === 'owl' ? G.owl.make(F.scene) : G.rig.make({ body: def.body, scale: def.scale, right: def.right, left: def.left });
    const f = {
      type: o.type, def, inst, x: o.x, z: o.z, r: def.r, facing: o.facing || 0, homeX: o.x, homeZ: o.z, homeF: o.facing || 0, room: o.room,
      hp: def.hp, maxHp: def.hp, poise: def.poise, poiseT: 0, alive: true, state: o.ambush ? 'buried' : 'idle', t: 0, aggro: false,
      kx: 0, kz: 0, atk: null, hitDone: 0, cd: {}, rangedCd: 1 + Math.random() * 1.5, summonCd: 6, thinkT: Math.random(), strafeDir: 1,
      loco: '', speed: 0, phase: 1, chain: 0, summoned: !!o.summoned, deadT: 0, blockT: 0, glint: false, spawnT: 0,
      blockChain: 0, blockChainT: 0, dodgeCd: 0, dodgeAng: 0, lastClip: null, beepT: 0,
    };
    f.inst.root.position.set(f.x, 0, f.z); f.inst.root.rotation.y = f.facing;
    if (f.state === 'buried') { f.inst.play('Skeletons_Awaken_Floor', { speed: 0.0001, blend: 0 }); f.inst.speed(0); }
    else if (o.summoned) { f.state = 'rise'; f.t = 0; f.inst.play('Skeletons_Death_Resurrect', { speed: 1.6, blend: 0 }); f.aggro = true; }
    else setLoco(f, 'Idle');
    if (!G.TEST) dressFoe(f);
    F.list.push(f);
    if (def.boss) {
      F.boss = f;
      if (!G.TEST && o.type === 'boss') f.crown = makeCrown(f);
    }
    return f;
  };

  // Visual identity for the newer foe types. rig.make offers no tint, so each type gets a few attached
  // parts in the root's local space (height ~1.9*scale): brute = pauldrons/horns/ember core, assassin =
  // cyan eyes + hood, exploder = a pulsing ember core that flares while its fuse burns.
  function dressFoe(f) {
    const scene = F.scene, M = BABYLON.MeshBuilder, sc = f.def.scale;
    const add = (m, mat, x, y, z) => { m.parent = f.inst.root; m.material = mat; m.position.set(x, y, z); m.isPickable = false; f.inst.meshes.push(m); return m; };
    if (f.type === 'brute') {
      const iron = G.stdMat(scene, 'foe_brute_iron', { diffuse: G.hex('#4a4038').scale(0.5), emissive: G.hex('#33291f').scale(0.7), specular: G.hex('#8a7a5f'), specPower: 24 });
      for (const sd of [-1, 1]) {
        const pauldron = add(M.CreateSphere('brutePauldron', { diameter: 0.62 * sc, segments: 10 }, scene), iron, 0.52 * sc * sd, 1.52 * sc, 0);
        pauldron.scaling.set(1, 0.72, 1);
        const horn = add(M.CreateCylinder('bruteHorn', { height: 0.42 * sc, diameterTop: 0, diameterBottom: 0.13 * sc, tessellation: 6 }, scene), iron, 0.3 * sc * sd, 1.98 * sc, -0.05 * sc);
        horn.rotation.z = -0.7 * sd;
      }
      add(M.CreateSphere('bruteCore', { diameter: 0.3 * sc, segments: 10 }, scene), G.glowMat(scene, 'foe_brute_core', G.hex('#ff7a2a'), 1.3), 0, 1.18 * sc, 0.3 * sc);
      if (f.inst.weaponR) f.inst.weaponR.scaling.setAll(1.35);
    } else if (f.type === 'assassin') {
      const eyeM = G.glowMat(scene, 'foe_assassin_eye', G.hex('#5fe8ff'), 1.8);
      for (const sd of [-1, 1]) add(M.CreateSphere('assassinEye', { diameter: 0.075 * sc, segments: 6 }, scene), eyeM, 0.11 * sc * sd, 1.66 * sc, 0.23 * sc);
      const hood = add(M.CreateCylinder('assassinHood', { height: 0.5 * sc, diameterTop: 0.12 * sc, diameterBottom: 0.62 * sc, tessellation: 10 }, scene),
        G.stdMat(scene, 'foe_assassin_hood', { diffuse: G.hex('#173a3e').scale(0.45), emissive: G.hex('#123033').scale(0.7), specular: new BABYLON.Color3(0, 0, 0) }), 0, 1.82 * sc, -0.06 * sc);
      hood.rotation.x = -0.18;
      if (f.inst.weaponR) f.inst.weaponR.scaling.setAll(0.85);
      if (f.inst.weaponL) f.inst.weaponL.scaling.setAll(0.85);
    } else if (f.type === 'exploder') {
      f.coreMesh = add(M.CreateSphere('exploderCore', { diameter: 0.42 * sc, segments: 10 }, scene), G.glowMat(scene, 'foe_exploder_core', G.hex('#ff5a1e'), 1.5), 0, 1.05 * sc, 0.22 * sc);
      const eyeM = G.glowMat(scene, 'foe_exploder_eye', G.hex('#ff3b1e'), 1.8);
      for (const sd of [-1, 1]) add(M.CreateSphere('exploderEye', { diameter: 0.07 * sc, segments: 6 }, scene), eyeM, 0.1 * sc * sd, 1.62 * sc, 0.22 * sc);
      f.fuseMesh = add(M.CreateSphere('exploderSpark', { diameter: 0.13 * sc, segments: 6 }, scene), G.glowMat(scene, 'foe_exploder_spark', G.hex('#ffd36b'), 1.8), 0, 1.92 * sc, 0);
      f.fuseMesh.setEnabled(false);
    }
  }

  // Sun wheel behind the keeper. The lights are also the ammunition for the second phase.
  function makeCrown(f) {
    const scene = F.scene, M = BABYLON.MeshBuilder;
    const wheel = new BABYLON.TransformNode('sunWheel',scene);
    wheel.parent=f.inst.root; wheel.position.set(0,2.95,-0.89);
    const bronze = G.stdMat(scene,'foe_crown',{diffuse:G.hex('#b8773b'),emissive:G.hex('#4b2712'),specular:G.hex('#ffd376')});
    const sun = G.glowMat(scene,'keeperSun',G.hex('#ffab39'),1.15);
    const ember = G.glowMat(scene,'keeperCoal',G.hex('#ff4914'),1.32);
    const set = (m,parent,mat) => {
      m.parent=parent; m.material=mat; m.isPickable=false; return m;
    };
    const rim = (radius,width,mat) => {
      const m = set(M.CreateTorus('halo',{diameter:radius*2,thickness:width,tessellation:72},scene),wheel,mat);
      m.rotation.x=Math.PI/2; return m;
    };
    rim(1.97,0.12,bronze);
    const inner=rim(1.82,0.035,sun), outer=rim(2.08,0.028,sun);
    const pieces = [];
    for (let i=0;i<24;i++) {
      const a=i*Math.PI/12, h=i%3===0 ? 0.81 : 0.34;
      const spike=M.CreateCylinder('ray',{height:h,diameterTop:0,diameterBottom:i%3===0?0.3:0.15,tessellation:4},scene);
      spike.rotation.z=-a; spike.position.set(Math.sin(a)*(1.96+h/2),Math.cos(a)*(1.96+h/2),0);
      pieces.push(spike);
    }
    set(BABYLON.Mesh.MergeMeshes(pieces,true),wheel,bronze);
    const sparks = [];
    for (let i=0;i<8;i++) {
      const a=i*Math.PI/4;
      const jewel=set(M.CreatePolyhedron('sunGem',{type:1,size:0.11},scene),wheel,sun);
      jewel.position.set(Math.sin(a)*1.97,Math.cos(a)*1.97,0.098);
      sparks.push(jewel);
    }
    const lamps = Array.from({length:3}, () => {
      const lamp=set(M.CreateSphere('soulLamp',{diameter:0.48,segments:12},scene),f.inst.root,sun);
      lamp.scaling.y=1.38;
      for (const s of [-1,1]) {
        const cap=set(M.CreateCylinder('cap',{diameterTop:s>0?0.11:0.54,diameterBottom:s>0?0.54:0.11,height:0.16,tessellation:8},scene),lamp,bronze);
        cap.position.y=s*0.21;
      }
      return lamp;
    });
    if (f.inst.weaponR) f.inst.weaponR.scaling.setAll(1.26);
    let clock=0;
    return dt => {
      clock+=dt;
      const burning=f.phase===2, casting=f.state==='vigil';
      const color=burning ? ember : sun;
      wheel.rotation.z += dt*(casting ? 1.55 : burning ? 0.47 : 0.16);
      wheel.position.y=2.95+0.075*Math.sin(clock*1.9);
      const pulse = 1 + 0.025*Math.sin(clock*3);
      wheel.scaling.setAll(f.alive ? pulse : Math.max(0,1-f.deadT*1.7));
      inner.material=outer.material=color;
      for (const jewel of sparks) jewel.material=color;
      lamps.forEach((lamp,i)=>{
        const a=clock*0.81 + i*Math.PI*2/3;
        const mark=f.marks?.[i];
        lamp.setEnabled(f.alive && burning && !mark?.spent);
        if (mark) {
          // Rotate the target into the boss's local space so the drop stays over its warning.
          const dx=mark.x-f.x, dz=mark.z-f.z, sn=Math.sin(f.facing), cs=Math.cos(f.facing);
          const t=G.clamp((f.t-mark.start)/mark.duration,0,1);
          lamp.position.set(dx*cs-dz*sn,0.38+4.4*(1-t*t*t),dx*sn+dz*cs);
        } else lamp.position.set(Math.cos(a)*2.65,2.25+0.42*Math.sin(a*2),Math.sin(a)*1.7);
      });
    };
  }

  function endVigil(f) {
    for (const m of f.marks || []) {
      if (m.cue && m.cue.alive && !m.spent) { m.cue.alive=false; m.cue.root.setEnabled(false); }
    }
    f.marks=null;
  }
  function vigil(f,H) {
    // Snapshot once per lamp. A moving player can escape on foot, even without stamina.
    const i=f.marks.length;
    if (i<3 && f.t>=i*0.86) {
      const duration=i===2 ? 1.05 : 0.82, r=i===2 ? 2.65 : 1.95;
      const {x,z}=H;
      const cue=G.fx.telegraph({x,z,r,time:duration,linger:0.12,color:G.hex('#ff6227').scale(1.45)});
      if (cue) cue.root.position.y=0.135;
      f.marks.push({x,z,r,start:f.t,duration,cue});
      G.audio.play('telegraph',0.7);
    }
    for (const m of f.marks) {
      if (m.spent || f.t<m.start+m.duration) continue;
      m.spent=true;
      G.fx.ring(m.x,m.z,0.1,m.r,0.32,G.hex('#ff8433'),1);
      G.fx.burst(m.x,0.22,m.z,G.hex('#ff9a38'),{n:38,speed:6,up:1.6,life:0.48,size:0.34,grav:9});
      G.fx.shake(0.25); G.audio.play('boom',0.64);
      if ((m.cue || G.TEST) && H.alive && Math.hypot(H.x-m.x,H.z-m.z)<m.r)
        H.takeHit({dmg:22,x:m.x,z:m.z,knock:4,parryable:false,src:f});
    }
    if (f.marks.length===3 && f.marks[2].spent) {
      endVigil(f);
      f.state='stagger'; f.stunDur=2.25; f.t=0; f.thinkT=0.4;
      playOnce(f,'Hit_B',0.44,0.18);
      G.audio.play('crit',0.65);
    }
  }

  // ---------------------------------------------------------------- helpers
  function setLoco(f, name, speed) {
    if (f.loco === name && !f.atkClip) { if (speed) f.inst.speed(speed); return; }
    f.loco = name; f.atkClip = null;
    f.inst.play(name, { loop: true, speed: speed || 1 });
  }
  function playOnce(f, name, speed, blend) {
    f.loco = ''; f.atkClip = name;
    f.inst.play(name, { loop: false, speed: speed || 1, blend: blend == null ? 0.18 : blend });
  }
  function turnTo(f, ang, rate, dt) {
    const d = G.angDiff(f.facing, ang);
    f.facing += G.clamp(d, -rate * dt, rate * dt);
  }
  const P = () => G.hero;
  function distP(f) { return Math.hypot(G.hero.x - f.x, G.hero.z - f.z); }
  function handPos(f, slot) {
    const n = f.inst.nodes && f.inst.nodes.get(slot || 'handslot.r');
    if (n) { n.computeWorldMatrix(true); const p = n.getAbsolutePosition(); return { x: p.x, y: p.y, z: p.z }; }
    return { x: f.x + Math.sin(f.facing) * 0.8, y: 1.3 * f.def.scale, z: f.z + Math.cos(f.facing) * 0.8 };
  }
  F.chest = function (f) { return { x: f.x, y: 1.15 * f.def.scale, z: f.z }; };
  function moveFoe(f, vx, vz, dt) {
    const L = G.world.level;
    G.world.move(L, f, (vx + f.kx) * dt, (vz + f.kz) * dt);
    f.kx = G.damp(f.kx, 0, 8, dt); f.kz = G.damp(f.kz, 0, 8, dt);
  }
  function chooseAttack(f, d) {
    const list = f.def.attacks.filter((a) => d <= a.range && d >= a.min && !(f.cd[a.clip] > 0));
    if (!list.length) return null;
    const H = G.hero;
    const wOf = (a) => {
      let w = a.weight;
      if (f.def.boss) {
        if (a.clip === f.lastClip) w *= 0.3; // the boss does not spam the same move twice in a row
        // drinking at mid range invites the leap / lunging stab
        if (H && H.act === 'drink' && d >= 6 && d <= 14 && (a.leap || a.clip.indexOf('Stab') >= 0)) w *= 3;
      }
      return w;
    };
    let sum = 0; for (const a of list) sum += wOf(a);
    let r = Math.random() * sum;
    for (const a of list) { r -= wOf(a); if (r <= 0) return a; }
    return list[0];
  }
  function startAttack(f, a) {
    const spd = a.spd * (f.phase === 2 ? 1.15 : 1);
    f.state = 'attack'; f.t = 0; f.atk = a; f.hitDone = 0; f.glint = false; f.atkSpd = spd;
    f.lastClip = a.clip; f.blockChain = 0;
    f.atkDur = C()[a.clip] / spd;
    f.shockDone = false;
    f.leapFrom = { x: f.x, z: f.z };
    if (a.leap) {
      const H = G.hero, ang = G.angTo(f.x, f.z, H.x, H.z), d = Math.max(0, distP(f) - 2.2);
      f.leapTo = { x: f.x + Math.sin(ang) * d, z: f.z + Math.cos(ang) * d };
    }
    if (f.def.boss && a.leap) {
      const reach = a.reach * 0.75;
      const mark = f.slam = {x:f.leapTo.x + Math.sin(f.facing)*reach, z:f.leapTo.z + Math.cos(f.facing)*reach};
      const cue = G.fx.telegraph({ ...mark,r:a.shock.r*(f.phase===2 ? 1.3 : 1),time:a.hit[0]*f.atkDur,color:G.hex('#ff712d') });
      if (cue) cue.root.position.y=0.095;
    } else f.slam = null;
    if (a.cd) f.cd[a.clip] = a.cd;
    playOnce(f, a.clip, spd, 0.22);
  }
  // a short, bright glint on the weapon just before an attack can hurt: the cue to roll or parry
  function glint(f) {
    const h = handPos(f);
    const big = f.def.boss ? 1.8 : 1;
    G.fx.spawn(h.x, h.y, h.z, 0, 0, 0, 0.22, 0.2 * big, 1.6 * big, G.hex('#fff3c4'), 0, 0);
    G.fx.spawn(h.x, h.y, h.z, 0, 0, 0, 0.3, 0.1 * big, 0.9 * big, G.hex('#ffb35a'), 0, 0);
    G.audio.play('telegraph', f.def.boss ? 0.7 : 0.4);
  }

  // ---------------------------------------------------------------- damage to foes
  // returns 'blocked' | 'hit' | 'kill' | 'stagger'
  F.damage = function (f, dmg, o) {
    if (!f.alive || f.state === 'buried' || f.state === 'rise') return null; // still underground / climbing out: untouchable
    o = o || {};
    const H = G.hero;
    // quick foes sidestep the swing entirely (assassin, and the rogue whose dodge stat was never wired up)
    if (f.def.dodge && !o.riposte && (f.state === 'chase' || f.state === 'strafe') && f.dodgeCd <= 0 && Math.random() < f.def.dodge) {
      const side = Math.random() < 0.5 ? -1 : 1;
      f.state = 'dodge'; f.t = 0; f.dodgeCd = 1.6;
      f.dodgeAng = G.angTo(f.x, f.z, H.x, H.z) + side * 2.0; // sideways and a step back
      playOnce(f, side > 0 ? 'Dodge_Right' : 'Dodge_Left', 1.15, 0.1);
      G.audio.play('dash', 0.45);
      f.aggro = true; alertRoom(f);
      return 'dodged';
    }
    // deterministic shield: a frontal hit is always blocked; two blocked hits in a row, or one heavy, breaks the guard.
    // Hits from the flank/back, and hits while it is attacking or reeling, land normally.
    if (f.def.block && !o.riposte && ['idle', 'chase', 'strafe', 'block', 'home'].includes(f.state)) {
      const toH = G.angTo(f.x, f.z, H.x, H.z);
      if (Math.abs(G.angDiff(f.facing, toH)) < 1.1) {
        const h = handPos(f, 'handslot.l');
        G.fx.burst(h.x, h.y, h.z, G.hex('#ffd36b'), { n: 16, speed: 7, up: 0.5, life: 0.3, size: 0.22, grav: 6 });
        G.audio.play('zap', 0.7);
        f.aggro = true; alertRoom(f);
        f.blockChain = (f.blockChain || 0) + 1; f.blockChainT = 0;
        if (o.heavy || f.blockChain >= 2) { f.blockChain = 0; stagger(f, 1.6, true); return 'stagger'; }
        f.state = 'block'; f.t = 0; f.blockT = 0.7;
        playOnce(f, 'Block_Hit', 1.2, 0.4);
        f.poise -= (o.poise || 10) * 0.5;
        if (f.poise <= 0) { stagger(f, 1.3); return 'stagger'; }
        return 'blocked';
      }
    }
    const crit = o.riposte;
    f.hp -= dmg;
    f.poise -= o.poise || 10; f.poiseT = 0;
    f.inst.flash(crit ? 1 : 0.8, crit ? G.hex('#ffe08a') : null);
    const c = F.chest(f);
    G.fx.number(c.x, c.y + 0.9 * f.def.scale, c.z, String(Math.round(dmg)), crit ? 'crit' : '');
    // bone chips and sparks fly away from Bubu
    const away = G.angTo(H.x, H.z, f.x, f.z);
    f.shakeT = o.heavy || crit ? 0.2 : 0.13; f.shakeYaw = away; f.shakeAmp = o.heavy || crit ? 0.11 : 0.07;
    G.fx.spray(c.x, c.y, c.z, away, 0.9, G.hex('#fff1d8'), { n: crit ? 26 : 12, speed: crit ? 11 : 8, life: 0.45, size: 0.2, grav: 14 });
    G.fx.spray(c.x, c.y, c.z, away, 0.6, G.hex('#ffb35a'), { n: crit ? 14 : 6, speed: 12, life: 0.22, size: 0.16, grav: 0 });
    if (!f.def.boss) { const kb = (o.knock || 5) / Math.max(1, f.def.scale); f.kx += Math.sin(away) * kb; f.kz += Math.cos(away) * kb; }
    f.aggro = true; alertRoom(f);
    if (f.hp <= 0) { kill(f, o); return 'kill'; }
    // reeling / lighting a fuse: hits still wound (and can kill) but never overwrite the state or restart the stun
    if (['parried', 'broken', 'stagger', 'riposted'].includes(f.state)) { f.t = Math.max(f.t, f.stunDur - 0.25); return 'hit'; }
    if (f.state === 'fuse') return 'hit';
    if (f.poise <= 0) { stagger(f, f.def.boss ? 2.6 : 1.0, f.def.boss); return 'stagger'; }
    // small foes flinch when they are not mid-swing; armoured ones shrug it off
    if (!f.def.armor && f.state !== 'attack' && f.state !== 'flinch') { f.state = 'flinch'; f.t = 0; playOnce(f, 'Hit_A', 1.3, 0.45); }
    else if (!f.def.armor && f.state === 'attack' && f.t < f.atkDur * f.atk.hit0()) { f.state = 'flinch'; f.t = 0; playOnce(f, 'Hit_A', 1.3, 0.45); }
    return 'hit';
  };
  for (const k in F.DEFS) for (const a of F.DEFS[k].attacks) a.hit0 = function () { return this.hits ? this.hits[0][0] : this.hit[0]; };
  function stagger(f, dur, broken) {
    f.state = broken ? 'broken' : 'stagger'; f.t = 0; f.stunDur = dur; f.poise = f.def.poise;
    playOnce(f, 'Hit_B', broken ? 0.55 : 0.9, 0.45);
    if (broken) { G.ui.toast(f.def.name + ' 失去了平衡，靠近按攻击处决', 'good'); G.audio.play('crit'); }
  }
  // Bubu parried: the foe reels with its guard open
  F.parried = function (f) {
    f.state = 'parried'; f.t = 0; f.stunDur = f.def.boss ? 2.2 : 1.8; f.poise = f.def.poise;
    playOnce(f, 'Hit_B', f.def.boss ? 0.45 : 0.55, 0.5);
  };
  F.canRiposte = function (f) { return f.alive && (f.state === 'parried' || f.state === 'broken') && f.t < f.stunDur - 0.1; };
  function kill(f, o) {
    f.alive = false; f.state = 'dead'; f.deadT = 0; f.hp = 0;
    playOnce(f, f.def.boss || f.type === 'warrior' ? 'Death_B' : 'Death_A', f.def.boss ? 0.7 : 1, 0.4);
    const c = F.chest(f);
    G.fx.burst(c.x, c.y, c.z, G.hex('#fff1d8'), { n: f.def.boss ? 80 : 26, speed: f.def.boss ? 12 : 8, up: 1, life: 0.9, size: 0.3, grav: 12 });
    G.fx.burst(c.x, c.y, c.z, G.hex('#ffb35a'), { n: f.def.boss ? 60 : 14, speed: 6, up: 1.5, life: 1.2, size: 0.35, grav: -2 });
    G.audio.play('die', f.def.boss ? 1.4 : 0.6);
    G.emit('foeKilled', f);
  }
  function alertRoom(f) {
    for (const q of F.list) if (q.alive && !q.aggro && q.room === f.room && Math.hypot(q.x - f.x, q.z - f.z) < 8) { q.aggro = true; if (q.state === 'buried') wake(q); }
  }
  function wake(f) { f.state = 'rise'; f.t = 0; f.inst.play('Skeletons_Awaken_Floor', { speed: 1.25, blend: 0 }); f.aggro = true; G.audio.play('boop', 0.5); }

  // ---------------------------------------------------------------- projectiles
  function shoot(f, R) {
    const H = G.hero, h = handPos(f);
    // lead the shot a little toward where Bubu is going
    const t = Math.hypot(H.x - h.x, H.z - h.z) / R.speed;
    const tx = H.x + (H.vx || 0) * t * 0.5, tz = H.z + (H.vz || 0) * t * 0.5;
    const ang = G.angTo(h.x, h.z, tx, tz);
    let mesh;
    if (R.orb) { mesh = BABYLON.MeshBuilder.CreateSphere('orb', { diameter: 0.5, segments: 8 }, F.scene); mesh.material = F.orbMat; }
    else { mesh = BABYLON.MeshBuilder.CreateBox('bolt', { width: 0.07, height: 0.07, depth: 0.8 }, F.scene); mesh.material = F.boltMat; mesh.rotation.y = ang; }
    mesh.isPickable = false;
    mesh.position.set(h.x, Math.max(1.0, h.y), h.z);
    F.shots.push({ mesh, x: h.x, y: Math.max(1.0, h.y), z: h.z, vx: Math.sin(ang) * R.speed, vz: Math.cos(ang) * R.speed, life: R.orb ? 3.5 : 1.6, dmg: R.dmg, orb: !!R.orb, src: f });
    G.audio.play(R.orb ? 'bolt' : 'enemyShot', 0.6);
  }
  function updateShots(dt, L) {
    const H = G.hero;
    for (const s of F.shots) {
      s.life -= dt;
      if (s.orb && H.alive) { // slow homing
        const want = G.angTo(s.x, s.z, H.x, H.z), cur = Math.atan2(s.vx, s.vz), sp = Math.hypot(s.vx, s.vz);
        const a = cur + G.clamp(G.angDiff(cur, want), -1.1 * dt, 1.1 * dt);
        s.vx = Math.sin(a) * sp; s.vz = Math.cos(a) * sp;
        if (Math.random() < dt * 30) G.fx.spawn(s.x, s.y, s.z, 0, 0.3, 0, 0.4, 0.35, 0, G.hex('#c79bff'), 0, 0);
      }
      s.x += s.vx * dt; s.z += s.vz * dt;
      s.mesh.position.set(s.x, s.y, s.z);
      if (G.world.shotBlocked(L, s.x, s.z)) s.life = 0;
      else if (H.alive && Math.hypot(H.x - s.x, H.z - s.z) < 0.7 && Math.abs(s.y - 1) < 1.2) {
        const r = G.hero.takeHit({ dmg: s.dmg, x: s.x - s.vx * 0.1, z: s.z - s.vz * 0.1, proj: true, knock: 5, src: s.src });
        if (r !== 'dodged') s.life = 0;
      }
      if (s.life <= 0) {
        G.fx.burst(s.x, s.y, s.z, G.hex(s.orb ? '#c79bff' : '#ffd9a0'), { n: 10, speed: 4, life: 0.3, size: 0.25 });
        s.mesh.dispose();
      }
    }
    F.shots = F.shots.filter((s) => s.life > 0);
  }

  // ---------------------------------------------------------------- attack tokens
  F.maxAttackers = 1;
  function busy(q) { return q.alive && !q.def.boss && (q.state === 'attack' || q.state === 'cast' || q.state === 'fuse' || q.restT > 0); }
  function hasToken(f) {
    if (busy(f)) return true;
    let n = 0;
    for (const q of F.list) if (q !== f && busy(q)) n++;
    return n < F.maxAttackers;
  }
  F.hasToken = hasToken;

  // ---------------------------------------------------------------- the brain
  F.update = function (dt, L) {
    const H = G.hero;
    G.world.buildFlow(L, H.x, H.z);
    for (const f of F.list) updateFoe(f, dt, L, H);
    // keep foes apart, and out of Bubu
    for (let i = 0; i < F.list.length; i++) {
      const a = F.list[i]; if (!a.alive) continue;
      for (let j = i + 1; j < F.list.length; j++) {
        const b = F.list[j]; if (!b.alive) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = a.r + b.r;
        if (d > 0.001 && d < m) {
          const push = (m - d) * 0.5, nx = dx / d, nz = dz / d;
          const wa = a.def.boss ? 0.1 : 1, wb = b.def.boss ? 0.1 : 1;
          G.world.move(L, a, -nx * push * wa, -nz * push * wa); G.world.move(L, b, nx * push * wb, nz * push * wb);
        }
      }
      if (H.alive && !H.rolling()) {
        const dx = H.x - a.x, dz = H.z - a.z, d = Math.hypot(dx, dz), m = a.r + H.r;
        if (d > 0.001 && d < m) { const push = m - d; G.world.move(L, H, (dx / d) * push * 0.8, (dz / d) * push * 0.8); G.world.move(L, a, -(dx / d) * push * 0.2, -(dz / d) * push * 0.2); }
      }
    }
    updateShots(dt, L);
    F.list = F.list.filter((f) => !f.gone);
  };

  function updateFoe(f, dt, L, H) {
    const def = f.def;
    f.t += dt;
    f.inst.update(dt);
    if (f.marks && (f.state !== 'vigil' || !H.alive)) {
      endVigil(f);
      if (f.alive && f.state === 'vigil') f.state='chase';
    }
    if (f.crown) f.crown(dt);
    for (const k in f.cd) f.cd[k] -= dt;
    if (f.restT > 0) f.restT -= dt;
    if (f.dodgeCd > 0) f.dodgeCd -= dt;
    if (f.blockChain && (f.blockChainT += dt) > 2.2) f.blockChain = 0; // a pause resets the warrior's guard count
    f.poiseT += dt; if (f.poiseT > 4) f.poise = Math.min(def.poise, f.poise + def.poise * dt * 0.5);
    if (f.type === 'owl') return G.owl.update(f,dt,L,H);
    if (f.state === 'dead') {
      f.deadT += dt;
      const sink = Math.max(0, f.deadT - (def.boss ? 5 : 2.6));
      f.inst.root.position.y = -sink * 0.8;
      if (sink > 2.2) { f.inst.dispose(); f.gone = true; }
      return;
    }
    const d = distP(f), toH = G.angTo(f.x, f.z, H.x, H.z);
    const sees = H.alive && d < def.sight && !G.souls.safeAt(H.x, H.z) && (d < 4 || G.world.los(L, f.x, f.z, H.x, H.z));
    let vx = 0, vz = 0;
    switch (f.state) {
      case 'buried':
        if (sees && d < 8) { wake(f); alertRoom(f); }
        break;
      case 'rise':
        if (f.t > C().Skeletons_Awaken_Floor / 1.25 - 0.1) { f.state = 'chase'; f.t = 0; }
        break;
      case 'idle':
        setLoco(f, 'Idle');
        if (sees && (d < def.sight * 0.75 || Math.abs(G.angDiff(f.facing, toH)) < 1.4)) { f.aggro = true; alertRoom(f); }
        if (f.aggro && H.alive) { f.state = 'chase'; f.t = 0; if (def.boss) G.emit('bossWake', f); }
        break;
      case 'home': {
        const dh = Math.hypot(f.homeX - f.x, f.homeZ - f.z);
        f.hp = Math.min(f.maxHp, f.hp + f.maxHp * 0.25 * dt);
        if (dh < 0.6) { f.state = 'idle'; f.aggro = false; turnTo(f, f.homeF, 4, dt); break; }
        const a = G.angTo(f.x, f.z, f.homeX, f.homeZ); turnTo(f, a, 6, dt);
        vx = Math.sin(a) * def.walk * 1.4; vz = Math.cos(a) * def.walk * 1.4;
        setLoco(f, 'Walking_D_Skeletons', 1.3);
        if (sees && d < 8) { f.state = 'chase'; f.aggro = true; }
        break;
      }
      case 'chase': case 'strafe': {
        if (!H.alive || Math.hypot(f.homeX - f.x, f.homeZ - f.z) > (def.boss ? 60 : 30) || G.souls.safeAt(H.x, H.z)) { f.state = 'home'; break; }
        if (!sees && f.t > 6 && !def.boss) { f.state = 'home'; break; }
        turnTo(f, toH, def.turn || 2.6, dt);
        f.thinkT -= dt;
        if (def.boss && f.phase===2 && !(f.cd.vigil>0) && d<18 && sees) {
          f.state='vigil'; f.marks=[]; f.t=0; f.cd.vigil=16;
          playOnce(f,'Spellcast_Summon',1.45,0.18);
          break;
        }
        // exploder: run straight in, then stop and light the fuse (the fuse state does the rest)
        if (def.fuse) {
          if (d <= def.fuse.range && sees) {
            f.state = 'fuse'; f.t = 0; f.beepT = 0; f.glint = false;
            playOnce(f, 'Taunt', 1.6, 0.15);
            if (f.fuseMesh) f.fuseMesh.setEnabled(true);
            const cue = G.fx.telegraph && G.fx.telegraph({ x: f.x, z: f.z, r: def.fuse.radius, time: def.fuse.time, linger: 0.05, color: G.hex('#ff5a1e') });
            if (cue && cue.root) cue.root.position.y = 0.1;
            G.audio.play('telegraph', 0.8);
            break;
          }
          let dir = toH;
          if (!G.world.los(L, f.x, f.z, H.x, H.z)) { const fd = G.world.flowDir(L, f.x, f.z); if (fd) dir = Math.atan2(fd.x, fd.z); }
          vx = Math.sin(dir) * def.run; vz = Math.cos(dir) * def.run;
          setLoco(f, 'Running_A', 1.15);
          break;
        }
        // the boss reacts quickly to a flask at mid range instead of waiting out its think timer
        if (def.boss && H.act === 'drink' && d >= 6 && d <= 14) f.thinkT = Math.min(f.thinkT, 0.12);
        // an assassin that sees Bubu's swing coming may sidestep before it lands
        if (def.dodge && f.dodgeCd <= 0 && H.act === 'atk' && d < 3.2 && Math.random() < dt * 2.2) {
          const side = Math.random() < 0.5 ? -1 : 1;
          f.state = 'dodge'; f.t = 0; f.dodgeCd = 1.6; f.dodgeAng = toH + side * 2.0;
          playOnce(f, side > 0 ? 'Dodge_Right' : 'Dodge_Left', 1.15, 0.1);
          break;
        }
        // ranged foes keep their distance and shoot
        if (def.ranged) {
          const R = def.ranged;
          f.rangedCd -= dt; f.summonCd -= dt;
          if (def.summon && f.summonCd <= 0 && d < 14 && F.list.filter((q) => q.alive && q.summoned).length < 3) { f.state = 'cast'; f.t = 0; f.castKind = 'summon'; f.summonCd = def.summon.every; playOnce(f, def.summon.clip, 1.6); break; }
          if (f.rangedCd <= 0 && d < R.keep[1] + 4 && sees && d > 3) { f.state = 'cast'; f.t = 0; f.castKind = 'shot'; f.fired = false; f.rangedCd = R.cd * (0.8 + Math.random() * 0.5); playOnce(f, R.clip, 1); break; }
          if (d < 2.4) { const a = chooseAttack(f, d); if (a) { startAttack(f, a); break; } }
          let sp = 0;
          if (d < R.keep[0]) { sp = -def.walk * 1.2; setLoco(f, 'Walking_Backwards', 1.1); }
          else if (d > R.keep[1]) { sp = def.run; setLoco(f, 'Running_A'); }
          else { // strafe
            if (f.thinkT <= 0) { f.thinkT = 1 + Math.random() * 1.5; f.strafeDir = Math.random() < 0.5 ? -1 : 1; }
            const sa = toH + f.strafeDir * Math.PI / 2;
            vx = Math.sin(sa) * def.walk; vz = Math.cos(sa) * def.walk;
            setLoco(f, f.strafeDir > 0 ? 'Running_Strafe_Right' : 'Running_Strafe_Left', 0.7);
          }
          vx += Math.sin(toH) * sp; vz += Math.cos(toH) * sp;
          break;
        }
        // melee foes: close in, sometimes circle, then commit. Only F.maxAttackers swing at once (not counting the boss):
        // the others hang back a step and circle, so a crowd comes at Bubu one at a time, like the real thing
        const mine = def.boss || hasToken(f);
        const a = f.thinkT <= 0 && mine ? chooseAttack(f, d) : null;
        if (a && (f.state === 'chase' || f.t > 0.5)) { startAttack(f, a); break; }
        if (!mine && d < 4.2 && f.state === 'chase') { f.state = 'strafe'; f.t = 0; f.strafeFor = 0.8 + Math.random(); f.strafeDir = Math.random() < 0.5 ? -1 : 1; f.waiting = true; }
        if (f.state === 'strafe') {
          if (f.t > f.strafeFor || d > 6) { f.state = 'chase'; f.t = 0; f.waiting = false; break; }
          const sa = toH + f.strafeDir * Math.PI / 2;
          vx = Math.sin(sa) * def.walk; vz = Math.cos(sa) * def.walk;
          if (d < (f.waiting ? 3.6 : 2.6)) { vx -= Math.sin(toH) * def.walk; vz -= Math.cos(toH) * def.walk; }
          setLoco(f, f.strafeDir > 0 ? 'Running_Strafe_Right' : 'Running_Strafe_Left', 0.6);
        } else {
          const close = d < (def.boss ? 3.6 : 2.0);
          let dir = toH;
          if (!G.world.los(L, f.x, f.z, H.x, H.z)) { const fd = G.world.flowDir(L, f.x, f.z); if (fd) dir = Math.atan2(fd.x, fd.z); }
          const run = d > (def.boss ? 9 : 5);
          const sp = close ? 0 : run ? def.run : def.walk;
          vx = Math.sin(dir) * sp; vz = Math.cos(dir) * sp;
          setLoco(f, close ? 'Idle_Combat' : run ? 'Running_A' : 'Walking_D_Skeletons', run ? 1 : 1.15);
          if (close && f.thinkT <= 0) f.thinkT = 0.25 + Math.random() * 0.5;
        }
        break;
      }
      case 'attack': {
        const a = f.atk, k = f.t / f.atkDur;
        // keep turning toward Bubu while winding up, then commit
        if (k < a.track) turnTo(f, toH, def.turn || a.turn, dt);
        const hits = a.hits || [a.hit];
        if (!f.glint && k >= hits[0][0] - 0.38 / f.atkDur) { f.glint = true; glint(f); }
        // lunge / leap
        if (a.leap && f.leapTo) {
          const u = G.clamp((k - a.lungeAt[0]) / (a.lungeAt[1] - a.lungeAt[0]), 0, 1), e = G.easeInOut(u);
          const nx = G.lerp(f.leapFrom.x, f.leapTo.x, e), nz = G.lerp(f.leapFrom.z, f.leapTo.z, e);
          G.world.move(L, f, nx - f.x, nz - f.z);
          f.inst.root.position.y = Math.sin(u * Math.PI) * 2.2;
        } else if (a.lunge && k > a.lungeAt[0] && k < a.lungeAt[1] && d > a.reach * 0.55) {
          const sp = a.lunge / ((a.lungeAt[1] - a.lungeAt[0]) * f.atkDur);
          vx = Math.sin(f.facing) * sp; vz = Math.cos(f.facing) * sp;
        }
        for (let i = 0; i < hits.length; i++) {
          if (f.hitDone > i) continue;
          if (k >= hits[i][0] && k <= hits[i][1]) {
            if (tryHit(f, a, L)) f.hitDone = i + 1;
            if (a.shock && !f.shockDone) { f.shockDone = true; shockwave(f, a.shock); }
          } else if (k > hits[i][1]) f.hitDone = i + 1;
        }
        if (k >= 1) {
          f.shockDone = false; f.inst.root.position.y = 0;
          // the boss in its second phase sometimes chains straight into another attack
          if (def.boss && f.phase === 2 && f.chain < 1 && Math.random() < 0.45) { const n = chooseAttack(f, d); if (n) { f.chain++; startAttack(f, n); break; } }
          f.chain = 0;
          if (!def.boss && Math.random() < 0.55) { f.state = 'strafe'; f.strafeFor = 0.6 + Math.random() * 1.2; f.strafeDir = Math.random() < 0.5 ? -1 : 1; }
          else f.state = 'chase';
          f.t = 0; f.thinkT = def.boss ? 0.5 + Math.random() * 0.7 : f.type === 'brute' ? 1.4 + Math.random() * 0.6 : f.type === 'assassin' ? 0.25 + Math.random() * 0.4 : (f.type === 'minion' ? 1.0 : 0.7) + Math.random() * 0.9;
          f.restT = def.boss ? 0 : 0.9; // keeps the token a moment after the swing so the next foe does not step in at once
        }
        break;
      }
      case 'cast': {
        turnTo(f, toH, def.turn || 3, dt);
        if (f.castKind === 'shot') {
          const R = def.ranged, len = C()[R.clip];
          if (!f.glint && f.t > len * R.at - 0.3) { f.glint = true; glint(f); }
          if (!f.fired && f.t >= len * R.at) { f.fired = true; f.glint = false; shoot(f, R); }
          if (f.t >= len) { f.state = 'chase'; f.t = 0; f.glint = false; }
        } else {
          const len = C()[def.summon.clip] / 1.6;
          if (!f.fired && f.t > len * 0.55) {
            f.fired = true;
            for (let k = 0; k < def.summon.n; k++) {
              const a = f.facing + (k ? 0.9 : -0.9), sx = f.x + Math.sin(a) * 2.2, sz = f.z + Math.cos(a) * 2.2;
              const sp = G.world.freeSpot(L, sx, sz, null);
              const q = F.spawn({ type: 'minion', x: sp.x, z: sp.z, facing: f.facing, room: f.room, summoned: true });
              q.homeX = f.homeX; q.homeZ = f.homeZ;
              G.fx.ring(sp.x, sp.z, 0.3, 2.2, 0.6, G.hex('#b77dff'), 0.9);
              G.fx.burst(sp.x, 0.4, sp.z, G.hex('#c79bff'), { n: 20, speed: 4, up: 2, life: 0.7, size: 0.35, grav: 2 });
            }
            if (G.renderer.shadow) G.souls.refreshShadows();
          }
          if (f.t >= len) { f.state = 'chase'; f.t = 0; f.fired = false; }
        }
        break;
      }
      case 'vigil':
        vigil(f,H);
        break;
      case 'roar': {
        if (!f.fired && f.t > 0.45) {
          f.fired = true;
          G.fx.shake(0.9); G.fx.aberrate(0.6); G.audio.play('roar', 1.3);
          G.fx.ring(f.x, f.z, 1, 12, 0.9, G.hex('#ffb35a'), 0.9);
          if (d < 8) H.push(G.angTo(f.x, f.z, H.x, H.z), 16);
          f.cd.vigil = 0;
        }
        if (f.t >= C().Taunt / 0.7) { f.state = 'chase'; f.t = 0; }
        break;
      }
      case 'dodge': {
        const sp = 7.5 * Math.max(0, 1 - f.t / 0.38);
        vx = Math.sin(f.dodgeAng) * sp; vz = Math.cos(f.dodgeAng) * sp;
        turnTo(f, toH, 6, dt);
        if (f.t >= 0.38) { f.state = 'chase'; f.t = 0; f.thinkT = Math.min(f.thinkT, 0.15); }
        break;
      }
      case 'fuse': {
        // rooted while the core burns: swelling glow, accelerating beeps, then the blast
        const u = Math.min(1, f.t / def.fuse.time);
        turnTo(f, toH, 1.2, dt);
        if (f.coreMesh) f.coreMesh.scaling.setAll(1 + u * 1.1 + Math.sin(f.t * 30) * 0.12 * u);
        if (Math.random() < dt * (10 + u * 40)) { const c = F.chest(f); G.fx.spawn(c.x, c.y, c.z, 0, 1.2, 0, 0.35, 0.3, 0, G.hex('#ff8a3a'), 0, -1); }
        f.beepT -= dt;
        if (f.beepT <= 0) { f.beepT = 0.34 - u * 0.22; G.audio.play('telegraph', 0.35 + u * 0.5); f.inst.flash(0.35 + u * 0.5, G.hex('#ff7a2a')); }
        if (f.t >= def.fuse.time) explode(f, L, H);
        break;
      }
      case 'flinch':
        if (f.t > C().Hit_A / 1.3 * 0.8) { f.state = 'chase'; f.t = 0; f.thinkT = 0.15; }
        break;
      case 'block':
        turnTo(f, toH, 4, dt);
        if (f.t > 0.7) { f.state = 'chase'; f.t = 0; f.thinkT = 0; }
        break;
      case 'stagger': case 'parried': case 'broken':
        if (f.t >= f.stunDur) { f.state = 'chase'; f.t = 0; f.thinkT = 0.2; }
        break;
      case 'riposted':
        if (f.t >= f.stunDur) { f.state = 'chase'; f.t = 0; f.thinkT = 0.4; }
        break;
    }
    // the boss's second phase
    if (def.boss && f.phase === 1 && f.hp < f.maxHp * 0.55 && (f.state === 'chase' || f.state === 'strafe')) {
      f.phase = 2; f.state = 'roar'; f.t = 0; f.fired = false;
      playOnce(f, 'Taunt', 0.7, 0.25);
      G.ui.toast('三灯落烬 · 离开光圈，等第三盏灯落下再反击');
      if (f.inst.weaponR) f.inst.flash(1, G.hex('#ffb35a'));
    }
    moveFoe(f, vx, vz, dt);
    f.speed = Math.hypot(vx, vz);
    f.inst.root.position.x = f.x; f.inst.root.position.z = f.z;
    if (f.shakeT > 0) { // a struck foe shivers along the blow while the hit freezes the frame
      f.shakeT -= Math.max(dt, 1 / 240); f.shakeS = -(f.shakeS || 1);
      const a = f.shakeS * Math.min(1, f.shakeT / 0.08) * (f.shakeAmp || 0.07);
      f.inst.root.position.x += Math.sin(f.shakeYaw) * a; f.inst.root.position.z += Math.cos(f.shakeYaw) * a;
    }
    f.inst.root.rotation.y = f.facing;
    // the boss's weapon trails embers
    if (def.boss && f.state === 'attack' && Math.random() < dt * 40) { const h = handPos(f); G.fx.spawn(h.x, h.y, h.z, 0, 0.5, 0, 0.5, 0.4, 0, G.hex(f.phase === 2 ? '#ff7a3a' : '#ffd08a'), 0, -1); }
    if (f.coreMesh && f.state !== 'fuse' && f.alive) f.coreMesh.scaling.setAll(1 + Math.sin(f.t * 6 + f.homeX) * 0.1);
  }
  function explode(f, L, H) {
    const fu = f.def.fuse;
    G.fx.ring(f.x, f.z, 0.4, fu.radius, 0.45, G.hex('#ff7a2a'), 1);
    G.fx.burst(f.x, 0.9, f.z, G.hex('#ff8a3a'), { n: 46, speed: 10, up: 1.2, life: 0.7, size: 0.4, grav: 6 });
    G.fx.burst(f.x, 0.9, f.z, G.hex('#fff1d8'), { n: 26, speed: 8, up: 1, life: 0.9, size: 0.3, grav: 12 });
    G.fx.shake(0.55); G.audio.play('boom', 1);
    if (H.alive && Math.hypot(H.x - f.x, H.z - f.z) < fu.radius + H.r && (Math.hypot(H.x - f.x, H.z - f.z) < 1 || G.world.los(L, f.x, f.z, H.x, H.z)))
      H.takeHit({ dmg: fu.dmg, x: f.x, z: f.z, knock: 12, heavy: true, parryable: false, src: f });
    f.alive = false; f.state = 'dead'; f.hp = 0; f.deadT = 99; // body is gone in the blast; the dead branch disposes it
    if (f.inst.root.setEnabled) f.inst.root.setEnabled(false);
    G.emit('foeKilled', f);
  }
  function tryHit(f, a, L) {
    const H = G.hero;
    if (!H.alive) return false;
    const d = Math.hypot(H.x - f.x, H.z - f.z) - H.r;
    if (d > a.reach) return false;
    const ang = G.angTo(f.x, f.z, H.x, H.z);
    if (a.arc < 360 && Math.abs(G.angDiff(f.facing, ang)) > (a.arc * Math.PI / 180) / 2 + 0.15) return false;
    if (L && d > 1 && !G.world.los(L, f.x, f.z, H.x, H.z)) return false; // no hitting through walls (same rule as Bubu's strike)
    const r = H.takeHit({ dmg: a.dmg * (f.phase === 2 ? 1.1 : 1), x: f.x, z: f.z, knock: a.knock, heavy: f.def.boss || a.dmg > 30, parryable: !f.def.boss || a.arc < 100, src: f });
    if (r === 'parried') F.parried(f);
    else if (r === 'blocked' && !f.def.boss) { f.t += 0.05; }
    return true; // in range and swung: the hit is spent even if i-frames ate it, so it cannot land on a later frame
  }
  function shockwave(f, s) {
    const H = G.hero;
    const x = f.slam?.x ?? f.x + Math.sin(f.facing) * f.atk.reach * 0.75;
    const z = f.slam?.z ?? f.z + Math.cos(f.facing) * f.atk.reach * 0.75;
    G.fx.ring(x, z, 0.5, s.r * (f.phase === 2 ? 1.3 : 1), 0.45, G.hex(f.phase === 2 ? '#ff7a3a' : '#ffd08a'), 1);
    G.fx.burst(x, 0.3, z, G.hex('#d9c8b0'), { n: 30, speed: 9, up: 0.6, life: 0.6, size: 0.4, grav: 14 });
    G.fx.shake(f.def.boss ? 0.6 : 0.3);
    G.audio.play('boom', f.def.boss ? 1 : 0.6);
    if (H.alive && Math.hypot(H.x - x, H.z - z) < s.r * (f.phase === 2 ? 1.3 : 1) + H.r) H.takeHit({ dmg: s.dmg, x, z, knock: 10, parryable: false, src: f });
  }

  // ---------------------------------------------------------------- riposte (Bubu's critical on a reeling foe)
  F.riposted = function (f) {
    f.state = 'riposted'; f.t = 0; f.stunDur = f.def.boss ? 1.6 : 1.2;
    playOnce(f, 'Hit_B', 0.6, 0.5);
  };

  F.nearest = function (x, z, maxD, filter) {
    let best = null, bd = maxD || 1e9;
    for (const f of F.list) { if (!f.alive || (filter && !filter(f))) continue; const d = Math.hypot(f.x - x, f.z - z); if (d < bd) { bd = d; best = f; } }
    return best;
  };
})();
