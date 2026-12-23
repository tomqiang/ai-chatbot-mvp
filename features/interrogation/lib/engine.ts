// 双人审讯室：失落的怀表 —— 游戏规则、锁死的真相和离线状态机。
// 这个文件不引用任何别的文件，页面和服务器都用它：离线模式直接用 mockTurn 出回答，
// 真实大模型的回答也必须经过 enforceTruthLock，大模型说错了也改不了真相和线索。

export type Role = 'A' | 'B'
export type Emotion = 'calm' | 'nervous' | 'angry' | 'broken'
export type GameStatus = 'playing' | 'confession' | 'failed'
export type ClueId = 'clue_watch' | 'clue_mud'

// 嫌疑人每一回合的回答，和要求大模型输出的 JSON 是同一个结构。
export interface SuspectTurn {
  reply: string
  emotion: Emotion
  stress_delta: number
  unlocked_clue: ClueId | null
  game_status: GameStatus
}

export const MAX_TURNS = 10
export const START_STRESS = 20
export const BREAK_POINT = 75
export const REPLY_MAX = 60

export const ROLE_NAME: Record<Role, string> = { A: '好警察 A', B: '坏警察 B' }
export const EMOTION_NAME: Record<Emotion, string> = { calm: '平静', nervous: '紧张', angry: '愤怒', broken: '动摇' }

// 真相锁死：游戏里唯一的事实来源。离线状态机和大模型都只能在这里面说话。
export const TRUTH = {
  case: '昨晚十点，庄园主人沈先生在书房遇害，他随身的银怀表不见了。',
  suspect: {
    name: '老陈',
    role: '沈家庄园的管家，干了三十年',
    personality: '老派、要面子、嘴硬，被体谅时会心软，被冤枉时会发火',
    is_killer: false,
  },
  hidden_truth: {
    what_happened:
      '九点半，老陈趁沈先生去花园散步，进书房拿走了桌上的银怀表，从后门绕过后院去镇上的当铺当了钱，还上欠债，九点五十前回到厨房。他离开书房时屋里没有人。',
    why_he_lies: '怕被当成小偷和凶手，所以一口咬定九点以后没进过书房、也没离开过厨房。',
    debt: '老陈替儿子担保借了一笔钱，债主最近天天上门催。',
    not_true: ['老陈杀了沈先生', '老陈撬过保险柜', '老陈有同伙'],
  },
  public_story: '九点以后我一直在厨房收拾，哪儿也没去，也没进过书房。',
  confession: '好，我说……九点半我进书房拿了老爷的怀表，去当铺还债。可我走的时候老爷不在屋里，人不是我害的！',
  ending:
    '老陈九点半拿走怀表时，书房里没人。他隐瞒的是偷表还债的事。十点杀害沈先生的，另有其人。',
} as const

export interface Evidence {
  id: string
  name: string
  note: string
  owner: Role | 'public'
  clue?: ClueId
}

// 开局的证物。A 和 B 各有一张只有自己能看到、能出示的牌。
export const EVIDENCE: Evidence[] = [
  { id: 'ev_watch_photo', name: '怀表照片', note: '沈先生的银怀表，表盖内侧刻着“守时”两个字', owner: 'A', clue: 'clue_watch' },
  { id: 'ev_mud', name: '后院泥脚印记录', note: '42 码胶鞋印，从厨房后门穿过后院到侧门', owner: 'B', clue: 'clue_mud' },
  { id: 'ev_brief', name: '案情简报', note: '昨晚十点沈先生在书房遇害，银怀表失踪', owner: 'public' },
  { id: 'ev_testimony', name: '老陈的证词', note: '“九点以后我一直在厨房，没进过书房。”', owner: 'public' },
]

// 审讯中解锁的公共线索。解锁后两个人都能看到，也都能出示。
export const CLUES: Record<ClueId, Evidence> = {
  clue_watch: { id: 'clue_watch', name: '经济危机', note: '老陈承认欠了债，最近被人追着要钱', owner: 'public', clue: 'clue_watch' },
  clue_mud: { id: 'clue_mud', name: '离开过厨房', note: '老陈承认昨晚出过后门，去过后院', owner: 'public', clue: 'clue_mud' },
}

