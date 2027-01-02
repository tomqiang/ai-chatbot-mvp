// The apps listed on the home page. One place for names, links and colors,
// so the home page and each app's top bar stay in step.
export type AppId = 'overview' | 'website-lab' | 'story' | 'decider' | 'playground' | 'workout' | 'adventure' | 'ashlight' | 'animal-bomb-party' | 'animal-gold-miners' | 'japanese' | 'cottage' | 'lianliankan' | 'interrogation' | 'zeroday' | 'maze' | 'ski' | 'swing' | 'blender' | 'climb' | 'eraser-flick' | 'desk-brawl' | 'toyshop' | 'golf' | 'earth' | 'night-street'

export interface AppInfo {
  id: AppId
  name: string
  shortName: string
  desc: string
  href: string
  gradient: string
  tint: string // 按钮和选中用的亮色，和图标同一个颜色，上面放深色字
  accent: string
  // Shows a small keyboard mark on the home page. Drop it once the game has touch controls.
  needsKeyboard?: boolean
  staticGame?: boolean
}

export const APPS: AppInfo[] = [
  {
    id: 'night-street',
    name: '夜里的日本小街',
    shortName: '日本小街',
    desc: '下着雨的晚上，在一条 3D 小街上闲逛。点招牌、菜单和贩卖机，先听日语，再看意思；也可以听声音，去街上把东西找出来。',
    href: '/apps/night-street',
    gradient: 'linear-gradient(135deg, #16213f 0%, #8c2f5e 58%, #ffb45e 100%)',
    tint: '#ffbd72',
    accent: 'rgba(255, 189, 114, 0.92)',
  },
  {
    id: 'earth',
    name: '地球时间轴',
    shortName: '地球时间轴',
    desc: '转动地球，看两亿年的大陆漂移。切换到人类文明，比较不同朝代的版图，追踪一座城的古今名称和地位。',
    href: '/apps/earth',
    gradient: 'linear-gradient(135deg, #0d2546, #15769c 58%, #48c9b4)',
    tint: '#80ebdc',
    accent: 'rgba(128, 235, 220, 0.92)',
  },
  {
    id: 'golf',
    name: '球场日记',
    shortName: '球场日记',
    desc: '西雅图附近 64 个球场，9 洞的短场也在里面，有地图和资料。打完记一篇，半分钟就够，自动存进健身记录；下次再去，先看到上次写的「下次记住」。',
    href: '/apps/golf',
    gradient: 'linear-gradient(135deg, #0e2a26 0%, #4c8a3f 60%, #ffd440 100%)',
    tint: '#ffd440',
    accent: 'rgba(255, 212, 64, 0.92)',
  },
  {
    id: 'climb',
    name: '磕线',
    shortName: '磕线',
    desc: '专门磕下一条难线：在墙的照片上点掉在哪一步、为什么掉，告诉你下次先练哪几步。自动存进健身记录。',
    href: '/apps/climb',
    gradient: 'linear-gradient(135deg, #2b3140 0%, #f0568f 60%, #ff6a45 100%)',
    tint: '#ff8a6a',
    accent: 'rgba(255, 122, 110, 0.92)',
  },
  {
    id: 'blender',
    name: 'Blender 素材库',
    shortName: '素材库',
    desc: '把材质、贴图、模型和 .blend 文件放在一起，看图就能找到，换台设备也能下载。封面自动生成，还能加标签和笔记。',
    href: '/apps/blender',
    gradient: 'linear-gradient(135deg, #e87024 0%, #425896 100%)',
    tint: '#f0a35c',
    accent: 'rgba(240, 138, 60, 0.92)',
  },
  {
    id: 'swing',
    name: '挥杆分析',
    shortName: '挥杆',
    desc: '选一段挥杆视频，自动找出每一杆，画出骨架，量身体在顶点和击球附近升高了多少，还有节奏。视频只在你的设备上分析，不会上传。',
    href: '/apps/swing',
    gradient: 'linear-gradient(135deg, #143a31 0%, #2fa98c 60%, #ffb27f 100%)',
    tint: '#7ee0c8',
    accent: 'rgba(126, 224, 200, 0.92)',
  },
  {
    id: 'ski',
    name: '滑雪 · Summit at Snoqualmie',
    shortName: '滑雪',
    desc: '按你的 Off-Peak 雪票算今天能不能去、几点能滑；一眼看到新雪、I-90 山口路况和天气，再记下这季滑了几天。',
    href: '/apps/ski',
    gradient: 'linear-gradient(135deg, #0c1a33 0%, #3b82f6 60%, #a5f3fc 100%)',
    tint: '#7fb8ff',
    accent: 'rgba(96, 165, 250, 0.92)',
  },
  {
    id: 'cottage',
    name: '布布和一二的小屋',
    shortName: '小屋',
    desc: '在客厅、卧室和书房里移动家具，用训练赚来的金币添置摆件，邀请一个人一起合住。',
    href: '/apps/cottage',
    gradient: 'linear-gradient(135deg, #edac63, #ba5946)',
    tint: '#ffb76c',
    accent: 'rgba(255, 183, 108, 0.94)',
  },
  {
    id: 'website-lab',
    name: 'Website Lab · 网站实验室',
    shortName: '网站实验室',
    desc: '做你的第一个网页：改字、换颜色、动排版，旁边马上变，还能看代码、下载下来。',
    href: '/apps/website-lab',
    gradient: 'linear-gradient(135deg, #165e66 0%, #69a78e 100%)',
    tint: '#7fd0b4',
    accent: 'rgba(63, 138, 122, 0.9)',
  },
  {
    id: 'story',
    name: '故事书',
    shortName: '故事书',
    desc: '创作你的奇幻故事，在多个世界中展开冒险。每天一句话，AI 帮你续写精彩章节。',
    href: '/apps/story',
    gradient: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
    tint: '#b39bff',
    accent: 'rgba(109, 92, 246, 0.9)',
  },
  {
    id: 'decider',
    name: '一二布布决策转盘',
    shortName: '决策转盘',
    desc: '当一二和布布意见不一致时，用可爱的转盘决定：听谁的，或者再聊10分钟。',
    href: '/apps/decider',
    gradient: 'linear-gradient(135deg, #f472b6 0%, #c084fc 50%, #60a5fa 100%)',
    tint: '#eba6ea',
    accent: 'rgba(192, 106, 216, 0.9)',
  },
  {
    id: 'playground',
    name: '一二宝宝的游乐场',
    shortName: '游乐场',
    desc: '翻开点心卡片，找出六对相同的图案，看看几次能配完。',
    href: '/apps/playground',
    gradient: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)',
    tint: '#fbbf24',
    accent: 'rgba(224, 154, 18, 0.9)',
  },
  {
    id: 'workout',
    name: '健身记录',
    shortName: '健身记录',
    desc: '随手写下今天练了什么，或者传一张测距仪截图，AI 整理成卡片。健身、高尔夫、抱石、滑雪的进步都画成折线图。',
    href: '/apps/workout',
    gradient: 'linear-gradient(135deg, #f97316 0%, #14b8a6 100%)',
    tint: '#7ee0c8',
    accent: 'rgba(240, 130, 60, 0.9)',
  },
  {
    id: 'adventure',
    name: '布布和一二的日记',
    shortName: '日记',
    desc: '记录一起看过的电影和日常小事，或让训练变成冒险。每晚和布布、一二读新章节。',
    href: '/apps/adventure',
    gradient: 'linear-gradient(135deg, #283d83, #469d9a)',
    tint: '#6fdcca',
    accent: 'rgba(99, 212, 194, 0.9)',
  },
  {
    id: 'ashlight',
    staticGame: true,
    name: '烬灯 ASHLIGHT',
    shortName: '烬灯',
    desc: '布布提灯，和一二穿过浮岛。挑战「灯火墓园」或经典肉鸽模式，支持手柄、键鼠和手机触屏。',
    href: '/apps/ashlight',
    gradient: 'linear-gradient(135deg, #7c2d12 0%, #f59e0b 100%)',
    tint: '#f59e0b',
    accent: 'rgba(245, 158, 11, 0.9)',
  },
  {
    id: 'animal-bomb-party',
    staticGame: true,
    name: '动物爆爆派对',
    shortName: '爆爆派对',
    desc: '两个人合作闯森林关卡、一起打菇菇王，或者三局两胜炸弹对战。共用一个键盘，或者各用一台设备；一个人也能打电脑。',
    href: '/apps/animal-bomb-party',
    gradient: 'linear-gradient(135deg, #2f7d4f 0%, #f27ba5 100%)',
    tint: '#f58fb3',
    accent: 'rgba(242, 123, 165, 0.9)',
    needsKeyboard: true,
  },
  {
    id: 'animal-gold-miners',
    staticGame: true,
    name: '一二布布：黄金矿洞',
    shortName: '黄金矿洞',
    desc: '两个人一起放钩挖金子：七座矿洞、商店和四档难度。共用一台时键盘 S 和 ↓ 放钩、iPad 点左右两边；也可以各用一台设备。',
    href: '/apps/animal-gold-miners',
    gradient: 'linear-gradient(135deg, #6b3f1d 0%, #f4c94d 100%)',
    tint: '#f4c94d',
    accent: 'rgba(244, 201, 77, 0.92)',
  },
  {
    id: 'toyshop',
    name: '打烊以后',
    shortName: '打烊以后',
    desc: '双人密室逃脱：玩具店明天搬走，玩具们把门锁了。两个人各用一台设备，一个在店面，一个在修理间，看到的不一样，把线索说给对方听才出得去。每局答案都会变。',
    href: '/apps/toyshop',
    gradient: 'linear-gradient(135deg, #2f6a6c 0%, #e2706c 60%, #f0b44c 100%)',
    tint: '#f0b44c',
    accent: 'rgba(240, 180, 76, 0.92)',
  },
  {
    id: 'maze',
    name: '双人迷宫',
    shortName: '双人迷宫',
    desc: '两个人才走得出去的迷宫。「借光」：你的灯只能给搭档开路。「一人一半」：一个管左右，一个管上下。「推墙」：推动整行整列抢宝。「拐角有人」：小偷躲守卫，要两台设备。前三个一台或两台都能玩。',
    href: '/apps/maze',
    gradient: 'linear-gradient(135deg, #ffb648 0%, #1c2350 52%, #4fe3c1 100%)',
    tint: '#4fe3c1',
    accent: 'rgba(79, 227, 193, 0.92)',
  },
  {
    id: 'zeroday',
    name: '暗网潜行：Zero-Day Duo',
    shortName: '暗网潜行',
    desc: '双人潜入，共用一台或者各用一台设备：一个人操控特工躲开摄像头和激光门，另一个人在终端里用话术骗过机房 AI Aegis-09。离线就能玩，也能切到真实 AI。',
    href: '/apps/zeroday',
    gradient: 'linear-gradient(135deg, #1b2414 0%, #ffb000 100%)',
    tint: '#ffb000',
    accent: 'rgba(255, 176, 0, 0.92)',
  },
  {
    id: 'interrogation',
    name: '双人审讯室：失落的怀表',
    shortName: '审讯室',
    desc: '两个人分演好警察和坏警察，出示证物、轮流发问，在 10 个回合里让管家老陈说出那晚的真相。可以共用一台设备，也可以各用一台。离线就能玩，也能切到真实 AI。',
    href: '/apps/interrogation',
    gradient: 'linear-gradient(135deg, #1c212c 0%, #c98b3a 100%)',
    tint: '#f2b45a',
    accent: 'rgba(242, 180, 90, 0.92)',
  },
  {
    id: 'eraser-flick',
    name: '弹橡皮',
    shortName: '弹橡皮',
    desc: '课间的橡皮大战：往后一拉弹出去，把对方的橡皮弹下桌，或者跳起来压住它。两台设备对战，也能同屏轮流或和电脑练手。',
    href: '/apps/eraser-flick',
    gradient: 'linear-gradient(135deg, #86c4b8 0%, #ff7455 100%)',
    tint: '#ff8f6e',
    accent: 'rgba(255, 138, 104, 0.92)',
  },
  {
    id: 'desk-brawl',
    name: '课桌乱斗',
    shortName: '课桌乱斗',
    desc: '两个软陶小人在课桌上互相推，掉下去就输。蓄力、扒边、台子会塌。两台设备实时对战，也能和电脑练手，键盘、手柄、触屏都行。',
    href: '/apps/desk-brawl',
    gradient: 'linear-gradient(135deg, #ffb35c 0%, #45a3e6 100%)',
    tint: '#ffaa60',
    accent: 'rgba(255, 170, 96, 0.92)',
  },
  {
    id: 'lianliankan',
    name: '连连看',
    shortName: '连连看',
    desc: '经典牌桌连连看：两块一样的牌拐两个弯以内连上就消掉。三档难度，限时倒计时，摆法每局随机。',
    href: '/apps/lianliankan',
    gradient: 'linear-gradient(135deg, #2c4670 0%, #f39a1e 100%)',
    tint: '#f5ad45',
    accent: 'rgba(243, 154, 30, 0.9)',
  },
  {
    id: 'japanese',
    name: '动漫日语',
    shortName: '动漫日语',
    desc: '从火影、柯南、海贼王等动漫里的常用句学日语。按场景分组，每句点一下就能听发音，还有听力练习。',
    href: '/apps/japanese',
    gradient: 'linear-gradient(135deg, #ef4444 0%, #f472b6 100%)',
    tint: '#f98bc0',
    accent: 'rgba(244, 114, 182, 0.9)',
  },
  {
    id: 'overview',
    name: '应用总览',
    shortName: '总览',
    desc: '整个网站用了多少资源、离免费上限还有多远；再看每个应用上次什么时候打开、AI 花了多少、最近更新了什么。',
    href: '/apps/overview',
    gradient: 'linear-gradient(135deg, #1e293b 0%, #0ea5e9 60%, #a5f3fc 100%)',
    tint: '#7cc7f8',
    accent: 'rgba(56, 189, 248, 0.92)',
  },
]

