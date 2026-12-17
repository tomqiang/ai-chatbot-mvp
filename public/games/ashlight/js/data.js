// 烬灯 ASHLIGHT — game data: biomes, enemies, weapons, relics, meta upgrades
(function () {
  const G = window.G;

  G.FLOORS_PER_REGION = 3;
  G.TOTAL_FLOORS = 9;

  G.BIOMES = [
    {
      id: 'ash', name: '灰烬回廊', sub: '第一区域',
      floor: '#d6a77a', floor2: '#c4906a', bridge: '#b07a50', wall: '#a8705a', wallTop: '#c98e6c',
      rock: '#7a4e3c', accent: '#ff8a3d', accent2: '#ffd27a', crystal: '#ff8a4a',
      fog: '#f0b48a', fogDensity: 0.0075, skyTop: '#6a4a96', skyBottom: '#ffc08a',
      hemi: '#fff0dc', ground: '#8a5a3a', sun: '#ffdcb0', sunI: 1.05, hemiI: 0.62,
      floorTex: 'stone', cap: '#e2b04a', capTex: 'grass', tree: { trunk: '#7a4a30', leaves: ['#ff9a4a', '#ffc252', '#e8743a', '#ffd98a'], shape: 'round' },
      tuft: ['#e8c060', '#d9a84a', '#f2d27a'], flowers: ['#ff7a9a', '#fff2a8', '#ff9f5a', '#ffffff'], mush: '#ff6a5a', sparkle: '#ffd27a',
      motes: 'up', moteColor: '#ff9a4a',
      pool: [['mite', 5], ['shade', 4], ['spitter', 3], ['bomber', 2]],
      kit: { look: 'ash', wall: '#e2bfd2', wallTop: '#f0d4e2', rock: '#b48aa8', bridge: '#d8aa98', cap: '#d4efc0', capTex: 'grass', fog: '#f3dbe8', fogDensity: 0.0062, skyTop: '#a88ad6', skyBottom: '#ffd6e4', hemi: '#fff4f8', ground: '#c898b8', sun: '#fff0e6', sunI: 1.0, hemiI: 0.66, accent: '#ff9a6a', crystal: '#ff9ec4', tuft: ['#bfe3ac', '#a8d898', '#d4ecb8'], flowers: ['#ff8fb4', '#fff2a8', '#ffffff', '#c6a8ff'], mush: '#ff9ec4', tree: { trunk: '#a07a78', leaves: ['#ffb8cc', '#ffcfdc', '#f8a0b8', '#ffe0ea'], shape: 'round' } },
      boss: 'colossus', music: { root: 45, scale: [0, 3, 5, 7, 10], tempo: 92 },
    },
    {
      id: 'frost', name: '霜镜湖', sub: '第二区域',
      floor: '#e4eef8', floor2: '#cfdeee', bridge: '#9a7a6a', wall: '#8aa4c8', wallTop: '#b4c8e4',
      rock: '#6a80a8', accent: '#5fd0ff', accent2: '#e6fbff', crystal: '#7fdcff',
      fog: '#c6dcf2', fogDensity: 0.0085, skyTop: '#7a98d8', skyBottom: '#eaf4ff',
      hemi: '#f4f9ff', ground: '#7890b8', sun: '#fff2e0', sunI: 1.0, hemiI: 0.6,
      floorTex: 'snow', cap: '#ffffff', capTex: 'snow', tree: { trunk: '#6a5060', leaves: ['#8ec8d8', '#a8dce8', '#f4fbff'], shape: 'pine' },
      tuft: ['#cfe6f2', '#b8d8ea'], flowers: ['#8fb8ff', '#c6a8ff', '#ffffff', '#ff9fc0'], mush: '#7fb0ff', sparkle: '#e6fbff',
      motes: 'down', moteColor: '#dff6ff',
      pool: [['shade', 4], ['spitter', 3], ['brute', 2], ['wisp', 3], ['mite', 3], ['bomber', 1]],
      kit: { look: 'frost', wall: '#c4dcee', wallTop: '#dcecf8', rock: '#8eaed0', bridge: '#c8b0a8', cap: '#ffffff', capTex: 'snow', fog: '#dcecf8', fogDensity: 0.0068, skyTop: '#94bcea', skyBottom: '#f2f8ff', hemi: '#f6fbff', ground: '#9ab4d4', sun: '#fff6ec', sunI: 0.98, hemiI: 0.64, accent: '#6fd8ff', crystal: '#8fe4ff', mush: '#9cc8ff', tree: { trunk: '#8a7a90', leaves: ['#bfe8e0', '#d8f4f0', '#ffffff'], shape: 'pine' } },
      boss: 'matriarch', music: { root: 50, scale: [0, 2, 3, 7, 9], tempo: 84 },
    },
    {
      id: 'void', name: '蚀光王座', sub: '第三区域',
      floor: '#8c7cc0', floor2: '#7a6aae', bridge: '#6a4a7a', wall: '#4e3c7a', wallTop: '#7a64b0',
      rock: '#3a2a5e', accent: '#e07bff', accent2: '#ffd36b', crystal: '#c27cff',
      fog: '#4a3478', fogDensity: 0.009, skyTop: '#140c36', skyBottom: '#8a4aa8',
      hemi: '#efe2ff', ground: '#3a2860', sun: '#ffd8f4', sunI: 0.95, hemiI: 0.58,
      floorTex: 'tiles', cap: '#b49cf0', capTex: 'noise', tree: { trunk: '#4a3060', leaves: ['#ff9ae0', '#c6a8ff', '#8fd8ff'], shape: 'round', glow: true },
      tuft: ['#a690e0', '#c0a8f2'], flowers: ['#ff9ae0', '#ffe48a', '#8fe6ff'], mush: '#ff7ad8', sparkle: '#ffd36b',
      motes: 'up', moteColor: '#cf8cff',
      pool: [['shade', 3], ['spitter', 3], ['brute', 2], ['wisp', 3], ['mite', 3], ['bomber', 2], ['shield', 3]],
      kit: { look: 'void', wall: '#c6b6ea', wallTop: '#dcd0f6', rock: '#9884c8', bridge: '#b898c0', cap: '#d6c8f6', capTex: 'noise', fog: '#e2d4f4', fogDensity: 0.0066, skyTop: '#7864c0', skyBottom: '#f4dcf6', hemi: '#f6f0ff', ground: '#a090d0', sun: '#fff0fa', sunI: 0.96, hemiI: 0.64, accent: '#e07bff', crystal: '#d09cff', mush: '#ff9ee0', tree: { trunk: '#8a70a8', leaves: ['#ffb0e8', '#d8c0ff', '#b0e8ff'], shape: 'round', glow: true } },
      boss: 'eclipse', music: { root: 43, scale: [0, 1, 5, 7, 8], tempo: 100 },
    },
  ];
  G.CAMP_BIOME = {
    id: 'camp', name: '营地', floor: '#8cb86a', floor2: '#7aa65c', bridge: '#a8744a', wall: '#8a6a52', wallTop: '#a88466',
    rock: '#5a4436', accent: '#ffae55', accent2: '#ffe0a0', crystal: '#ffc070',
    fog: '#4a4070', fogDensity: 0.011, skyTop: '#1c2050', skyBottom: '#c08aa8',
    hemi: '#ffeed8', ground: '#4a3a3a', sun: '#ffd4a8', sunI: 0.75, hemiI: 0.55, motes: 'up', moteColor: '#ffd070',
    floorTex: 'grass', cap: '#9ccc6a', capTex: 'grass', tree: { trunk: '#7a5038', leaves: ['#7fc86a', '#9ad870', '#6ab85a'], shape: 'round' },
    tuft: ['#9ad870', '#7fc060', '#b8e080'], flowers: ['#ff8fae', '#fff2a8', '#ffffff', '#b7a2ff', '#8fd0ff'], mush: '#ff6a5a', sparkle: '#ffe08a',
    kit: { look: 'camp', floor: '#d2ecb8', floor2: '#c4e4a8', mush: '#ff9ec4', tuft: ['#b8e0a0', '#a8d890', '#cce8b4'], wall: '#e8d4c0', wallTop: '#f2e2d0', rock: '#b8948a', cap: '#c4e6a8', fog: '#e8d8f0', fogDensity: 0.008, skyTop: '#6a6ab8', skyBottom: '#ffd4dc', hemi: '#fff6ee', ground: '#a88a90', sun: '#ffeedd', sunI: 0.85, hemiI: 0.62 },
    pool: [], music: { root: 48, scale: [0, 2, 4, 7, 9], tempo: 70 },
  };

  // ---------------- enemies ----------------
  // behavior drives AI in enemies.js; stats scale with floor
  G.ENEMIES = {
    mite: { name: '烬虫', hp: 22, speed: 6.4, dmg: 8, r: 0.55, cost: 1, ai: 'swarm', embers: 1, mass: 0.6, color: '#3a2a22', glow: 'accent', h: 0.7 },
    shade: { name: '影刃', hp: 46, speed: 4.3, dmg: 14, r: 0.7, cost: 2, ai: 'lunge', embers: 2, mass: 1, color: '#1d1820', glow: 'accent', h: 1.6 },
    spitter: { name: '吐火者', hp: 36, speed: 3.6, dmg: 11, r: 0.7, cost: 2, ai: 'ranged', embers: 2, mass: 0.9, color: '#2c2420', glow: 'accent2', h: 1.3 },
    bomber: { name: '膨爆体', hp: 30, speed: 4.6, dmg: 26, r: 0.8, cost: 2, ai: 'bomber', embers: 2, mass: 0.8, color: '#3d2a1c', glow: 'crystal', h: 1.1 },
    brute: { name: '石卫', hp: 150, speed: 2.7, dmg: 22, r: 1.2, cost: 4, ai: 'brute', embers: 5, mass: 3, color: '#3a3a40', glow: 'accent', h: 2.6 },
    wisp: { name: '咒灵', hp: 52, speed: 3.4, dmg: 12, r: 0.65, cost: 3, ai: 'caster', embers: 3, mass: 0.7, color: '#20202c', glow: 'accent2', h: 1.8, fly: true },
    shield: { name: '盾卫', hp: 95, speed: 3.2, dmg: 16, r: 0.95, cost: 3, ai: 'shield', embers: 4, mass: 2, color: '#26222e', glow: 'accent2', h: 2.0 },
  };
  G.ELITE_MODS = [
    { id: 'swift', name: '迅捷', color: '#7dffb0' },
    { id: 'tough', name: '坚韧', color: '#ffd36b' },
    { id: 'blazing', name: '爆燃', color: '#ff5a3a' },
    { id: 'splitting', name: '分裂', color: '#c88cff' },
  ];

  G.BOSSES = {
    colossus: { name: '熔心巨像', title: '灰烬回廊之主', hp: 2100, r: 2.2, dmg: 24, speed: 3.2, mass: 99 },
    matriarch: { name: '镜翼女皇', title: '霜镜湖之主', hp: 3000, r: 1.8, dmg: 20, speed: 5.5, mass: 99, fly: true },
    eclipse: { name: '蚀日者', title: '王座上的吞光之物', hp: 4600, r: 2.6, dmg: 26, speed: 0, mass: 999, fly: true },
  };

  // ---------------- weapons ----------------
  G.WEAPONS = {
    blade: {
      id: 'blade', name: '灯刃', desc: '均衡的长刃。第三击范围更大、击退更强。',
      dmg: 22, combo: [1, 1.05, 1.7], swing: 0.3, recover: 0.1, range: 3.2, arc: 120, arc3: 170,
      knock: [4, 4, 11], crit: 0.05, color: '#ffd9a0', len: 1.9, unlock: 0,
    },
    hooks: {
      id: 'hooks', name: '双钩', desc: '极快的五段连击，暴击率高。最后一击会把你往前带。',
      dmg: 13, combo: [1, 1, 1.1, 1.1, 1.9], swing: 0.18, recover: 0.06, range: 2.7, arc: 140, arc3: 150,
      knock: [2, 2, 2, 3, 8], crit: 0.15, color: '#a8f0ff', len: 1.1, unlock: 120, lunge: true,
    },
    maul: {
      id: 'maul', name: '余烬重锤', desc: '缓慢沉重。第二击砸地，放出冲击波。',
      dmg: 46, combo: [1, 1.9], swing: 0.52, recover: 0.18, range: 3.5, arc: 150, arc3: 180,
      knock: [8, 14], crit: 0.05, color: '#ffb27a', len: 2.2, unlock: 180, quake: true,
    },
  };

  // ---------------- relics ----------------
  // stats: additive changes; flags read by combat hooks. stack: commons can be taken many times
  const R = (id, name, rarity, desc, stats, extra) => Object.assign({ id, name, rarity, desc, stats: stats || {} }, extra || {});
  G.RELICS = [
    R('ember_wick', '锐火灯芯', 'common', '伤害 +15%', { dmgMul: 0.15 }, { stack: true, icon: '刃' }),
    R('light_cloak', '轻盈斗篷', 'common', '移动速度 +10%', { moveSpeed: 0.1 }, { stack: true, icon: '风' }),
    R('thick_shade', '厚实灯罩', 'common', '最大生命 +20，并回复 20', { maxHp: 20 }, { stack: true, icon: '盾', heal: 20 }),
    R('quick_gloves', '迅捷手套', 'common', '攻击速度 +12%', { atkSpeed: 0.12 }, { stack: true, icon: '速' }),
    R('magnet', '余烬磁石', 'common', '拾取范围翻倍，余烬获取 +10%', { pickup: 1, emberMul: 0.1 }, { stack: true, icon: '磁' }),
    R('oil_tank', '灯油储罐', 'common', '灯能上限 +30，灯能回复 +25%', { maxEnergy: 30, energyRegen: 0.25 }, { stack: true, icon: '油' }),
    R('spiked', '尖刺护肩', 'common', '被近战命中时反弹 10 点伤害', { thorns: 10 }, { stack: true, icon: '刺' }),
    R('rekindle', '回火', 'common', '击杀敌人回复 1 点生命', { killHeal: 1 }, { stack: true, icon: '愈' }),
    R('gale_boots', '疾风靴', 'common', '冲刺冷却 -20%', { dashCd: 0.2 }, { stack: true, icon: '靴' }),
    R('stone_charm', '坚石护符', 'common', '受到伤害 -8%', { dmgTaken: 0.08 }, { stack: true, icon: '石' }),
    R('scorch', '灼烧之刃', 'common', '命中使敌人燃烧，3 秒内造成命中伤害的 30%', { burn: 0.3 }, { stack: true, icon: '焰' }),
    R('keen', '锋利边缘', 'common', '暴击率 +10%', { crit: 0.1 }, { stack: true, icon: '锋' }),
    R('far_flame', '远焰', 'common', '灯火弹伤害 +30%，弹速 +20%', { boltDmg: 0.3, boltSpeed: 0.2 }, { stack: true, icon: '弹' }),

    R('chain', '连锁闪光', 'rare', '命中有 22% 几率放出闪电，弹射 3 个敌人', { chain: 0.22 }, { icon: '电' }),
    R('orbit', '余烬卫星', 'rare', '两颗余烬环绕你，接触敌人造成伤害', { orbitals: 2 }, { icon: '环' }),
    R('triple', '三叉灯火', 'rare', '灯火弹额外向两侧各射一发', { boltExtra: 2 }, { icon: '叉' }),
    R('pierce', '穿透灯火', 'rare', '灯火弹可穿透 2 个敌人', { boltPierce: 2 }, { icon: '穿' }),
    R('fire_dash', '烈焰冲刺', 'rare', '冲刺留下火焰轨迹，灼烧敌人', { dashFire: 1 }, { icon: '迹' }),
    R('vamp', '吸血灯芯', 'rare', '造成伤害的 4% 转化为生命', { lifesteal: 0.04 }, { icon: '血' }),
    R('double_dash', '二段冲刺', 'rare', '冲刺次数 +1', { dashCharges: 1 }, { icon: '二' }),
    R('death_blast', '爆裂余烬', 'rare', '敌人死亡时爆炸，对周围造成 30 点伤害', { deathBlast: 30 }, { icon: '爆' }),
    R('frenzy', '暴击狂热', 'rare', '暴击伤害 +60%', { critDmg: 0.6 }, { icon: '狂' }),
    R('nova_core', '新星强化', 'rare', '灯焰新星冷却 -30%，范围 +30%', { novaCd: 0.3, novaRadius: 0.3 }, { icon: '星' }),
    R('aegis', '守护光环', 'rare', '获得一层吸收 20 点伤害的护盾，每 8 秒重生', { shield: 20 }, { icon: '护' }),
    R('executioner', '处决者', 'rare', '对生命低于 30% 的敌人伤害 +40%', { execute: 0.4 }, { icon: '决' }),

    R('undying', '不灭灯火', 'legendary', '死亡时以 50% 生命复活一次', { revive: 1 }, { icon: '不' }),
    R('star_core', '恒星之心', 'legendary', '每次连击的最后一击都会释放一次小新星', { comboNova: 1 }, { icon: '心' }),
    R('ember_storm', '余烬风暴', 'legendary', '击杀敌人时放出 2 颗追踪余烬', { emberStorm: 2 }, { icon: '暴' }),
    R('judgement', '光之审判', 'legendary', '每 6 秒对最多 4 个敌人降下雷击，造成 60 点伤害', { judgement: 1 }, { icon: '审' }),
    R('magma_heart', '熔岩之心', 'legendary', '燃烧伤害翻倍，燃烧的敌人死亡时火焰会扩散', { magma: 1, burn: 0.15 }, { icon: '熔' }),
    R('rage', '狂怒之火', 'legendary', '每损失 10% 生命，伤害 +5%', { rage: 0.05 }, { icon: '怒' }),
    R('eternal', '永恒之焰', 'legendary', '最大生命 +50，伤害 +20%，移速 +5%', { maxHp: 50, dmgMul: 0.2, moveSpeed: 0.05 }, { icon: '永', heal: 50 }),
  ];
  G.RELIC_BY_ID = {};
  for (const r of G.RELICS) G.RELIC_BY_ID[r.id] = r;
  G.RARITY = {
    common: { name: '普通', color: '#d8d0c4', weight: 70, price: 55 },
    rare: { name: '稀有', color: '#5fc8ff', weight: 25, price: 110 },
    legendary: { name: '传说', color: '#ffc94a', weight: 5, price: 210 },
  };

  // ---------------- meta upgrades (bought with stardust at camp) ----------------
  G.META = [
    { id: 'vigor', name: '坚韧', desc: '最大生命 +10', max: 5, cost: [30, 50, 80, 120, 170] },
    { id: 'edge', name: '锋锐', desc: '伤害 +6%', max: 5, cost: [40, 65, 100, 145, 200] },
    { id: 'flask', name: '灯油', desc: '每局灯油瓶 +1', max: 2, cost: [90, 200] },
    { id: 'greed', name: '余烬亲和', desc: '余烬获取 +12%', max: 3, cost: [35, 70, 120] },
    { id: 'swift', name: '疾行', desc: '冲刺冷却 -8%', max: 3, cost: [40, 80, 130] },
    { id: 'blessing', name: '启程祝福', desc: '开局获得一件随机普通遗物（满级为稀有）', max: 2, cost: [70, 220] },
    { id: 'phoenix', name: '复燃', desc: '每局可以复活一次', max: 1, cost: [360] },
  ];

  G.TIPS = [
    '冲刺时无敌，可以穿过敌人的攻击。',
    '近战命中会回复灯能，灯能用来发射灯火弹。',
    '影刃扑击前会蓄力发光，那是冲刺的时机。',
    '盾卫只在正面挡伤害，绕到它身后去。',
    '膨爆体死亡也会爆炸，用灯火弹在远处引爆它。',
    '每层开始时会自动存档，关掉页面也能继续。',
    '普通遗物可以叠加，稀有和传说遗物每局只能拿一次。',
    '营地里的永久强化在每次死亡后都保留。',
    '红色地面预警出现后，尽快离开那片区域。',
    '灯焰新星能把一群敌人推开，被围住时用它解围。',
  ];

  // souls mode: one dusk region (look B 暮色卡通): blue-violet light, warm lamps
  // the souls level: the ash region's palette under a dusk grade (souls.js SO.grade), Tom's pick B 暮色卡通
  G.SOULS_BIOME = Object.assign({}, G.BIOMES[0], { id: 'souls', name: '灯火墓园', sub: '黄昏的群岛', boss: null, moteColor: '#ffb070' });
})();