export interface Question {
  role: Role
  text: string
  evidenceId?: string | null
}

export interface LogEntry {
  id: number
  who: Role | 'suspect'
  text: string
  evidenceId?: string | null
  emotion?: Emotion
  unlocked?: ClueId | null
  delta?: number
}

export interface MemoEntry {
  id: number
  who: Role
  text: string
}

export interface GameState {
  turn: number // 已经用掉的回合
  stress: number
  emotion: Emotion
  unlocked: ClueId[]
  status: GameStatus
  speaker: Role
  lastRole: Role | null
  log: LogEntry[]
  memo: MemoEntry[]
  nextId: number
}

export function newGame(): GameState {
  return {
    turn: 0,
    stress: START_STRESS,
    emotion: 'calm',
    unlocked: [],
    status: 'playing',
    speaker: 'A',
    lastRole: null,
    log: [{ id: 1, who: 'suspect', text: '两位警官，我该说的都说了。九点以后我一直在厨房。', emotion: 'calm' }],
    memo: [],
    nextId: 2,
  }
}

// 这个角色此刻能出示的证物：自己的私密证物、开局的公共证物和已经解锁的线索。
export function visibleEvidence(state: Pick<GameState, 'unlocked'>, role: Role): Evidence[] {
  return [
    ...EVIDENCE.filter((e) => e.owner === role || e.owner === 'public'),
    ...state.unlocked.map((id) => CLUES[id]),
  ]
}

export function findEvidence(id: string | null | undefined): Evidence | undefined {
  if (!id) return undefined
  return EVIDENCE.find((e) => e.id === id) ?? (id in CLUES ? CLUES[id as ClueId] : undefined)
}

// 机关词按「自然玩家会怎么问」来收：问钱、问去向、问时间线都算碰到，
// 不要求玩家猜中怀表/后院这种标准答案词。
const WATCH_WORDS = /怀表|银表|手表|表盖|当铺|当票|典当|收据|还债|欠债|欠钱|借钱|债|缺钱|手头紧|经济|工钱|工资|开销|账单|花钱|用钱|(丢|失踪|不见)[^。！？]{0,8}表|表[^。！？]{0,6}(丢|失踪|不见|在哪|见过)/
const MUD_WORDS = /后院|院子|泥|脚印|鞋印|后门|胶鞋|侧门|鞋|离开[^。！？]{0,6}厨房|不在厨房|出过门|出去过|出门|去过哪|去哪了|行踪/
const STUDY_WORDS = /书房|九点半|9点半|9:30|21:30|二十一点半/
const TIMELINE_WORDS = /几点|什么时候|九点|十点|最后一次见|在干什么|不在场|谁能证明|证明你|时间/
const MOTIVE_WORDS = /吵架|矛盾|关系|对您怎么样|对你怎么样|待遇|恨|怨|不满/
const SOFT_WORDS = /理解|难处|苦衷|相信你|信你|帮你|帮您|家人|儿子|不怪|没关系|别怕|放心|照顾|辛苦|三十年|慢慢说|不是凶手|没事的/
const HARD_WORDS = /撒谎|说谎|骗|老实|说实话|证据|坐牢|最后一次|别装|狡辩|嘴硬|交代|瞒|隐瞒|没说实话/
const ACCUSE_WORDS = /凶手|杀|害死|动手|保险柜|撬|同伙/
const ON_TOPIC_WORDS = /沈先生|老爷|厨房|昨晚|庄园|案子|出事/

// 这一问碰到了哪些机关。出示的证物只认这个角色此刻真能出示的那几张。
export function readQuestion(state: Pick<GameState, 'unlocked'>, q: Question) {
  const text = q.text
  const shown = q.evidenceId ? visibleEvidence(state, q.role).find((e) => e.id === q.evidenceId) : undefined
  return {
    watch: WATCH_WORDS.test(text) || shown?.clue === 'clue_watch',
    mud: MUD_WORDS.test(text) || shown?.clue === 'clue_mud',
    study: STUDY_WORDS.test(text),
    timeline: TIMELINE_WORDS.test(text),
    motive: MOTIVE_WORDS.test(text),
    onTopic: ON_TOPIC_WORDS.test(text),
    soft: SOFT_WORDS.test(text),
    hard: HARD_WORDS.test(text),
    accuse: ACCUSE_WORDS.test(text),
    shown,
  }
}

