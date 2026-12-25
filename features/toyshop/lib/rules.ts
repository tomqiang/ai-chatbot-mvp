// 规矩都在这里：一局的样子，加上「谁做了什么」，算出下一步的样子。不碰画面也不碰网络。

import { BEATS, COLS, COLORS, FRIENDS, LAMPS, EYES, MOVES, PATIENTS, ROUNDS, ROWS, cellName, faces, mazeAnswers, mazeMoves, ruleFor, setupOf, walk, wishText } from './setup'

export type Who = 0 | 1 // 0 店面，1 修理间
export const ROOM = ['店面', '修理间'] as const
export type Item = 'key' | 'crank' | 'duckkey' | 'battery'
export const ITEM: Record<Item, string> = { key: '火车发条', crank: '摇把', duckkey: '鸭子发条', battery: '两节电池' }

export interface State {
  seed: number
  v: number // 每变一次加一
  ack: number // 收到搭档的第几个动作
  began: number
  ended: number
  items: [Item[], Item[]]
  till: boolean
  drawer: boolean
  train: { on: boolean; at: Who; n: number; item: Item | null } // n 是开过几趟
  crank: boolean
  pins: number[] // 每一拍插在哪一排，-1 没插
  tune: { n: number; ok: boolean; pins: number[] } // 上一次摇的
  furn: number[]
  duck: { n: number; furn: number[] } // 上一次走的时候家具怎么摆
  battery: boolean // 电池捡到了
  bot: { on: boolean; round: number; salt: number; ok: boolean }
  pack: number[] // 每一格住的是谁，-1 空着
  packed: boolean
  found: boolean // 新店找到了
  push: [boolean, boolean]
  out: boolean
  bad: Partial<Record<Puzzle, number>> // 每道题答错几次
  hints: Partial<Record<string, number>> // 「题:谁」看到第几级
}

export type Puzzle = 'till' | 'drawer' | 'train' | 'tune' | 'duck' | 'bot' | 'pack' | 'map' | 'door'

export type Action =
  | { t: 'till'; v: string }
  | { t: 'wind' }
  | { t: 'send'; item: Item | null }
  | { t: 'call' }
  | { t: 'drawer'; v: number[] }
  | { t: 'crank' }
  | { t: 'pin'; c: number; r: number }
  | { t: 'play' }
  | { t: 'furn'; i: number; to: number }
  | { t: 'duck' }
  | { t: 'bot' }
  | { t: 'press'; m: number }
  | { t: 'pack'; toy: number; slot: number } // slot 是 -1 就拿出来
  | { t: 'map'; at: number }
  | { t: 'push'; on: boolean; both?: boolean }
  | { t: 'hint'; id: Puzzle }

export function newState(seed: number, now: number): State {
  const s = setupOf(seed)
  return {
    seed, v: 1, ack: 0, began: now, ended: 0, items: [[], []], till: false, drawer: false,
    train: { on: false, at: 0, n: 0, item: null }, crank: false, pins: Array(BEATS).fill(-1), tune: { n: 0, ok: false, pins: [] },
    furn: [...s.maze.furn], duck: { n: 0, furn: [] }, battery: false, bot: { on: false, round: 0, salt: 0, ok: false },
    pack: [-1, -1, -1, -1, -1], packed: false, found: false, push: [false, false], out: false, bad: {}, hints: {},
  }
}

export function validState(x: unknown): x is State {
  const s = x as State | null
  return !!s && Number.isInteger(s.seed) && Number.isInteger(s.v) && Number.isInteger(s.ack) && Array.isArray(s.items) && Array.isArray(s.items[0]) && Array.isArray(s.items[1]) &&
    !!s.train && Array.isArray(s.pins) && s.pins.length === BEATS && !!s.tune && Array.isArray(s.furn) && s.furn.length === 3 && !!s.duck && Array.isArray(s.duck.furn) &&
    !!s.bot && Array.isArray(s.pack) && s.pack.length === 5 && Array.isArray(s.push) && !!s.bad && !!s.hints
}

export const redOpen = (s: State) => s.tune.ok
export const blueOpen = (s: State) => s.bot.ok
export const yellowOpen = (s: State) => s.packed
export const locksOpen = (s: State) => redOpen(s) && blueOpen(s) && yellowOpen(s)
export const faceNow = (s: State) => faces(setupOf(s.seed).manual, s.seed, s.bot.salt)[Math.min(s.bot.round, ROUNDS - 1)]

const int = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi

// 不合规矩的动作原样返回同一个对象，什么都不变。
export function step(s: State, who: Who, a: Action, now: number): State {
  const next = act(s, who, a, now)
  return next === s ? s : { ...next, v: s.v + 1 }
}

