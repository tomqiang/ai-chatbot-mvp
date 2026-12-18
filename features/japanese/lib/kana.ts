// 五十音：清音、浊音和半浊音、拗音。id 用罗马字，进度按「h:id」（平假名）和「k:id」（片假名）存，
// 所以不要改已有的 id。

export type KanaGroup = 'basic' | 'voiced' | 'combo'
export type Script = 'hira' | 'kata'

export interface Kana {
  id: string
  hira: string
  kata: string
  romaji: string
}

export interface KanaRow {
  id: string
  name: string // 比如「か行」
  group: KanaGroup
  cells: (Kana | null)[] // 清音和浊音 5 格，拗音 3 格；null 是空格
}

export const GROUPS: { id: KanaGroup; name: string }[] = [
  { id: 'basic', name: '清音' },
  { id: 'voiced', name: '浊音・半浊音' },
  { id: 'combo', name: '拗音' },
]

function k(romaji: string, hira: string, kata: string): Kana {
  return { id: romaji, hira, kata, romaji }
}

function row(id: string, name: string, group: KanaGroup, cells: (Kana | null)[]): KanaRow {
  return { id, name, group, cells }
}

export const ROWS: KanaRow[] = [
  row('a', 'あ行', 'basic', [k('a', 'あ', 'ア'), k('i', 'い', 'イ'), k('u', 'う', 'ウ'), k('e', 'え', 'エ'), k('o', 'お', 'オ')]),
  row('k', 'か行', 'basic', [k('ka', 'か', 'カ'), k('ki', 'き', 'キ'), k('ku', 'く', 'ク'), k('ke', 'け', 'ケ'), k('ko', 'こ', 'コ')]),
  row('s', 'さ行', 'basic', [k('sa', 'さ', 'サ'), k('shi', 'し', 'シ'), k('su', 'す', 'ス'), k('se', 'せ', 'セ'), k('so', 'そ', 'ソ')]),
  row('t', 'た行', 'basic', [k('ta', 'た', 'タ'), k('chi', 'ち', 'チ'), k('tsu', 'つ', 'ツ'), k('te', 'て', 'テ'), k('to', 'と', 'ト')]),
  row('n', 'な行', 'basic', [k('na', 'な', 'ナ'), k('ni', 'に', 'ニ'), k('nu', 'ぬ', 'ヌ'), k('ne', 'ね', 'ネ'), k('no', 'の', 'ノ')]),
  row('h', 'は行', 'basic', [k('ha', 'は', 'ハ'), k('hi', 'ひ', 'ヒ'), k('fu', 'ふ', 'フ'), k('he', 'へ', 'ヘ'), k('ho', 'ほ', 'ホ')]),
  row('m', 'ま行', 'basic', [k('ma', 'ま', 'マ'), k('mi', 'み', 'ミ'), k('mu', 'む', 'ム'), k('me', 'め', 'メ'), k('mo', 'も', 'モ')]),
  row('y', 'や行', 'basic', [k('ya', 'や', 'ヤ'), null, k('yu', 'ゆ', 'ユ'), null, k('yo', 'よ', 'ヨ')]),
  row('r', 'ら行', 'basic', [k('ra', 'ら', 'ラ'), k('ri', 'り', 'リ'), k('ru', 'る', 'ル'), k('re', 'れ', 'レ'), k('ro', 'ろ', 'ロ')]),
  row('w', 'わ行', 'basic', [k('wa', 'わ', 'ワ'), null, null, null, k('wo', 'を', 'ヲ')]),
  row('nn', 'ん', 'basic', [k('n', 'ん', 'ン'), null, null, null, null]),

  row('g', 'が行', 'voiced', [k('ga', 'が', 'ガ'), k('gi', 'ぎ', 'ギ'), k('gu', 'ぐ', 'グ'), k('ge', 'げ', 'ゲ'), k('go', 'ご', 'ゴ')]),
  row('z', 'ざ行', 'voiced', [k('za', 'ざ', 'ザ'), k('ji', 'じ', 'ジ'), k('zu', 'ず', 'ズ'), k('ze', 'ぜ', 'ゼ'), k('zo', 'ぞ', 'ゾ')]),
  row('d', 'だ行', 'voiced', [k('da', 'だ', 'ダ'), k('di', 'ぢ', 'ヂ'), k('du', 'づ', 'ヅ'), k('de', 'で', 'デ'), k('do', 'ど', 'ド')]),
  row('b', 'ば行', 'voiced', [k('ba', 'ば', 'バ'), k('bi', 'び', 'ビ'), k('bu', 'ぶ', 'ブ'), k('be', 'べ', 'ベ'), k('bo', 'ぼ', 'ボ')]),
  row('p', 'ぱ行', 'voiced', [k('pa', 'ぱ', 'パ'), k('pi', 'ぴ', 'ピ'), k('pu', 'ぷ', 'プ'), k('pe', 'ぺ', 'ペ'), k('po', 'ぽ', 'ポ')]),

  row('ky', 'きゃ行', 'combo', [k('kya', 'きゃ', 'キャ'), k('kyu', 'きゅ', 'キュ'), k('kyo', 'きょ', 'キョ')]),
  row('sh', 'しゃ行', 'combo', [k('sha', 'しゃ', 'シャ'), k('shu', 'しゅ', 'シュ'), k('sho', 'しょ', 'ショ')]),
  row('ch', 'ちゃ行', 'combo', [k('cha', 'ちゃ', 'チャ'), k('chu', 'ちゅ', 'チュ'), k('cho', 'ちょ', 'チョ')]),
  row('ny', 'にゃ行', 'combo', [k('nya', 'にゃ', 'ニャ'), k('nyu', 'にゅ', 'ニュ'), k('nyo', 'にょ', 'ニョ')]),
  row('hy', 'ひゃ行', 'combo', [k('hya', 'ひゃ', 'ヒャ'), k('hyu', 'ひゅ', 'ヒュ'), k('hyo', 'ひょ', 'ヒョ')]),
  row('my', 'みゃ行', 'combo', [k('mya', 'みゃ', 'ミャ'), k('myu', 'みゅ', 'ミュ'), k('myo', 'みょ', 'ミョ')]),
  row('ry', 'りゃ行', 'combo', [k('rya', 'りゃ', 'リャ'), k('ryu', 'りゅ', 'リュ'), k('ryo', 'りょ', 'リョ')]),
  row('gy', 'ぎゃ行', 'combo', [k('gya', 'ぎゃ', 'ギャ'), k('gyu', 'ぎゅ', 'ギュ'), k('gyo', 'ぎょ', 'ギョ')]),
  row('j', 'じゃ行', 'combo', [k('ja', 'じゃ', 'ジャ'), k('ju', 'じゅ', 'ジュ'), k('jo', 'じょ', 'ジョ')]),
  row('by', 'びゃ行', 'combo', [k('bya', 'びゃ', 'ビャ'), k('byu', 'びゅ', 'ビュ'), k('byo', 'びょ', 'ビョ')]),
  row('py', 'ぴゃ行', 'combo', [k('pya', 'ぴゃ', 'ピャ'), k('pyu', 'ぴゅ', 'ピュ'), k('pyo', 'ぴょ', 'ピョ')]),
]