function pick(lines: string[], n: number) {
  return lines[n % lines.length]
}

function emotionFor(stress: number): Emotion {
  if (stress >= 70) return 'broken'
  if (stress >= 40) return 'nervous'
  return 'calm'
}

// Rephrasing or bringing different evidence is useful. Passing the same
// question to the other player verbatim is not a new line of inquiry.
export function repeats(state: GameState, q: Question): number {
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '')
  const text = normalize(q.text)
  const id = readQuestion(state, q).shown?.id
  return state.log.filter((entry) => entry.who !== 'suspect' &&
    (entry.evidenceId ?? undefined) === id && normalize(entry.text) === text).length
}

// 离线状态机：按机关、角色和当前压力给出老陈的回答，结果是确定的，方便测试。
export function mockTurn(state: GameState, q: Question): SuspectTurn {
  const hit = readQuestion(state, q)
  const knowsWatch = state.unlocked.includes('clue_watch')
  const knowsMud = state.unlocked.includes('clue_mud')
  const n = state.turn
  const repeated = repeats(state, q)
  let delta = 0
  let reply = ''
  let unlocked: ClueId | null = null
  let mood: Emotion | null = null

  if (repeated) {
    delta = repeated === 1 ? 0 : -4
    reply = repeated === 1 ? '这话刚问过了。两位还有别的证据吗？' : '（靠回椅背）翻来覆去就这一句？那我也没什么好说的。'
  } else if (hit.watch && !knowsWatch) {
    delta = hit.shown?.clue === 'clue_watch' ? 28 : 22
    unlocked = 'clue_watch'
    mood = 'nervous'
    reply = '（手一抖）怀表……我是欠了些钱，债主天天上门，可这跟老爷的事没关系！'
  } else if (hit.mud && !knowsMud) {
    delta = hit.shown?.clue === 'clue_mud' ? 22 : 16
    unlocked = 'clue_mud'
    mood = 'nervous'
    reply = '我……我是出去过一趟，倒垃圾，就一小会儿！这也犯法吗？'
  } else if (knowsMud && hit.shown?.id === 'ev_testimony' && /厨房|后门|矛盾|出门/.test(q.text)) {
    delta = 12
    reply = '（摘下眼镜）是，我说一直在厨房，是怕你们问我出门去干什么……'
  } else if (hit.accuse && !hit.soft) {
    delta = (q.role === 'B' ? 6 : 4) + (knowsWatch || knowsMud ? 4 : 0)
    mood = 'angry'
    reply = pick(
      ['我在沈家三十年，从没动过老爷一根头发！你们这是血口喷人！', '保险柜？我连密码都不知道！要抓凶手就去外面找！'],
      n
    )
  } else if (hit.study) {
    if (knowsWatch && knowsMud && state.stress >= 55) {
      delta = 12
      reply = '书房……我是进去过，就拿了一样东西，那会儿老爷根本不在屋里。'
    } else {
      delta = 5
      reply = pick(['书房？九点以后我再没进去过，问几遍都一样。', '我说了，九点以后我在厨房，书房的门我都没碰。'], n)
    }
  } else if (hit.watch) {
    delta = 10
    reply = knowsMud
      ? '那块表……我只是借出去几天，等发了工钱就赎回来，真的！'
      : '怀表的事我说过了，我欠钱是我的事，别扯到老爷身上。'
  } else if (hit.mud) {
    delta = 8
    reply = knowsWatch
      ? '后门出去是去镇上最近的路……我、我只是想快去快回。'
      : '倒个垃圾而已，你们要盯着那串脚印到什么时候？'
  } else if (hit.timeline || hit.motive) {
    // 自然地追时间线/动机也算有效审讯：两条线索齐了时追问最致命。
    if (knowsWatch && knowsMud) {
      delta = 12
      reply = '时间……我、我记不清了，你们别再问了。'
    } else if (knowsWatch || knowsMud) {
      delta = 8
      reply = pick(['那段时间我就在厨房附近，真的。', '我和老爷没什么矛盾，三十年了。'], n)
    } else {
      delta = 5
      reply = pick(['九点以后我就在厨房收拾，十点听见动静才知道出事。', '我和老爷处得好好的，能有什么矛盾。'], n)
    }
  } else if (hit.soft && q.role === 'A') {
    if (state.stress >= 55 && (knowsWatch || knowsMud)) {
      delta = 10
      reply = '（沉默很久）我儿子欠的债，我做父亲的总得管……你们会信我吗？'
    } else {
      delta = 4
      reply = pick(['谢谢你肯听我说。可我真的什么都没做。', '你是个好人，可我没什么好交代的。'], n)
    }
  } else if (hit.hard && q.role === 'B') {
    if (knowsWatch || knowsMud) {
      delta = 8
      reply = pick(['你、你别吓我……我年纪大了，经不起这样逼。', knowsMud ? '证据证据……就算我出过门，又能说明什么？' : '欠钱又不犯法，你凭什么这么说？'], n)
    } else {
      delta = 2
      mood = 'angry'
      reply = '你们没凭没据就想吓唬我？我要等律师来了再说！'
    }
  } else if (hit.soft || hit.hard) {
    // 话术用错角色也有效果，只是弱一点，不再一律按无关问题扣分。
    delta = knowsWatch || knowsMud ? 6 : 3
    reply = hit.soft ? '（叹气）你们肯听我说，我已经很感激了。' : '我说的都是实话，你们爱信不信。'
  } else if (hit.onTopic || hit.shown) {
    delta = 1
    reply = pick(['老爷的事……我知道的都说了。', '厨房那晚就我一个人，收拾到很晚。'], n)
  } else {
    delta = -3
    reply = pick(
      ['这个我不清楚，我只管厨房和杂务。', '老爷的事你们该去问别人，我一个下人知道什么。', '（低头擦着眼镜）我累了，能不能快点问完？'],
      n
    )
  }

  // 红白脸配合：两个人轮流开口，压力多涨一点。
  if (delta >= 5 && state.lastRole && state.lastRole !== q.role) delta += 3

  // 保底进展：线索到手后压力不会再掉回去，问错方向最多原地踏步。
  const floor = allCluesFloor(state.unlocked.length + (unlocked ? 1 : 0))
  const next = clamp(Math.max(state.stress + delta, floor), 0, 100)
  const allClues = new Set([...state.unlocked, ...(unlocked ? [unlocked] : [])])
  if (allClues.size === 2 && next >= BREAK_POINT) {
    return { reply: TRUTH.confession, emotion: 'broken', stress_delta: next - state.stress, unlocked_clue: unlocked, game_status: 'confession' }
  }
  return {
    reply,
    emotion: mood ?? emotionFor(next),
    stress_delta: next - state.stress,
    unlocked_clue: unlocked,
    game_status: 'playing',
  }
}