function act(s: State, who: Who, a: Action, now: number): State {
  const setup = setupOf(s.seed)
  const has = (i: Item) => s.items[who].includes(i)
  const give = (to: Who, ...got: Item[]): [Item[], Item[]] => (to ? [s.items[0], [...s.items[1], ...got]] : [[...s.items[0], ...got], s.items[1]])
  const drop = (i: Item): [Item[], Item[]] => (who ? [s.items[0], s.items[1].filter((x) => x !== i)] : [s.items[0].filter((x) => x !== i), s.items[1]])
  const wrong = (p: Puzzle): State => ({ ...s, bad: { ...s.bad, [p]: (s.bad[p] ?? 0) + 1 } })
  if (s.out) return s

  switch (a.t) {
    case 'till':
      if (who || s.till || typeof a.v !== 'string') return s
      return a.v === String(setup.till.price[setup.till.who]) ? { ...s, till: true, items: give(0, 'key', 'crank') } : wrong('till')
    case 'drawer':
      if (!who || s.drawer || !Array.isArray(a.v) || a.v.length !== 5) return s
      return a.v.every((c, i) => c === setup.rings[i]) ? { ...s, drawer: true, items: give(1, 'duckkey') } : wrong('drawer')
    case 'wind':
      return who || s.train.on || !has('key') ? s : { ...s, items: drop('key'), train: { ...s.train, on: true } }
    case 'send': {
      if (!s.train.on || s.train.at !== who || (a.item !== null && !has(a.item))) return s
      const to = (1 - who) as Who
      const items = a.item ? drop(a.item) : s.items
      if (a.item) items[to] = [...items[to], a.item]
      return { ...s, items, train: { on: true, at: to, n: s.train.n + 1, item: a.item } }
    }
    case 'call':
      return !s.train.on || s.train.at === who ? s : { ...s, train: { on: true, at: who, n: s.train.n + 1, item: null } }
    case 'crank':
      return !who || s.crank || !has('crank') ? s : { ...s, crank: true, items: drop('crank') }
    case 'pin': {
      if (!who || s.tune.ok || !int(a.c, 0, BEATS - 1) || !int(a.r, 0, 2)) return s
      const pins = [...s.pins]
      pins[a.c] = pins[a.c] === a.r ? -1 : a.r
      return { ...s, pins }
    }
    case 'play': {
      if (!who || !s.crank || s.tune.ok || s.pins.every((p) => p < 0)) return s
      const ok = s.pins.every((p, i) => p === setup.tune[i])
      return { ...(ok ? s : wrong('tune')), tune: { n: s.tune.n + 1, ok, pins: [...s.pins] } }
    }
    case 'furn': {
      if (who || s.battery || !int(a.i, 0, 2) || !int(a.to, 0, COLS * ROWS - 1)) return s
      if (s.furn.includes(a.to) || a.to === setup.maze.start || setup.maze.goals.includes(a.to)) return s
      const furn = [...s.furn]
      furn[a.i] = a.to
      return { ...s, furn }
    }
    case 'duck': {
      if (!who || s.battery || !has('duckkey')) return s
      const duck = { n: s.duck.n + 1, furn: [...s.furn] }
      if (!walk(setup.maze, s.furn).found) return { ...wrong('duck'), duck }
      const items = drop('duckkey')
      items[1] = [...items[1], 'battery']
      return { ...s, duck, battery: true, items }
    }
    case 'bot':
      return who || s.bot.on || !has('battery') ? s : { ...s, items: drop('battery'), bot: { ...s.bot, on: true } }
    case 'press': {
      if (who || !s.bot.on || s.bot.ok || !int(a.m, 0, 3)) return s
      const rule = setup.manual[ruleFor(setup.manual, faceNow(s))]
      if (rule.move !== a.m) return { ...wrong('bot'), bot: { on: true, round: 0, salt: s.bot.salt + 1, ok: false } }
      const round = s.bot.round + 1
      return { ...s, bot: { ...s.bot, round, ok: round >= ROUNDS } }
    }
    case 'pack': {
      if (!who || s.packed || !int(a.toy, 0, 4) || !int(a.slot, -1, 4)) return s
      const pack = [...s.pack]
      const from = pack.indexOf(a.toy)
      if (from === a.slot) return s
      if (from >= 0) pack[from] = a.slot >= 0 ? pack[a.slot] : -1 // 两件玩具换位置
      if (a.slot >= 0) pack[a.slot] = a.toy
      if (pack.includes(-1)) return { ...s, pack }
      const ok = pack.every((toy, i) => setup.home[toy] === i)
      return { ...(ok ? s : wrong('pack')), pack, packed: ok }
    }
    case 'map':
      if (who || !locksOpen(s) || s.found || !int(a.at, 0, 24) || a.at === setup.trip.start) return s
      return a.at === setup.trip.goal ? { ...s, found: true } : wrong('map')
    case 'push': {
      if (!s.found) return s
      const on = a.on === true
      const push: [boolean, boolean] = a.both ? [on, on] : who ? [s.push[0], on] : [on, s.push[1]]
      if (push[0] === s.push[0] && push[1] === s.push[1]) return s
      const out = push[0] && push[1]
      return { ...s, push, out, ended: out ? now : 0 }
    }
    case 'hint': {
      if (!open(s, who).includes(a.id)) return s
      const k = `${a.id}:${who}`
      const n = s.hints[k] ?? 0
      return n >= 3 ? s : { ...s, hints: { ...s.hints, [k]: n + 1 } }
    }
  }
  return s
}

