import { areaName } from '@/features/workout/lib/ski'
import { getWorldById } from '@/features/story/lib/worlds'
import { WORDS, wordText } from '@/features/japanese/lib/vocab'
import type { ExportData } from './collect'
import type { ZipFile } from './zip'

type Cell = string | number | boolean | null | undefined

// Excel 看见 = + - @ 开头的字会当成公式算，前面加一撇就只是字。负数照常。
export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return String(value)
  if (typeof value === 'boolean') return value ? '是' : '否'
  const text = /^[=+\-@\t\r]/.test(value) ? "'" + value : value
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}

// 开头的 BOM 让 Excel 认出是 UTF-8，不然中文是乱码
export function csv(head: string[], rows: Cell[][]): string {
  return '\ufeff' + [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

const NAMES: Record<string, string> = {
  workout: '健身记录', coach: '运动教练', golf: '球场日记', climb: '磕线', ski: '滑雪', swing: '挥杆分析',
  japanese: '动漫日语', diary: '日记', story: '故事书', cottage: '小屋', blender: '素材库', games: '游戏成绩',
}
const day = (ms: number) => (ms ? new Date(ms).toISOString().slice(0, 10) : '')

function workoutRows(data: NonNullable<ExportData['apps']['workout']>): Cell[][] {
  return data.entries.flatMap((e): Cell[][] => {
    const tail: Cell[] = [e.minutes, e.note]
    if (e.sport === 'gym') {
      const g = e.gym
      if (!g.sets.length) return [[e.date, '健身', g.exercise, '', '', '', g.weightUnit, ...tail]]
      return g.sets.map((set, i) => [e.date, '健身', g.exercise, i + 1, set.reps, set.weight, g.weightUnit, ...tail])
    }
    if (e.sport === 'climb') return e.climb.problems.map((p, i) => [e.date, '抱石', p.grade ?? p.color ?? '', i + 1, p.attempts, p.sent === null ? '' : p.sent ? '完成' : '没完成', '', ...tail])
    if (e.sport === 'ski') return [[e.date, '滑雪', areaName(e.ski.area), '', e.ski.runs, e.ski.vertical, '英尺', ...tail]]
    const g = e.golf
    if (g.mode === 'round') return [[e.date, '高尔夫下场', g.course, '', g.score, g.holes, '洞', ...tail]]
    if (g.mode === 'session') return [[e.date, '高尔夫练习', g.place, '', g.balls, '', '球', ...tail]]
    return g.shots.map((shot, i) => [e.date, '高尔夫 ' + g.club, '', i + 1, '', shot.carry ?? shot.total, g.distanceUnit, ...tail])
  })
}

export function buildFiles(data: ExportData): ZipFile[] {
  const { apps } = data
  const files: ZipFile[] = [
    { name: '说明.txt', data: readme(data) },
    { name: '全部数据.json', data: JSON.stringify(data, null, 2) },
  ]
  if (apps.workout?.entries.length)
    files.push({ name: '表格/健身记录.csv', data: csv(['日期', '种类', '项目', '第几组', '次数或杆数或球数或趟数', '重量或距离或结果', '单位', '分钟', '备注'], workoutRows(apps.workout)) })
  if (apps.golf?.rounds.length)
    files.push({
      name: '表格/球场日记.csv',
      data: csv(
        ['日期', '球场', '洞数', '杆数', '分钟', '同伴', '打得好', '记一笔', '下次记住', '还想再去'],
        apps.golf.rounds.map((r) => [r.date, r.name, r.holes, r.score, r.minutes, r.mates, r.good, r.note, r.next, r.again ? { yes: '想', ok: '都行', no: '不想' }[r.again] : ''])
      ),
    })
  if (apps.climb?.lines.length)
    files.push({
      name: '表格/磕线.csv',
      data: csv(['线', '岩馆', '难度', '日期', '结果'], apps.climb.lines.flatMap((l) => l.tries.map((t): Cell[] => [l.name, l.gym, l.grade, t.day, t.fell === null ? '过了' : '掉了']))),
    })
  if (apps.ski?.days.length)
    files.push({
      name: '表格/滑雪.csv',
      data: csv(['日期', '分钟', '趟数', '垂直英尺', '做得好', '难的', '下次记住', '备注'], apps.ski.days.map((d) => [d.date, d.minutes, d.runs, d.vertical, d.good, d.hard, d.next, d.note])),
    })
  if (apps.swing?.sessions.length)
    files.push({
      name: '表格/挥杆.csv',
      data: csv(['日期', '球杆', '第几杆', '节奏', '顶点升高', '击球升高', '备注'], apps.swing.sessions.flatMap((s) => s.swings.map((w, i): Cell[] => [s.date, s.club, i + 1, w.tempo, w.riseTop, w.riseImpact, s.note]))),
    })
  const words = Object.entries(apps.japanese?.words ?? {})
  if (words.length) {
    const byId = new Map(WORDS.map((w) => [w.id, w]))
    files.push({
      name: '表格/日语单词.csv',
      data: csv(
        ['单词', '假名', '意思', '学过几次', '忘过几次', '第一次', '上次', '下次复习', '熟知'],
        words.map(([id, c]) => {
          const w = byId.get(id)
          return [w ? wordText(w) : id, w?.kana, w?.zh, c.reps, c.lapses, day(c.first), day(c.last), c.known ? '' : day(c.due), !!c.known]
        })
      ),
    })
  }
  if (apps.blender?.assets.length)
    files.push({ name: '表格/素材库.csv', data: csv(['名字', '标签', '笔记', '文件', '加入日期'], apps.blender.assets.map((a) => [a.name, a.tags.join(' '), a.note, a.files.map((f) => f.name).join(' '), a.createdAt.slice(0, 10)])) })
  if (apps.diary?.length)
    files.push({
      name: '日记.md',
      data: '# 日记\n\n' + apps.diary.map((d) => [`## ${d.date}${d.title ? ' ' + d.title : ''}`, d.moment && '> ' + d.moment.replace(/\n/g, '\n> '), d.photo && '照片：' + d.photo, d.chapter].filter(Boolean).join('\n\n')).join('\n\n') + '\n',
    })
  apps.story?.forEach((s, i) => {
    if (!s.chapters.length) return
    const world = getWorldById(s.world)?.displayName ?? '故事'
    files.push({
      name: `故事书/${String(i + 1).padStart(2, '0')} ${world.replace(/[\\/:*?"<>|]/g, ' ').trim()}.md`,
      data: `# ${world}\n\n` + s.chapters.map((c) => `## 第 ${c.day} 章${c.title ? ' ' + c.title : ''}\n\n> ${c.event}\n\n${c.text}`).join('\n\n') + '\n',
    })
  })
  return files
}

function readme(data: ExportData): string {
  return [
    '这是你在 bubuqishi.com 的数据，只有你自己账号的。',
    `导出时间：${data.exportedAt}（UTC）`,
    `格式：${data.schema} 第 ${data.version} 版`,
    '',
    '全部数据.json：每个 app 的完整记录，换地方存或自己写程序读用这个。',
    '表格/：常看的几样，用 Excel、Numbers 或 Google 表格打开。',
    '日记.md、故事书/：文字，任何编辑器都能打开。',
    '',
    '不在里面的：',
    '- 照片和 Blender 文件的原件。日记照片在应用总览里单独下载，别的在各自的 app 里下载。',
    '- 只存在这台手机或电脑上的东西，比如没写完的草稿、声音开关。',
    '- AI 写过的运动总结。',
    ...(data.problems.length ? ['', '这次没读出来的：' + data.problems.map((p) => NAMES[p] ?? p).join('、') + '。过一会儿再导一次。'] : []),
    '',
    '网站现在不能把这份文件导回去。',
    '',
  ].join('\r\n')
}