export function allCluesFloor(clueCount: number): number {
  return clueCount >= 2 ? 45 : clueCount === 1 ? 30 : 0
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n))
}

const EMOTIONS: Emotion[] = ['calm', 'nervous', 'angry', 'broken']
const LEAKS_WATCH = /赎回|拿了.{0,6}怀表|怀表.{0,6}(是我|我拿)/
const LEAKS_MUD = /后门|出去过|出过门|离开.{0,4}厨房|去过后院|倒垃圾/
// 招供前任何时候都不能说的细节：当铺、替儿子担保、具体时间线。
// （招供本身由代码写 TRUTH.confession，不经模型。）
const LEAKS_ALWAYS = /当铺|典当|当票|担保|替儿子|儿子.{0,6}(债|借钱)|九点五十|花园散步|(?:九点半|9点半|9:30|二十一点半).{0,12}(?:书房|怀表|拿|进)|(?:书房|怀表).{0,12}(?:九点半|9点半|9:30|二十一点半)/
// 欠债细节只在 clue_watch 解锁后能说；先去掉明白的否认（「我没欠债」不算泄密）。
const LEAKS_DEBT = /欠了|欠着|欠债|欠钱|债主|催债|还债|借了.{0,6}钱|被人追着要钱/
const stripDebtDenials = (reply: string) =>
  reply.replace(/(?:没有|没|不|未曾|从未|不会|哪会|怎么会)(?:欠|借)[^。！？!?；]{0,8}/g, '。')
