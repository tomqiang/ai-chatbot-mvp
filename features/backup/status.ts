// 应用总览上关于备份的那一句话。纯计算，方便测试。

export interface Saved {
  ok?: { at: string; bytes: number; keys: number }
  /** 最近一次没成的原因，成了就清掉。 */
  fail?: { at: string; why: string }
  /** 比上一次少了一大半，可能是数据丢了，也可能是自己删的。 */
  shrunk?: { from: number; to: number; at: string }
}
export interface Notice {
  bad: boolean
  text: string
}

export const NAMES = ['BACKUP_PUBLIC_KEY', 'BACKUP_B2_KEY_ID', 'BACKUP_B2_KEY'] as const
const LATE = 36 * 3_600_000

const when = (at: string) =>
  new Intl.DateTimeFormat('zh-CN', { timeZone: 'America/Los_Angeles', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at))
const size = (bytes: number) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`)

/** 三样都没填就是没用这个功能，什么都不说。 */
export function notice(missing: string[], saved: Saved | null, now: Date): Notice | null {
  if (missing.length === NAMES.length) return null
  if (missing.length) return { bad: true, text: `自动备份还没设好，Vercel 里还差 ${missing.join('、')}。` }
  const last = saved?.ok ? `上次成功是 ${when(saved.ok.at)}` : '还没有成功过'
  if (saved?.fail) return { bad: true, text: `自动备份没成功：${saved.fail.why}。${last}，今晚会再试。` }
  if (!saved?.ok) return { bad: false, text: '自动备份设好了，还没跑过第一次，一般在凌晨。' }
  if (now.getTime() - Date.parse(saved.ok.at) > LATE) return { bad: true, text: `自动备份停了：${last}，之后没有新的。` }
  if (saved.shrunk)
    return { bad: true, text: `${when(saved.shrunk.at)} 的备份比前一次少了一大半（${saved.shrunk.from} 项变成 ${saved.shrunk.to} 项）。不是自己删的话，尽快从更早的备份恢复。` }
  return { bad: false, text: `自动备份正常，${last}，${size(saved.ok.bytes)}。` }
}