// 这个人眼下能动手、或者帮得上忙的题。提示只给这些。
export function open(s: State, who: Who): Puzzle[] {
  const out: Puzzle[] = []
  if (!s.till) out.push('till')
  if (!s.drawer) out.push('drawer')
  if (s.till && !s.train.on) out.push('train')
  if (s.till && !s.tune.ok) out.push('tune')
  if (s.drawer && !s.battery) out.push('duck')
  if (s.battery && !s.bot.ok) out.push('bot')
  if (!s.packed) out.push('pack')
  if (locksOpen(s) && !s.found) out.push('map')
  if (s.found && !s.out) out.push('door')
  return out
}

export const PUZZLE: Record<Puzzle, string> = {
  till: '收银机', drawer: '工具柜', train: '小火车', tune: '八音盒', duck: '发条鸭', bot: '机器人', pack: '装箱', map: '新店在哪', door: '推门',
}

// 三级提示：往哪看、怎么想、答案。两边看到的不一样，都只说这个人用得上的。
export function hint(s: State, who: Who, id: Puzzle, level: 1 | 2 | 3): string {
  const p = setupOf(s.seed)
  const i = level - 1
  const pair = (shop: [string, string, string], work: [string, string, string]) => (who ? work : shop)[i]
  switch (id) {
    case 'till':
      return pair(
        ['收银机上贴着一张便条，念给搭档听。', `修理费写在隔壁墙上的修理单里，问「${PATIENTS[p.till.who]}」那一行。`, `按 ${p.till.price[p.till.who]}，再按「开」。`],
        ['墙上有一张修理单，搭档那边有东西要用价钱来开。', '问搭档：便条上写的是哪件玩具？把那一行的价钱告诉他。', `${PATIENTS[p.till.who]}的修理费是 ${p.till.price[p.till.who]}。`],
      )
    case 'drawer':
      return pair(
        ['地上有一摞彩色套圈，搭档那边有五个一样颜色的按钮。', '从最上面那个小圈开始，一个一个报颜色。', `从上到下：${p.rings.map((c) => COLORS[c]).join('、')}。`],
        ['柜子上刻着一摞圈和一个向下的箭头。', '搭档那边有一摞真的套圈，请他从上往下报颜色。', `依次按：${p.rings.map((c) => COLORS[c]).join('、')}。`],
      )
    case 'train':
      return pair(
        ['小火车不动，是因为没上发条。', '点一下小火车，用上从收银机里拿到的发条。', '点小火车，再点「上发条」。它能帮你们送东西。'],
        ['小火车停在搭档那边。', '它要用收银机里的发条，搭档已经拿到了。', '请搭档点小火车，再点「上发条」。'],
      )
    case 'tune': {
      const rows = p.tune.map((r) => ['上', '中', '下'][r]).join('、')
      return pair(
        ['搭档的八音盒有三排孔、六拍，你的架子正好三层、六列。', '八音盒盖子上画着黄鸭子。告诉搭档，每一列的黄鸭子站在第几层；薄荷色的不算。摇把记得用火车送过去。', `六列黄鸭子依次在：${rows}。`],
        ['八音盒缺一个摇把，搭档那边有。盖子上画的是谁？', '搭档的架子有三层六列。每一列的黄鸭子站在第几层，这一拍就插第几排。', `六拍依次插：${rows}。装好摇把再摇。`],
      )
    }
    case 'duck': {
      const now = s.furn
      const best = mazeAnswers(p.maze).reduce((a, b) => (mazeMoves(now, b) < mazeMoves(now, a) ? b : a))
      const names = best.map(cellName).join('、')
      return pair(
        ['你挪娃娃屋里的小家具，隔壁的真家具也会跟着动。', '发条鸭一直往前走，撞到东西就右转。问搭档鸭子从哪出发、两节电池在哪两格，用家具给它挡路。', `三件家具摆到 ${names}，哪件放哪都行，然后请搭档放鸭子。`],
        ['油漆没干，人踩不得，鸭子可以。鸭子一直往前走，撞到东西就右转。', '家具你搬不动，但搭档的娃娃屋能让它们动。告诉他哪一格该有东西挡着，鸭子才会拐到两节电池那里。', `请搭档把三件家具摆到 ${names}，再给鸭子上发条。`],
      )
    }
    case 'bot': {
      const f = faceNow(s)
      const m = MOVES[p.manual[ruleFor(p.manual, f)].move]
      return s.bot.on
        ? pair(
            ['告诉搭档三件事：眼睛形状、天线颜色、肚子亮几盏灯。', '说明书在搭档墙上，从上往下找，第一条对上的才算。', `这一回合：${m}。`],
            ['黄色的那张是机器人说明书，搭档在等你念。', '先问清楚眼睛、天线、肚子，再从上往下找，第一条对上就停。', `它现在是${EYES[f.eyes]}眼睛、${LAMPS[f.lamp]}天线、亮 ${f.belly} 盏灯，要${m}。`],
          )
        : pair(
            ['机器人没电了，搭档刚捡到两节电池。', '请搭档把电池放上小火车。火车不在他那边，他可以按铃叫过去。', '电池送到以后，点机器人，再点「装电池」。'],
            ['鸭子叼回来的电池，是搭档那边机器人的。', '点小火车把电池送过去。火车不在你这边就按「叫火车过来」。', '点小火车，选电池，再点「开车」。'],
          )
    }
    case 'pack': {
      const order = [0, 1, 2, 3, 4].map((slot) => FRIENDS[p.home.indexOf(slot)]).join('、')
      return pair(
        ['软木板上钉着三张心愿卡，念给搭档听。', `你这边写着：${p.wishes[0].map(wishText).join('；')}。`, `从左到右是：${order}。`],
        ['五件玩具要装进五个格子。你有三条心愿，搭档的软木板上还有三条。', '先放位置最死的那件，再看谁要挨着谁。', `从左到右放：${order}。`],
      )
    }
    case 'map':
      return pair(
        ['三把锁都开了，老棕还是不让开。点一下老棕。', '搭档手上有搬家单，请他一句一句念，你用手指在地图上跟着走。', `新店在从左数第 ${(p.trip.goal % 5) + 1} 列、从上数第 ${Math.floor(p.trip.goal / 5) + 1} 排。`],
        ['修理单旁边掉下来一张搬家单，念给搭档听。', '左转右转是照走路的人来说的。往下走的时候，他的右边在地图的左边。', `新店在从左数第 ${(p.trip.goal % 5) + 1} 列、从上数第 ${Math.floor(p.trip.goal / 5) + 1} 排。`],
      )
    case 'door':
      return ['门要两个人一起推。', '说好「一、二、三」，两边同时按住。', '两边都按住「推门」不放。'][i]
  }
}