export function getApp(id: AppId): AppInfo {
  const app = APPS.find((item) => item.id === id)
  if (!app) throw new Error(`Unknown app: ${id}`)
  return app
}

export interface AppGroup {
  name: string
  apps: AppInfo[]
}

// The groups on the home page, in order. An app that is not listed here shows up in the last group.
const GROUPS: { name: string; ids: AppId[] }[] = [
  { name: '运动', ids: ['workout', 'climb', 'golf', 'swing', 'ski'] },
  { name: '我们', ids: ['cottage', 'adventure', 'story', 'decider'] },
  { name: '游戏', ids: ['ashlight', 'animal-bomb-party', 'animal-gold-miners', 'toyshop', 'maze', 'zeroday', 'interrogation', 'eraser-flick', 'desk-brawl', 'lianliankan', 'playground'] },
  { name: '学习和工具', ids: ['night-street', 'earth', 'japanese', 'blender', 'website-lab', 'overview'] },
]

export function appGroupName(id: AppId): string {
  return GROUPS.find((group) => group.ids.includes(id))?.name ?? GROUPS[GROUPS.length - 1].name
}

export function groupApps(apps: AppInfo[] = APPS): AppGroup[] {
  const listed = new Set(GROUPS.flatMap((group) => group.ids))
  const groups = GROUPS.map((group) => ({
    name: group.name,
    apps: group.ids.flatMap((id) => apps.filter((app) => app.id === id)),
  }))
  groups[groups.length - 1].apps.push(...apps.filter((app) => !listed.has(app.id)))
  return groups.filter((group) => group.apps.length > 0)
}
