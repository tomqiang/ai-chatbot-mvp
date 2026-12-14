// 更新日志：每次更新往最上面加一条。
export type ChangeKind = '新功能' | '改进' | '修复' | '设计'

export interface ChangelogEntry {
  date: string // YYYY-MM-DD
  title: string
  kind: ChangeKind
  items: string[]
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-12-13',
    title: '应用中心改版，新增更新日志',
    kind: '设计',
    items: [
      '首页换成深色玻璃风格，四个应用两两并排。',
      '修好卡片上多余的蓝色下划线和掉到下一行的箭头。',
      '新增这个更新日志页，记录每次更新的内容。',
    ],
  },
  {
    date: '2026-12-13',
    title: '故事书：开始新故事失败时显示真实原因',
    kind: '修复',
    items: [
      '数据库连不上时，不再只显示“Could not acquire lock”，而是显示具体错误。',
      '同时创建两个故事时，提示“正在创建另一个新故事，请等几秒再试”。',
    ],
  },
  {
    date: '2026-12-13',
    title: '故事书：代码检查后的一批修复',
    kind: '修复',
    items: ['修复代码检查中发现的 13 个问题。'],
  },
  {
    date: '2026-09-07',
    title: '网站实验室上线，决策转盘升级',
    kind: '新功能',
    items: [
      '新增网站实验室：改文字、颜色和布局，即时预览。',
      '网站实验室只对受邀的 Google 账号开放。',
      '决策转盘修正了概率，加上一二和布布的头像。',
    ],
  },
  {
    date: '2026-01-17',
    title: '一二宝宝的游乐场',
    kind: '新功能',
    items: ['新增游乐场页面。'],
  },
  {
    date: '2026-01-14',
    title: '一二布布决策转盘',
    kind: '新功能',
    items: ['新增决策转盘。', '故事书新增一个世界。'],
  },
  {
    date: '2026-01-13',
    title: '可以添加到手机主屏幕',
    kind: '改进',
    items: ['支持作为 App 添加到手机主屏幕。'],
  },
  {
    date: '2026-01-12',
    title: '故事书：保存故事和设置',
    kind: '新功能',
    items: ['故事保存到数据库。', '新增设置，故事生成效果更好。'],
  },
  {
    date: '2026-01-11',
    title: '故事书上线',
    kind: '新功能',
    items: ['第一个应用：AI 奇幻故事生成器。'],
  },
]