// 刚刚发生了什么，两台设备各说各的。
export function news(a: State, b: State, who: Who): string[] {
  const out: string[] = []
  const say = (yes: boolean, shop: string, work: string) => {
    const s = who ? work : shop
    if (yes && s) out.push(s)
  }
  say(!a.till && b.till, '收银机开了：火车发条、摇把', '隔壁「叮」的一声，收银机开了')
  say(!a.drawer && b.drawer, '隔壁的工具柜开了', '抽屉弹开了：鸭子发条')
  say(!a.train.on && b.train.on, '小火车能跑了，它可以替你们送东西', '墙洞那边传来小火车的汽笛')
  if (b.train.n > a.train.n && b.train.item) {
    const i = ITEM[b.train.item]
    say(true, b.train.at === 0 ? `小火车送来了：${i}` : `${i}送过去了`, b.train.at === 1 ? `小火车送来了：${i}` : `${i}送过去了`)
  }
  say(!a.crank && b.crank, '', '摇把装好了')
  say(!a.tune.ok && b.tune.ok, '架子上的鸭子跟着唱起来，红锁开了', '曲子对了，隔壁的红锁开了')
  say(!a.battery && b.battery, '鸭子在隔壁捡到了两节电池', '鸭子叼回了两节电池')
  say(!a.bot.on && b.bot.on, '机器人醒了', '隔壁的机器人醒了')
  say(!a.bot.ok && b.bot.ok, '机器人高兴得转圈，蓝锁开了', '机器人认出你们了，蓝锁开了')
  say(!a.packed && b.packed, '玩具都装好了，黄锁开了', '每件玩具都满意了，黄锁开了')
  say(!locksOpen(a) && locksOpen(b), '三把锁都开了，老棕却坐到了门口', '三把锁都开了，墙上掉下来一张搬家单')
  say(!a.found && b.found, '玩具们知道了：新店也有它们的位置', '玩具们知道了：新店也有它们的位置')
  return out
}