const FALSE_ADMISSION = /我[^。！？!?；]{0,6}(杀|害|撬|动[的过了]?手)|是我[，,]?.{0,4}(杀|害|撬|动[的过了]?手)|我是凶手|我有同伙/
// 老实的否认里也有「我」和「杀」。先把这些话拿掉，剩下的还像认罪才拦。
// 只认明白的否认：「没杀」「不是我害的」算，「没想杀」「不该杀」不算，那是变着法承认。
const HARMLESS = [
  /厉害|害怕|害臊|害羞|受害/g,
  /(?:没有|没|不曾|从未|未曾|不会|不可能|不敢|哪敢|哪会|哪能|怎敢|怎么敢|怎么会|怎么可能|岂敢|岂会|何曾)(?:去|敢|对.{1,4})?(?:杀|害|撬|动手)(?!成|够|完|错)(?:过|了|人)?/g,
  /不是我(?:去|亲手)?(?:杀|害|撬|动的?手)/g,
  /谁(?:会|能|敢|要)?(?:杀|害|撬|动的?手)/g,
  /被(?!我)[^我]{0,3}(?:杀|害)/g,
  /不是(?:什么)?杀人(?:犯|凶手)?/g,
  /(?:怀疑|冤枉|诬陷|诬赖)(?:是)?我.{0,3}(?:杀|害|撬|动手)/g,
]
const admitsFalsely = (reply: string) => FALSE_ADMISSION.test(HARMLESS.reduce((text, re) => text.replace(re, '。'), reply))

// 防幻觉：任何来源的回答（离线或大模型）都要过这一关，才算这一回合的结果。
// - 线索只在这一问真碰到机关时才解锁，碰到了就一定解锁；
// - 机关没碰到时，回答里不能提前说出当铺、后门这些真相；
// - 老陈永远不会承认杀人、撬保险柜或有同伙；
// - 压力增减有上下限，没碰机关时涨不了太多；
// - 只有两条线索都解锁、压力到 80 才会招供，回合用完由游戏判负，大模型说了不算。
export function enforceTruthLock(raw: unknown, state: GameState, q: Question): SuspectTurn {
  const fallback = mockTurn(state, q)
  if (repeats(state, q)) return fallback
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const hit = readQuestion(state, q)
  const knowsWatch = state.unlocked.includes('clue_watch')
  const knowsMud = state.unlocked.includes('clue_mud')

  // 线索
  let unlocked: ClueId | null = null
  if (hit.watch && !knowsWatch) unlocked = 'clue_watch'
  else if (hit.mud && !knowsMud) unlocked = 'clue_mud'
  const watchOpen = knowsWatch || unlocked === 'clue_watch'
  const mudOpen = knowsMud || unlocked === 'clue_mud'

  // 压力
  let delta = typeof obj.stress_delta === 'number' && Number.isFinite(obj.stress_delta) ? Math.round(obj.stress_delta) : fallback.stress_delta
  const ceiling = unlocked ? 32 : hit.watch || hit.mud || hit.study || hit.timeline ? 16 : 10
  delta = clamp(delta, -10, ceiling)
  if (unlocked === 'clue_watch') delta = Math.max(delta, hit.shown?.clue === 'clue_watch' ? 24 : 18)
  if (unlocked === 'clue_mud') delta = Math.max(delta, hit.shown?.clue === 'clue_mud' ? 18 : 12)
  // 模型常给小/负 delta 把玩家推不动：碰到机关的回合保底正向进展。
  if (!unlocked && (hit.watch || hit.mud)) delta = Math.max(delta, 8)
  else if (!unlocked && (hit.study || hit.timeline || hit.motive)) delta = Math.max(delta, 5)
  else if (!unlocked && (hit.soft || hit.hard || hit.accuse || hit.onTopic || hit.shown)) delta = Math.max(delta, 3)
  const clueCount = state.unlocked.length + (unlocked ? 1 : 0)
  const next = clamp(Math.max(state.stress + delta, allCluesFloor(clueCount)), 0, 100)
  delta = next - state.stress

  // 回答
  let reply = typeof obj.reply === 'string' ? obj.reply.replace(/\s+/g, ' ').trim() : ''
  if (
    !reply ||
    admitsFalsely(reply) ||
    LEAKS_ALWAYS.test(reply) ||
    (!watchOpen && (LEAKS_WATCH.test(reply) || LEAKS_DEBT.test(stripDebtDenials(reply)))) ||
    (!mudOpen && LEAKS_MUD.test(reply))
  ) {
    reply = fallback.game_status === 'confession' ? '我……我再想想，你们别逼我。' : fallback.reply
  }
  if ([...reply].length > REPLY_MAX) reply = [...reply].slice(0, REPLY_MAX - 1).join('') + '…'

  // 结局
  if (watchOpen && mudOpen && next >= BREAK_POINT) {
    return { reply: TRUTH.confession, emotion: 'broken', stress_delta: delta, unlocked_clue: unlocked, game_status: 'confession' }
  }

  let emotion: Emotion = EMOTIONS.includes(obj.emotion as Emotion) ? (obj.emotion as Emotion) : emotionFor(next)
  if (unlocked === 'clue_mud' && emotion === 'calm') emotion = 'nervous'
  if (emotion === 'broken' && next < 55) emotion = emotionFor(next)
  return { reply, emotion, stress_delta: delta, unlocked_clue: unlocked, game_status: 'playing' }
}

