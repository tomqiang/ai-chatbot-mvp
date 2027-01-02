import { APPS, appGroupName, type AppId, type AppInfo } from '@/shared/apps'

// 找 app 用的别名：平时怎么叫、英文名、拼音、拼音首字母、在里面干什么。
// 只在本机比对，不联网也不用 AI。加新 app 时在这里补一行。
export const ALIASES: Record<AppId, string> = {
  'night-street': '夜里的日本小街 日本小街 日语 学日语 听力 雨夜 拉面 居酒屋 散步 3d japanese night street riben xiaojie yelideribenxiaojie ylrbxj rbxj',
  earth: '地球时间轴 地质 大陆漂移 板块 恐龙 盘古大陆 地理 地图 历史 人类文明 朝代 国家版图 城市沿革 古都 春秋战国 三国 魏蜀吴 秦国 赤壁之战 earth slider globe history diqiu shijianzhou dqsjz',
  golf: '球场日记 高尔夫 打球 下场 球场 golf course diary qiuchangriji qcrj gaoerfu',
  climb: '磕线 攀岩 抱石 爬墙 climb climbing boulder bouldering kexian kx panyan baoshi',
  blender: '素材库 材质 贴图 模型 blender asset library material texture sucaiku sck',
  swing: '挥杆分析 挥杆 高尔夫 视频 swing golf analysis huiganfenxi hgfx huigan',
  ski: '滑雪 雪山 雪票 单板 双板 ski snow snowboard snoqualmie huaxue hx',
  cottage: '小屋 家具 装修 房间 金币 cottage home room xiaowu xw jiaju',
  'website-lab': '网站实验室 做网页 website lab web page wangzhanshiyanshi wzsys',
  story: '故事书 小说 冒险 写故事 story book novel gushishu gss',
  decider: '决策转盘 听谁的 选择 抽签 吃什么 decider wheel spin juecezhuanpan jczp zhuanpan',
  playground: '游乐场 翻牌 记忆 点心 playground memory youlechang ylc',
  workout: '健身记录 高尔夫 训练 力量 体重 运动教练 计划 workout gym coach training weight jianshenjilu jsjl yundongjiaolian ydjl',
  adventure: '日记 随记 冒险 星灯小队 diary journal riji rj suiji',
  ashlight: '烬灯 灯火墓园 魂 动作 ashlight souls jindeng jd',
  'animal-bomb-party': '爆爆派对 泡泡堂 炸弹 动物 bomb party bomberman baobaopaidui bbpd',
  'animal-gold-miners': '黄金矿洞 黄金矿工 挖金子 gold miner mining huangjinkuangdong hjkd huangjinkuanggong hjkg',
  toyshop: '打烊以后 密室逃脱 玩具店 toy shop escape room dayangyihou dyyh mishitaotuo mstt',
  maze: '双人迷宫 借光 一人一半 推墙 拐角 maze labyrinth shuangrenmigong srmg migong',
  zeroday: '暗网潜行 黑客 特工 zero day duo hacker anwangqianxing awqx',
  interrogation: '审讯室 怀表 警察 推理 interrogation detective shenxunshi sxs',
  'eraser-flick': '弹橡皮 橡皮 eraser flick tanxiangpi txp xiangpi',
  'desk-brawl': '课桌乱斗 推人 软陶 desk brawl kezhuoluandou kzld',
  lianliankan: '连连看 消除 麻将 lianliankan llk mahjong match',
  japanese: '动漫日语 学日语 单词 五十音 动画 japanese anime kana dongmanriyu dmry riyu',
  overview: '应用总览 用量 花费 资源 更新 overview usage cost stats yingyongzonglan yyzl zonglan',
}

// 全角、大小写、空格和标点都不计较
export function plain(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[\s·:：,，.。、\-_'"「」]/g, '')
}

const index = APPS.map((app) => ({
  app,
  names: [app.shortName, app.name].map(plain),
  words: [...ALIASES[app.id].split(' '), appGroupName(app.id)].map(plain), // 打「游戏」「运动」列出那一组
  desc: plain(app.desc),
}))

function score(item: (typeof index)[number], q: string): number {
  if (item.names.includes(q)) return 100
  if (item.names.some((n) => n.startsWith(q))) return 90
  if (item.words.includes(q)) return 80
  if (item.names.some((n) => n.includes(q))) return 70
  if (item.words.some((w) => w.startsWith(q))) return 60
  // 一个字母太短，别从单词中间去找
  if (q.length >= 2 && item.words.some((w) => w.includes(q))) return 40
  if (q.length >= 2 && item.desc.includes(q)) return 20
  return 0
}

// 分数一样时，最近用过的在前，再按登记的顺序。
export function searchApps(query: string, recent: AppId[] = []): AppInfo[] {
  const q = plain(query)
  if (!q) return []
  const rank = (id: AppId) => {
    const i = recent.indexOf(id)
    return i < 0 ? recent.length : i
  }
  return index
    .map((item, order) => ({ app: item.app, order, score: score(item, q) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || rank(a.app.id) - rank(b.app.id) || a.order - b.order)
    .map((r) => r.app)
}
