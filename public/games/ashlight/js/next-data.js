// 烬灯 ASHLIGHT — next expansion data: 雾林钟塔 region, new foes, weapons, charms, NPCs, lore, meta systems.
// Pure data + pure logic only (no Babylon), so headless tests can load it directly.
(function () {
  const G = window.G;
  const N = (G.next = G.next || {});

  // ---------------------------------------------------------------- region 2: 雾林钟塔
  // Rooms extend the souls grid southward (ids 10+), existing room ids/coords untouched for save compat.
  // id, cx, cy, w, h, shape, name, kind: bonfire|boss|secret|souls
  N.REGION2_ROOMS = [
    [12, 14, 104, 15, 13, 'oct', '雾林入口', 'bonfire'],
    [13, 38, 104, 15, 13, 'rect', '枯木回廊', 'souls'],
    [14, 62, 104, 15, 15, 'cross', '石灯小径', 'souls'],
    [15, 86, 104, 15, 13, 'rect', '墓园外围', 'souls'],
    [16, 86, 128, 13, 13, 'oct', '钟塔前庭', 'bonfire'],
    [17, 110, 128, 17, 17, 'round', '雾钟之庭', 'boss'],
    [18, 62, 128, 13, 11, 'rect', '沉钟侧廊', 'souls'],
    [19, 38, 128, 11, 11, 'rect', '隐藏树洞', 'secret'],
    [20, 110, 104, 11, 9, 'rect', '雾门回廊', 'souls'],
  ];
  // [a, b, horizontalFirst, gate] gate: 'shortcut' opens from b side only, 'hidden' is a hidden wall, 'fog' is a fog gate
  N.REGION2_LINKS = [
    [0, 12, 0, null], [12, 13, 1, null], [13, 14, 1, null], [14, 15, 1, null],
    [15, 16, 0, null], [16, 18, 1, null], [18, 14, 0, null], [13, 19, 0, 'hidden'],
    [15, 20, 1, null], [20, 17, 0, 'fog'], [16, 17, 1, 'shortcut'], [13, 1, 0, 'shortcut'],
  ];
  N.REGION2_BONFIRES = [
    { room: 12, name: '雾林入口' }, { room: 16, name: '钟塔前庭' }, { room: 17, name: '雾钟之庭', afterBoss: true },
  ];
  // darkness rooms: lantern light matters, shadow foes spawn until the stone lamp is lit
  N.DARK_ROOMS = [13, 14, 18];
  // stone lamps: light all five for the hidden ending flag
  N.STONE_LAMPS = [
    { id: 'lamp1', room: 13, dx: 5, dy: -4, name: '枯木石灯' },
    { id: 'lamp2', room: 14, dx: 0, dy: 5, name: '小径石灯' },
    { id: 'lamp3', room: 15, dx: -5, dy: 4, name: '墓园石灯' },
    { id: 'lamp4', room: 18, dx: 4, dy: 3, name: '侧廊石灯' },
    { id: 'lamp5', room: 20, dx: 3, dy: -2, name: '雾门石灯' },
  ];
  // [room, type, dx, dy, ambush, eliteAffix]
  N.REGION2_SPAWNS = [
    [13, 'charger', 2, 0, 0, null], [13, 'minion', -4, 3, 1, null],
    [14, 'spitterPlant', 5, -5, 0, null], [14, 'ghost', 0, 2, 0, null], [14, 'minion', -5, -3, 1, null],
    [15, 'warrior', 0, 0, 0, 'tough'], [15, 'rogue', 5, -3, 0, null], [15, 'charger', -5, 3, 0, null],
    [18, 'summoner', 3, 0, 0, null], [18, 'ghost', -3, -2, 0, 'swift'],
    [19, 'mage', 0, 2, 0, 'blazing'],
    [20, 'warrior', 0, 0, 0, null], [20, 'spitterPlant', 4, 2, 0, null],
  ];
  N.REGION2_ITEMS = [
    { id: 'spear', room: 19, dx: 0, dy: -2, name: '雾林长矛', text: '获得新武器：雾林长矛（篝火处切换）', chest: true },
    { id: 'charm_lantern', room: 14, dx: -5, dy: 5, name: '提灯护符', text: '获得护符：提灯护符', chest: true },
    { id: 'daggers', room: 18, dx: -4, dy: -3, name: '双生短匕', text: '获得新武器：双生短匕（篝火处切换）', chest: true },
    { id: 'mat1', room: 15, dx: 5, dy: 4, name: '余烬钢', text: '获得余烬钢 ×1（铁匠处强化武器）' },
    { id: 'mat2', room: 20, dx: -3, dy: 2, name: '余烬钢', text: '获得余烬钢 ×1' },
    { id: 'firepot1', room: 13, dx: -5, dy: -4, name: '火壶', text: '获得火壶 ×2' },
  ];
  N.LORE = [
    { id: 'lore1', room: 12, dx: 4, dy: -4, name: '风化石碑', text: '「雾起时，守灯人敲钟。钟声所至，亡者安睡。」' },
    { id: 'lore2', room: 14, dx: 5, dy: 5, name: '石灯铭文', text: '「五盏石灯全亮之夜，雾会自己散开。」' },
    { id: 'lore3', room: 16, dx: -4, dy: -4, name: '钟塔石碑', text: '「雾钟守望者曾是敲钟人。他把自己的影子留在了钟里。」' },
    { id: 'lore4', room: 19, dx: 3, dy: 3, name: '树洞刻字', text: '「一二到此一游。布布看到这行字，说明你找到啦！」' },
  ];

  // ---------------------------------------------------------------- new foes (behaviour stats; bodies in next-foes.js)
  N.NEW_FOES = {
    charger: { name: '雾林冲锋兽', hp: 140, poise: 34, souls: 160, r: 0.8, scale: 1.15, walk: 2.2, run: 5.2, sight: 15,
      charge: { windup: 0.75, speed: 15, dmg: 26, dur: 1.1, stunWall: 2.4, cd: 2.6 }, bite: { dmg: 14, reach: 2.2, arc: 80 } },
    spitterPlant: { name: '喷吐花', hp: 95, poise: 60, souls: 130, r: 0.7, scale: 1.1, walk: 0, run: 0, sight: 19, rooted: true,
      spit: { windup: 0.65, dmg: 16, speed: 11, arc: 0.55, cd: 3.2, poison: 4 } },
    ghost: { name: '雾中幽灵', hp: 85, poise: 16, souls: 170, r: 0.6, scale: 1.0, walk: 2.6, run: 4.6, sight: 17, fly: true,
      dive: { windup: 0.6, speed: 14, dmg: 20, cd: 3.4 } },
    summoner: { name: '唤雾者', hp: 110, poise: 22, souls: 240, r: 0.6, scale: 1.05, walk: 1.7, run: 3.4, sight: 17,
      summon: { every: 9, n: 2, cap: 4 }, bolt: { dmg: 15, speed: 9, cd: 3.0 } },
    bellkeeper: { name: '雾钟守望者', title: '钟里的影子', hp: 2600, poise: 170, souls: 4200, r: 1.6, scale: 2.5, walk: 2.2, run: 5.0, sight: 42, boss: true },
  };
  // elite affixes (souls mode); multipliers + behaviour flags
  N.AFFIXES = {
    swift: { name: '迅捷', color: '#7dffb0', speedMul: 1.35, hpMul: 1.25, soulsMul: 2.2 },
    tough: { name: '坚韧', color: '#ffd36b', hpMul: 2.1, poiseMul: 2.0, soulsMul: 2.4 },
    blazing: { name: '爆燃', color: '#ff5a3a', hpMul: 1.4, soulsMul: 2.4, explode: { r: 3.4, dmg: 24 } },
    splitting: { name: '分裂', color: '#c88cff', hpMul: 1.3, soulsMul: 2.2, split: 2 },
    vampiric: { name: '汲血', color: '#ff7aa8', hpMul: 1.5, soulsMul: 2.6, lifesteal: 0.5 },
    thorned: { name: '荆棘', color: '#9ad870', hpMul: 1.5, soulsMul: 2.4, thorns: 6 },
  };

  // ---------------------------------------------------------------- weapons (souls movesets, hero.js MOVES shape)
  N.WEAPONS2 = {
    blade: { id: 'blade', name: '灯刃', desc: '均衡的长刃。', skin: 'steel' },
    spear: { id: 'spear', name: '雾林长矛', desc: '突刺距离长，判定窄，适合拉开距离戳。', skin: 'spear',
      moves: {
        l1: { dur: 0.52, hit: [0.26, 0.4], dmg: 24, stam: 13, arc: 46, reach: 3.7, kind: 'thrust', lunge: 2.8, poise: 10, knock: 4, stop: 0.6 },
        l2: { dur: 0.52, hit: [0.26, 0.4], dmg: 25, stam: 13, arc: 46, reach: 3.7, kind: 'thrust', lunge: 2.8, poise: 10, knock: 4, stop: 0.6 },
        l3: { dur: 0.78, hit: [0.4, 0.54], dmg: 44, stam: 20, arc: 60, reach: 4.0, kind: 'thrust', lunge: 4.2, poise: 22, knock: 8, stop: 0.66 },
        heavy: { dur: 1.05, hit: [0.48, 0.6], dmg: 62, stam: 28, arc: 70, reach: 3.9, kind: 'sweep', lunge: 2.2, poise: 38, knock: 14, heavy: true, stop: 0.72 },
        run: { dur: 0.66, hit: [0.22, 0.4], dmg: 36, stam: 20, arc: 40, reach: 3.9, kind: 'thrust', lunge: 8.5, poise: 20, knock: 6, stop: 0.6 },
        roll: { dur: 0.58, hit: [0.2, 0.38], dmg: 28, stam: 16, arc: 80, reach: 3.4, kind: 'sweep', lunge: 3.2, poise: 12, knock: 5, stop: 0.6 },
      } },
    daggers: { id: 'daggers', name: '双生短匕', desc: '极快的五段连击，暴击高，处决更疼。', skin: 'daggers', critMul: 1.5, riposteMul: 1.3,
      moves: {
        l1: { dur: 0.36, hit: [0.18, 0.3], dmg: 15, stam: 8, arc: 110, reach: 2.3, kind: 'slashR', lunge: 2.0, poise: 6, knock: 2, stop: 0.55 },
        l2: { dur: 0.36, hit: [0.18, 0.3], dmg: 15, stam: 8, arc: 110, reach: 2.3, kind: 'slashL', lunge: 2.0, poise: 6, knock: 2, stop: 0.55 },
        l3: { dur: 0.42, hit: [0.22, 0.34], dmg: 19, stam: 10, arc: 130, reach: 2.4, kind: 'slashR', lunge: 2.6, poise: 8, knock: 3, stop: 0.58 },
        heavy: { dur: 0.8, hit: [0.38, 0.52], dmg: 48, stam: 22, arc: 60, reach: 2.6, kind: 'thrust', lunge: 4.6, poise: 18, knock: 6, heavy: true, stop: 0.7 },
        run: { dur: 0.55, hit: [0.18, 0.34], dmg: 26, stam: 16, arc: 70, reach: 2.7, kind: 'thrust', lunge: 7.0, poise: 12, knock: 4, stop: 0.6 },
        roll: { dur: 0.48, hit: [0.16, 0.32], dmg: 22, stam: 13, arc: 140, reach: 2.4, kind: 'slashL', lunge: 3.4, poise: 8, knock: 3, stop: 0.58 },
      } },
  };
  N.UPGRADE = { max: 3, dmgPerLevel: 0.12, souls: [300, 700, 1400], mats: [1, 2, 3] }; // +1..+3
  N.RESPEC_COST = 800;

  // ---------------------------------------------------------------- charms (equip 2) & consumables
  N.CHARMS = [
    { id: 'charm_lantern', name: '提灯护符', desc: '提灯照亮范围 +60%，黑暗区影子更少靠近', icon: '灯', fx: { lampRadius: 1.6 } },
    { id: 'charm_wind', name: '疾风护符', desc: '翻滚精力消耗 -30%', icon: '风', fx: { rollCostMul: 0.7 } },
    { id: 'charm_stone', name: '坚石护符', desc: '受到伤害 -12%', icon: '石', fx: { dmgTakenMul: 0.88 } },
    { id: 'charm_ember', name: '余烬护符', desc: '余烬获取 +25%', icon: '烬', fx: { soulsMul: 1.25 } },
    { id: 'charm_bell', name: '小钟护符', desc: '弹反判定窗口 +50%', icon: '钟', fx: { parryWindowMul: 1.5 } },
    { id: 'charm_cat', name: '猫爪护符', desc: '落地与翻滚后摇更短，移速 +6%', icon: '猫', fx: { moveMul: 1.06, recoverMul: 0.8 } },
  ];
  N.CONSUMABLES = [
    { id: 'firepot', name: '火壶', desc: '投掷火焰，范围伤害 55', icon: '壶', price: 120, dmg: 55, r: 3.2 },
    { id: 'knife', name: '飞刀', desc: '直线飞刀，伤害 30', icon: '刀', price: 60, dmg: 30 },
    { id: 'antidote', name: '解毒丸', desc: '解除中毒并回复 30 生命', icon: '药', price: 90, heal: 30 },
    { id: 'oil', name: '灯油', desc: '提灯大亮 30 秒，驱散影子', icon: '油', price: 100, dur: 30 },
  ];

  // ---------------------------------------------------------------- NPCs & questline
  N.NPCS = [
    { id: 'smith', name: '铁匠老炉', role: 'smith', home: 0, lines: ['武器钝了？余烬钢拿来，我给你敲亮。', '守灯人那把斧子，也是我年轻时打的。'] },
    { id: 'merchant', name: '游商阿雾', role: 'merchant', home: 12, lines: ['雾里做生意，童叟无欺。', '火壶飞刀，居家旅行必备。'] },
    { id: 'knight', name: '流浪骑士', role: 'knight', home: 1, lines: ['我也在找钟声的源头。', '前面雾大，提灯别灭。'] },
  ];
  // knight moves as flags progress; final stop is the camp bonfire
  N.KNIGHT_STOPS = [
    { room: 1, need: null, line: '墓园的骷髅不可怕，可怕的是雾里的东西。' },
    { room: 13, need: 'enteredForest', line: '你也进雾林了？石灯记得点，影子怕光。' },
    { room: 16, need: 'litBellBonfire', line: '钟塔就在前面。守望者……曾经是我的队长。' },
    { room: 0, need: 'bellDead', line: '钟声停了。谢谢你，提灯的小家伙。', reward: 'charm_bell' },
  ];

  // ---------------------------------------------------------------- meta: achievements, bestiary, messages
  N.ACHIEVEMENTS = [
    { id: 'first_bonfire', name: '点亮第一盏灯', desc: '点燃任意篝火' },
    { id: 'keeper', name: '守灯人倒下', desc: '击败守灯人' },
    { id: 'forest', name: '走进雾林', desc: '到达雾林入口' },
    { id: 'bell', name: '雾钟停歇', desc: '击败雾钟守望者' },
    { id: 'all_lamps', name: '五灯全亮', desc: '点亮全部五盏石灯' },
    { id: 'hidden_end', name: '雾散之夜', desc: '达成隐藏结局' },
    { id: 'parry10', name: '弹反高手', desc: '累计弹反 10 次' },
    { id: 'upgrade3', name: '神兵利器', desc: '任意武器强化到 +3' },
    { id: 'ngplus', name: '再临', desc: '进入二周目' },
    { id: 'bossrush', name: '连战连捷', desc: '通关 Boss Rush' },
    { id: 'collector', name: '收藏家', desc: '集齐全部护符' },
    { id: 'lore_all', name: '读碑人', desc: '读完全部石碑' },
  ];
  N.BESTIARY = {
    minion: '提着破刀的骷髅兵，招式老实，适合练弹反。', warrior: '举盾的骷髅战士，正面难打，绕后或重击破防。',
    rogue: '弩手，爱拉开距离，翻滚接近它。', mage: '术士会召唤和放追踪法球，优先处理。',
    brute: '蛮力骨卫，霸体沉重，长后摇是绕背的窗口。', assassin: '影刺骷髅双刀快攻，血薄韧低。',
    bomber: '烬爆骷髅会自爆，远程引爆最安全。',
    charger: '雾林冲锋兽：蓄力刨地就是要冲锋，诱它撞墙会眩晕。',
    spitterPlant: '喷吐花：固定炮台，抛物线毒液，贴身打它。',
    ghost: '雾中幽灵：盘旋后俯冲，听尖啸声翻滚。',
    summoner: '唤雾者：周期召唤小怪，先杀它。',
    boss: '守灯人·骨王：武器闪光即出手，二阶段落灯如雨。',
    bellkeeper: '雾钟守望者：钟声会震退并召唤影子，敲钟可打断它。',
    owl: '蚀月天鸮：星穹之主，羽刃与月蚀。',
  };
  N.MESSAGE_TEMPLATES = [
    '前面有埋伏', '小心头顶', '试试弹反', '篝火就在前面', '隐藏墙在这附近', '别贪刀',
    '翻滚时机很重要', '先点石灯', '它怕火', '绕到它身后', '一二说加油', '提灯别灭',
  ];

  // ---------------------------------------------------------------- pure logic
  N.weaponDmgMul = (level) => 1 + N.UPGRADE.dmgPerLevel * Math.max(0, Math.min(N.UPGRADE.max, level || 0));
  N.upgradeCost = (level) => (level >= N.UPGRADE.max ? null : { souls: N.UPGRADE.souls[level], mats: N.UPGRADE.mats[level] });
  N.ngPlusScale = (ng) => ({ hp: 1 + 0.45 * (ng || 0), dmg: 1 + 0.3 * (ng || 0), souls: 1 + 0.6 * (ng || 0) });
  N.affixApply = function (def, affixId) {
    const a = N.AFFIXES[affixId]; if (!a) return def;
    const d = Object.assign({}, def);
    d.hp = Math.round(def.hp * (a.hpMul || 1)); d.poise = Math.round(def.poise * (a.poiseMul || 1));
    d.souls = Math.round(def.souls * (a.soulsMul || 1));
    if (a.speedMul) { d.walk = (def.walk || 0) * a.speedMul; d.run = (def.run || 0) * a.speedMul; }
    d.affix = affixId; d.elite = true;
    return d;
  };
  // fresh souls-save extension fields (merged into existing save, never resets old fields)
  N.freshExt = () => ({
    region2: false, lamps: [], bellDead: false, hiddenEnd: false, gate2: false, hiddenWall: false,
    weapon: 'blade', weaponsOwned: ['blade'], weaponLv: {}, mats: 0,
    charmsOwned: [], charmsEq: [], consumables: { firepot: 0, knife: 0, antidote: 0, oil: 0 },
    npc: { knightStage: 0, talked: {} }, loreRead: [], achievements: [], bestiarySeen: [],
    ng: 0, bossRushBest: 0, bossRush4Best: 0, parries: 0, messages: [], bloodstains: [], ghost: null,
    a11y: { dmgTaken: 1, shake: true, autoLock: false, touchLayout: 'right' },
    weather: 'auto', photo: false,
    towerTop: false, caveLoot: false, ending: '', npcCamp: false,
  });
  N.ensureExt = function (D) {
    if (!D.ext || typeof D.ext !== 'object') D.ext = N.freshExt();
    const f = N.freshExt();
    for (const k in f) if (D.ext[k] === undefined) D.ext[k] = f[k];
    for (const k in f.a11y) if (D.ext.a11y[k] === undefined) D.ext.a11y[k] = f.a11y[k];
    for (const k in f.consumables) if (D.ext.consumables[k] === undefined) D.ext.consumables[k] = 0;
    return D.ext;
  };
  N.charmFx = function (eq) {
    const fx = {};
    for (const id of eq || []) {
      const c = N.CHARMS.find((x) => x.id === id); if (!c) continue;
      for (const k in c.fx) fx[k] = (fx[k] == null ? 1 : fx[k]) * c.fx[k];
    }
    return fx;
  };
  N.hiddenEndingReady = (ext) => !!(ext && ext.bellDead && (ext.lamps || []).length >= N.STONE_LAMPS.length);
})();
