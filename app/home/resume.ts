import { getApp, type AppId } from '@/shared/apps'

// 「继续上次」：只看这台设备上真的没做完的东西，点了就回到那一处。
// 每个 app 自己存草稿，这里只读，读不懂就当没有。加一项之前先确认那个网址真能接上。
export interface Resume {
  id: string // 一个 app 一项
  app: AppId
  text: string
  href: string
  go: string
  mark: string // 内容变了，点过「不用了」的会再出现
}

export const MAX_RESUME = 3
type Read = (key: string) => unknown
type Obj = Record<string, any>

const DAY = 86_400_000
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const cut = (s: unknown, n = 18) => {
  const t = typeof s === 'string' ? s.trim().replace(/\s+/g, ' ') : ''
  return t.length > n ? t.slice(0, n) + '…' : t
}

// 越放不住的越靠前：正在练、正在打的先说，游戏在最后。
export function localResumes(owner: string, read: Read, now: Date, today: string): Resume[] {
  const out: Resume[] = []
  const own = (key: string) => obj(read(`${key}:${owner}`))
  const add = (app: AppId, text: string, href: string, go: string, mark: unknown) => out.push({ id: app, app, text, href, go, mark: String(mark) })
  const each = [
    () => {
      const d = own('workout-live-v2')
      if (!d || !Array.isArray(d.exercises) || typeof d.startedAt !== 'number') return
      const sets = d.exercises.reduce((n: number, e: Obj) => n + (Array.isArray(e?.sets) ? e.sets.length : 0), 0)
      add('workout', sets ? `这次训练记了 ${sets} 组` : '训练开始了，还没记', '/apps/workout/live', '接着练', d.startedAt)
    },
    () => {
      const d = own('golf-draft')
      if (!d) return
      const done = Array.isArray(d.card) ? d.card.filter((h: Obj) => h?.score).length : 0
      if (!d.playing && !done && !d.score && !d.note && !d.good && !d.next && !d.shots) return
      const where = cut(d.name) || '有一场'
      add('golf', done ? `${where}，记了 ${done} 个洞` : `${where}，还没记完`, d.playing ? '/apps/golf#play' : '/apps/golf#new', '接着记', `${d.id}-${done}`)
    },
    () => {
      if (out.some((r) => r.app === 'workout')) return
      const d = own('wk-pending')
      const n = Array.isArray(d?.pending?.drafts) ? d.pending.drafts.length : 0
      if (!d || !n || !(now.getTime() - d.at < 3 * DAY)) return
      add('workout', `${n} 张训练卡片还没确认`, '/apps/workout', '去确认', d.pending.id)
    },
    () => {
      const d = own('diary-draft')
      if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || d.date > today) return
      const words = cut(d.moment)
      if (!words && !d.photo) return
      add('adventure', words ? `没存的随记：${words}` : '有张照片还没存', '/apps/adventure#memory', '接着写', `${d.date}-${String(d.moment).length}`)
    },
    () => {
      const d = own('jp-today')
      if (!d || d.day !== today || !(d.cursor > 0) || !(d.cursor < d.total)) return
      add('japanese', `今天学到 ${d.cursor} / ${d.total}`, '/apps/japanese#go', '接着学', `${d.day}-${d.cursor}`)
    },
    () => {
      const d = own('toyshop:v1')
      if (!d || !obj(d.state) || d.state.out || !(d.state.v > 0)) return
      add('toyshop', '上次那局还没逃出去', '/apps/toyshop#go', '接着玩', `${d.state.seed}-${d.state.v}`)
    },
    () => {
      const g = obj(own('interrogation:v1')?.game)
      if (!g || g.status !== 'playing' || !(g.turn > 0)) return
      add('interrogation', `问到第 ${g.turn} 回合，案子还没结`, '/apps/interrogation', '接着审', `${g.turn}-${g.nextId}`)
    },
    () => {
      const p = obj(own('website-lab')?.page)
      if (!p || typeof p.name !== 'string') return
      add('website-lab', `「${cut(p.name) || '没起名字'}」还在改`, '/apps/website-lab', '接着改', JSON.stringify(p).length)
    },
  ]
  for (const one of each) {
    try {
      one()
    } catch {
      // 这一项存坏了，不耽误别的
    }
  }
  return out
}

/** 合上服务器上的故事，去掉点过「不用了」的，最多三项。故事排在正在做的事后面、游戏前面。 */
export function pickResumes(local: Resume[], story: Resume | null, skipped: Record<string, string>): Resume[] {
  const late = local.findIndex((r) => ['toyshop', 'interrogation', 'website-lab'].includes(r.app))
  const at = late < 0 ? local.length : late
  const all = story ? [...local.slice(0, at), story, ...local.slice(at)] : local
  return all.filter((r) => skipped[r.id] !== r.mark && getApp(r.app)).slice(0, MAX_RESUME)
}
