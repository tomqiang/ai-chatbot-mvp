// 动漫日语的句子。加句子：往 PHRASES 里加一条，id 不要重复，也不要改已有的 id
// （学习进度和音频按 id 存，新句子需要生成音频，见 scripts/japanese-audio.md；还没生成时会先用浏览器自带的日语语音）。只放常见的短句，不放动漫的音频、图片或长段台词。

export type SceneId = 'greet' | 'thanks' | 'surprise' | 'fight' | 'people' | 'feelings' | 'famous'
export type AnimeId = 'naruto' | 'conan' | 'opm' | 'hxh' | 'onepiece' | 'demonslayer' | 'jjk' | 'spyfamily'

export interface Scene {
  id: SceneId
  name: string
  desc: string
  gradient: string
}

export interface Anime {
  id: AnimeId
  name: string
  short: string
}

export interface Phrase {
  id: string
  scene: SceneId
  jp: string // 日语原文，有汉字就写汉字
  kana: string // 全部读音（假名）
  zh: string // 中文意思
  polite?: string // 这句比较随便或粗鲁时，礼貌的说法
  anime: AnimeId[] // 常听到这句的动漫，空表示到处都能听到
  note?: string // 出处或用法说明
}

export const SCENES: Scene[] = [
  { id: 'greet', name: '打招呼和告别', desc: '早上好、我回来了、回头见', gradient: 'linear-gradient(135deg, rgba(56,189,248,0.55), rgba(45,190,170,0.25))' },
  { id: 'thanks', name: '谢谢和道歉', desc: '谢谢、对不起、帮大忙了', gradient: 'linear-gradient(135deg, rgba(74,222,128,0.5), rgba(20,184,166,0.22))' },
  { id: 'surprise', name: '惊讶和疑问', desc: '不会吧、真的假的、怎么回事', gradient: 'linear-gradient(135deg, rgba(96,165,250,0.55), rgba(124,92,255,0.25))' },
  { id: 'fight', name: '战斗和打气', desc: '上了、加油、交给我', gradient: 'linear-gradient(135deg, rgba(249,115,22,0.55), rgba(239,68,68,0.25))' },
  { id: 'people', name: '称呼和人物关系', desc: '伙伴、前辈、哥哥、老师', gradient: 'linear-gradient(135deg, rgba(244,114,182,0.5), rgba(192,132,252,0.25))' },
  { id: 'feelings', name: '情绪', desc: '开心、好可怕、吵死了', gradient: 'linear-gradient(135deg, rgba(250,204,21,0.5), rgba(249,115,22,0.22))' },
  { id: 'famous', name: '名台词', desc: '每部动漫最有名的那一句', gradient: 'linear-gradient(135deg, rgba(239,68,68,0.55), rgba(244,114,182,0.28))' },
]

export const ANIME: Anime[] = [
  { id: 'naruto', name: '火影忍者', short: '火影' },
  { id: 'conan', name: '名侦探柯南', short: '柯南' },
  { id: 'opm', name: '一拳超人', short: '一拳' },
  { id: 'hxh', name: '全职猎人', short: '猎人' },
  { id: 'onepiece', name: '海贼王', short: '海贼王' },
  { id: 'demonslayer', name: '鬼灭之刃', short: '鬼灭' },
  { id: 'jjk', name: '咒术回战', short: '咒术' },
  { id: 'spyfamily', name: '间谍过家家', short: '间谍' },
]