export const ALL_KANA: Kana[] = ROWS.flatMap((r) => r.cells.filter((c): c is Kana => c !== null))

const GROUP_OF = new Map<string, KanaGroup>(ROWS.flatMap((r) => r.cells.filter((c): c is Kana => c !== null).map((c) => [c.id, r.group] as [string, KanaGroup])))

// 读音一样的字：小测里不放在一起当选项（听起来分不出来）。
const SAME_SOUND: Record<string, string> = { di: 'ji', du: 'zu', ji: 'di', zu: 'du' }

// 长得像、容易混的字，小测时优先拿来当干扰项。
const LOOKALIKE_HIRA: string[][] = [
  ['shi', 'tsu'], ['sa', 'chi', 'ki'], ['nu', 'me'], ['wa', 're', 'ne'], ['ru', 'ro'], ['ha', 'ho'],
  ['ri', 'i'], ['ko', 'ni'], ['ta', 'na'], ['ku', 'he'], ['ma', 'mo'], ['so', 'ro'], ['a', 'o'],
]
const LOOKALIKE_KATA: string[][] = [
  ['shi', 'tsu'], ['so', 'n'], ['ku', 'ta', 'ke'], ['u', 'wa', 'fu'], ['chi', 'te'], ['ko', 'yu'],
  ['ma', 'mu'], ['su', 'nu'], ['ne', 're'], ['ri', 'no'], ['ya', 'se'], ['e', 'ko'], ['ki', 'sa'],
]
// 听起来像的（听音选字时用）。
const SOUNDALIKE: string[][] = [
  ['shi', 'chi', 'ji'], ['tsu', 'su', 'zu'], ['ra', 'na', 'da'], ['ru', 'nu'], ['ri', 'ni'],
  ['ha', 'wa'], ['ga', 'ka'], ['ba', 'pa'], ['da', 'ta'], ['kyo', 'ko'], ['shu', 'su'], ['ryo', 'ro'],
]

export function kanaText(kana: Kana, script: Script): string {
  return script === 'hira' ? kana.hira : kana.kata
}

export function progressKey(kana: Kana, script: Script): string {
  return (script === 'hira' ? 'h:' : 'k:') + kana.id
}

export function sameSound(a: Kana, b: Kana): boolean {
  return a.id === b.id || SAME_SOUND[a.id] === b.id || (a.id === 'o' && b.id === 'wo') || (a.id === 'wo' && b.id === 'o')
}

// 给一个字找 3 个干扰项：先找长得像/听起来像的，再从同一范围里随机补。
export function distractors(target: Kana, pool: Kana[], script: Script, listening: boolean): Kana[] {
  const byId = new Map(ALL_KANA.map((x) => [x.id, x]))
  const families = listening ? SOUNDALIKE : script === 'hira' ? LOOKALIKE_HIRA : LOOKALIKE_KATA
  const similar = families
    .filter((f) => f.includes(target.id))
    .flat()
    .map((id) => byId.get(id))
    .filter((x): x is Kana => !!x)
  const out: Kana[] = []
  const add = (c: Kana) => {
    if (out.length >= 3) return
    if (sameSound(c, target) || out.some((o) => o.id === c.id || sameSound(o, c))) return
    out.push(c)
  }
  shuffle(similar).slice(0, 1).forEach(add)
  shuffle(pool).forEach(add)
  const group = GROUP_OF.get(target.id)
  shuffle(ALL_KANA.filter((x) => GROUP_OF.get(x.id) === group)).forEach(add)
  shuffle(ALL_KANA).forEach(add)
  return out
}

export function shuffle<T>(list: T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