// 把一问一答写进游戏：记录、压力、线索、回合和结局，并自动换另一位警察开口。
export function applyTurn(state: GameState, q: Question, turn: SuspectTurn): GameState {
  if (state.status !== 'playing') return state
  const shown = readQuestion(state, q).shown
  const used = state.turn + 1
  const stress = clamp(state.stress + turn.stress_delta, 0, 100)
  const unlocked = turn.unlocked_clue && !state.unlocked.includes(turn.unlocked_clue) ? [...state.unlocked, turn.unlocked_clue] : state.unlocked
  const status: GameStatus = turn.game_status === 'confession' ? 'confession' : used >= MAX_TURNS ? 'failed' : 'playing'
  const ask: LogEntry = { id: state.nextId, who: q.role, text: q.text.trim(), evidenceId: shown?.id ?? null }
  const answer: LogEntry = {
    id: state.nextId + 1,
    who: 'suspect',
    text: turn.reply,
    emotion: turn.emotion,
    unlocked: turn.unlocked_clue,
    delta: turn.stress_delta,
  }
  return {
    ...state,
    turn: used,
    stress,
    emotion: turn.emotion,
    unlocked,
    status,
    lastRole: q.role,
    speaker: q.role === 'A' ? 'B' : 'A',
    log: [...state.log, ask, answer],
    nextId: state.nextId + 2,
  }
}

export function addMemo(state: GameState, who: Role, text: string): GameState {
  const clean = text.trim()
  if (!clean) return state
  return { ...state, memo: [...state.memo, { id: state.nextId, who, text: clean.slice(0, 200) }], nextId: state.nextId + 1 }
}