export const PHRASES: Phrase[] = [
  // 打招呼和告别
  { id: 'ohayou', scene: 'greet', jp: 'おはよう', kana: 'おはよう', zh: '早上好', polite: 'おはようございます', anime: [] },
  { id: 'tadaima', scene: 'greet', jp: 'ただいま', kana: 'ただいま', zh: '我回来了（进家门时说）', polite: 'ただいま戻りました', anime: ['spyfamily'] },
  { id: 'okaeri', scene: 'greet', jp: 'おかえり', kana: 'おかえり', zh: '欢迎回来', polite: 'おかえりなさい', anime: ['spyfamily'] },
  { id: 'ittekimasu', scene: 'greet', jp: 'いってきます', kana: 'いってきます', zh: '我出门了', anime: [] },
  { id: 'matane', scene: 'greet', jp: 'またね', kana: 'またね', zh: '回头见', polite: 'では、また', anime: [] },
  { id: 'yoroshiku', scene: 'greet', jp: 'よろしく', kana: 'よろしく', zh: '请多关照', polite: 'よろしくお願いします', anime: [] },

  // 谢谢和道歉
  { id: 'arigatou', scene: 'thanks', jp: 'ありがとう', kana: 'ありがとう', zh: '谢谢', polite: 'ありがとうございます', anime: [] },
  { id: 'gomen', scene: 'thanks', jp: 'ごめん', kana: 'ごめん', zh: '抱歉', polite: 'すみません', anime: [] },
  { id: 'sumanai', scene: 'thanks', jp: 'すまない', kana: 'すまない', zh: '对不起（男性口气）', polite: '申し訳ありません', anime: ['naruto', 'demonslayer'] },
  { id: 'tasukatta', scene: 'thanks', jp: '助かった', kana: 'たすかった', zh: '帮大忙了 / 得救了', polite: '助かりました', anime: [] },
  { id: 'kinisuruna', scene: 'thanks', jp: '気にするな', kana: 'きにするな', zh: '别在意', polite: '気にしないでください', anime: [] },

  // 惊讶和疑问
  { id: 'masaka', scene: 'surprise', jp: 'まさか…', kana: 'まさか', zh: '难道…… / 不会吧', anime: ['conan'], note: '发现线索时常说' },
  { id: 'arere', scene: 'surprise', jp: 'あれれ～？', kana: 'あれれ', zh: '咦～？', anime: ['conan'], note: '柯南装小孩提醒大家时常说' },
  { id: 'majika', scene: 'surprise', jp: 'マジか', kana: 'まじか', zh: '真的假的？', polite: '本当ですか', anime: ['opm'] },
  { id: 'nandato', scene: 'surprise', jp: 'なんだと？', kana: 'なんだと', zh: '你说什么？', polite: '何とおっしゃいましたか', anime: ['naruto', 'onepiece'] },
  { id: 'douiukoto', scene: 'surprise', jp: 'どういうことだ？', kana: 'どういうことだ', zh: '这是怎么回事？', polite: 'どういうことですか', anime: ['conan'] },
  { id: 'usodesho', scene: 'surprise', jp: 'うそでしょ', kana: 'うそでしょ', zh: '骗人的吧 / 不会吧', polite: '本当ですか', anime: [] },

  // 战斗和打气
  { id: 'ikuzo', scene: 'fight', jp: '行くぞ！', kana: 'いくぞ', zh: '上了！/ 走了！', polite: '行きましょう', anime: ['naruto', 'onepiece'] },
  { id: 'ganbare', scene: 'fight', jp: '頑張れ', kana: 'がんばれ', zh: '加油', polite: '頑張ってください', anime: ['demonslayer'] },
  { id: 'akiramenai', scene: 'fight', jp: '諦めない', kana: 'あきらめない', zh: '我不会放弃', polite: '諦めません', anime: ['naruto'] },
  { id: 'honkideiku', scene: 'fight', jp: '本気で行くぞ', kana: 'ほんきで いくぞ', zh: '我要动真格了', polite: '本気で行きます', anime: ['opm'], note: '「本気」口语里也常读成「マジ」' },
  { id: 'makasero', scene: 'fight', jp: '任せろ', kana: 'まかせろ', zh: '交给我', polite: '任せてください', anime: ['onepiece', 'naruto'] },
  { id: 'nigeru', scene: 'fight', jp: '逃げろ！', kana: 'にげろ', zh: '快跑！', polite: '逃げてください', anime: [] },

  // 称呼和人物关系
  { id: 'nakama', scene: 'people', jp: '仲間', kana: 'なかま', zh: '伙伴、同伴', anime: ['onepiece', 'naruto'] },
  { id: 'tomodachi', scene: 'people', jp: '友達', kana: 'ともだち', zh: '朋友', anime: ['hxh'], note: '小杰和奇犽' },
  { id: 'senpai', scene: 'people', jp: '先輩', kana: 'せんぱい', zh: '前辈 / 学长学姐', anime: [] },
  { id: 'oniichan', scene: 'people', jp: 'お兄ちゃん', kana: 'おにいちゃん', zh: '哥哥（亲昵的叫法）', polite: 'お兄さん', anime: ['demonslayer'], note: '粗犷一点的叫法是「兄貴」' },
  { id: 'sensei', scene: 'people', jp: '先生', kana: 'せんせい', zh: '老师', anime: ['naruto', 'jjk'], note: '放在名字后面，比如「カカシ先生」' },
  { id: 'chichihaha', scene: 'people', jp: 'ちち、はは', kana: 'ちち、はは', zh: '爸爸、妈妈（孩子气的叫法）', polite: 'お父さん、お母さん', anime: ['spyfamily'], note: '阿尼亚这样叫爸爸妈妈' },
  { id: 'hannin', scene: 'people', jp: '犯人', kana: 'はんにん', zh: '凶手、犯人', anime: ['conan'] },

  // 情绪
  { id: 'ureshii', scene: 'feelings', jp: '嬉しい', kana: 'うれしい', zh: '好开心', polite: '嬉しいです', anime: [] },
  { id: 'kowai', scene: 'feelings', jp: '怖い', kana: 'こわい', zh: '好可怕', polite: '怖いです', anime: ['demonslayer'] },
  { id: 'urusai', scene: 'feelings', jp: 'うるさい', kana: 'うるさい', zh: '吵死了 / 闭嘴', polite: '静かにしてください', anime: [], note: '语气很冲，对熟人才说' },
  { id: 'mendokusai', scene: 'feelings', jp: 'めんどくさい', kana: 'めんどくさい', zh: '真麻烦', polite: '大変ですね', anime: [] },
  { id: 'wakuwaku', scene: 'feelings', jp: 'わくわく', kana: 'わくわく', zh: '好期待、心里怦怦跳', anime: ['spyfamily'], note: '阿尼亚常说' },
  { id: 'haraheta', scene: 'feelings', jp: '腹減った', kana: 'はらへった', zh: '饿了', polite: 'お腹がすきました', anime: ['onepiece'], note: '男性口气，路飞常说' },

  // 名台词
  { id: 'dattebayo', scene: 'famous', jp: 'だってばよ', kana: 'だってばよ', zh: '（加在句尾，没有实际意思）', anime: ['naruto'], note: '鸣人的口头禅' },
  { id: 'shinjitsu', scene: 'famous', jp: '真実はいつもひとつ！', kana: 'しんじつは いつも ひとつ', zh: '真相永远只有一个！', anime: ['conan'], note: '柯南的口头禅' },
  { id: 'baaroo', scene: 'famous', jp: 'バーロー', kana: 'ばーろー', zh: '笨蛋', anime: ['conan'], note: '新一的口头禅，是「ばかやろう」说快了，语气很冲' },
  { id: 'kaizokuou', scene: 'famous', jp: '海賊王に俺はなる！', kana: 'かいぞくおうに おれは なる', zh: '我要成为海贼王！', anime: ['onepiece'], note: '路飞的口头禅' },
  { id: 'saikyou', scene: 'famous', jp: '大丈夫、僕最強だから', kana: 'だいじょうぶ、ぼく さいきょう だから', zh: '没事，因为我最强', anime: ['jjk'], note: '五条悟' },
  { id: 'shumide', scene: 'famous', jp: '趣味でヒーローをやっている者だ', kana: 'しゅみで ひーろーを やっている ものだ', zh: '我是个以兴趣当英雄的人', anime: ['opm'], note: '埼玉的自我介绍' },
  { id: 'zenshuuchuu', scene: 'famous', jp: '全集中', kana: 'ぜんしゅうちゅう', zh: '全集中（呼吸法）', anime: ['demonslayer'] },
  { id: 'ryouiki', scene: 'famous', jp: '領域展開', kana: 'りょういき てんかい', zh: '领域展开', anime: ['jjk'] },
]

export function sceneOf(id: SceneId): Scene {
  return SCENES.find((s) => s.id === id) ?? SCENES[0]
}

export function animeName(id: AnimeId): string {
  return ANIME.find((a) => a.id === id)?.short ?? id
}