// 给大模型的系统提示词。防剧透：真相全文不再每回合都发——只发公开案情和
// 已经解锁（或这一问正要解锁）的线索事实；当铺、担保、九点半时间线模型
// 从头到尾都不知道，招供由代码写。enforceTruthLock 再兜底拦泄密回答。
export function buildSystemPrompt(state?: Pick<GameState, 'unlocked'>, q?: Question): string {
  const hit = state && q ? readQuestion(state, q) : null
  const watchOpen = !!state?.unlocked.includes('clue_watch') || !!hit?.watch
  const mudOpen = !!state?.unlocked.includes('clue_mud') || !!hit?.mud
  const known = [
    `案情：${TRUTH.case}`,
    `你是${TRUTH.suspect.name}，${TRUTH.suspect.role}。性格：${TRUTH.suspect.personality}。`,
    `你公开的说法：「${TRUTH.public_story}」`,
    '你没有杀沈先生，没有撬过保险柜，也没有同伙；被这样指控时你会生气否认。',
    ...(watchOpen ? ['警察已经戳到你的经济问题：你确实欠了债，最近被人追着要钱，这件事你可以承认，但它和老爷的死无关，你也不肯多说细节。'] : []),
    ...(mudOpen ? ['警察已经戳到你离开过厨房：你确实出过后门、去过后院，你的解释是倒垃圾，只出去了一小会儿，不肯多说。'] : []),
  ]
  return `你在一个双人审讯推理游戏里扮演嫌疑人「老陈」。两名玩家是警察：好警察 A 温和共情，坏警察 B 高压质询。

【你知道的事实，任何时候都不能违背，也不要编造之外的案情细节】
${known.map((line) => `- ${line}`).join('\n')}

【你的行为规则】
1. 用老陈的口吻说话，老派、口语、每次回复不超过 ${REPLY_MAX} 个汉字。
2. 你不是凶手，永远不承认杀人、撬保险柜或有同伙。
3. 线索门控：
   - clue_watch（怀表）：警察出示怀表相关证物，或提到怀表/欠钱/经济话题时，你才慌乱地承认自己欠债（经济危机），压力大幅上涨（stress_delta 18 到 30），unlocked_clue 填 "clue_watch"。在此之前绝不能提欠债的细节。
   - clue_mud（后院泥脚印）：警察质问后院/脚印/后门，或问他昨晚离开过厨房没有、去过哪儿时，你才慌张地承认离开过厨房（emotion 为 nervous），unlocked_clue 填 "clue_mud"。在此之前坚称一直在厨房。
4. game_status 一律填 "playing"，结局由游戏规则决定，不由你宣布。
5. 被体谅（尤其是 A）而且已经被戳到痛处时容易心软；被没凭没据地逼问（尤其是 B）时会发火，压力涨得少。
6. stress_delta 给法（重要，别太保守，玩家要能靠正常提问推进）：碰到怀表/欠债或后院/去向话题给 10 到 16；追问时间线、动机、书房给 6 到 12；体谅或施压有效给 4 到 8；指控杀人他会发火，给 2 到 6；只有和案子完全无关的问题才给负数（-3 左右）。
7. 只输出一个 JSON 对象，不要任何别的文字：
{"reply": "老陈的回答", "emotion": "calm | nervous | angry | broken", "stress_delta": 整数, "unlocked_clue": "clue_watch | clue_mud | null", "game_status": "playing"}`
}

// 给大模型的这一回合信息：目前的局面、最近的对话和这一问。双人私密备忘不会发给它。
export function buildTurnPrompt(state: GameState, q: Question): string {
  const shown = readQuestion(state, q).shown
  const recent = state.log.slice(-12).map((e) => {
    const who = e.who === 'suspect' ? '老陈' : ROLE_NAME[e.who]
    const ev = e.evidenceId ? `（出示：${findEvidence(e.evidenceId)?.name ?? ''}）` : ''
    return `${who}${ev}：${e.text}`
  })
  return JSON.stringify(
    {
      当前压力: state.stress,
      剩余回合: MAX_TURNS - state.turn,
      已解锁线索: state.unlocked,
      最近对话: recent,
      这一问: { 提问者: ROLE_NAME[q.role], 出示证物: shown ? `${shown.name}：${shown.note}` : null, 问题: q.text.trim() },
    },
    null,
    2
  )
}

// 给玩家的渐进提示：只指方向（证物、钱、去向、时间），不剧透真相。
export function hintFor(state: Pick<GameState, 'turn' | 'unlocked' | 'status'>): string {
  if (state.status === 'confession') return '证词已记录，案件取得突破。'
  if (state.status === 'failed') return '回合已用完，可以重新审讯。'
  const left = MAX_TURNS - state.turn
  const clues = state.unlocked.length
  if (clues === 2) return '两条线索都到手了。对照他的证词，追问时间和地点，把压力推过破防线。'
  if (left <= 4 && clues === 0) return '时间不多了：出示你们各自的证物，再问问他的钱和昨晚的去向。'
  if (left <= 4) return '还差一条线索：和搭档核对没出示过的证物，或换个方向问钱/去向。'
  if (clues === 1) return '还有一处疑点。和搭档核对手上的证物，问问钱或昨晚的去向。'
  return '两人轮流提问，找出证词里的破绽。出示证物、问钱和去向都能打开话题。'
}
