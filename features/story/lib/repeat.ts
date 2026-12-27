import type { StoryEntry } from './kvStorage'

// 生成一章要几十秒，中途断线时页面不知道写好了没有。页面会带上「我要的是第几章」，
// 再发一次同样的请求就认得出来：
// - write：还没写，照常生成
// - saved：上次其实写好了，把存着的那章还给它，不再生成一章一样的，也不再用 AI
// - behind：别的设备已经往下写了，页面得先刷新
// 老页面不带章数，照旧生成。
export function repeatOf(
  wanted: unknown,
  userEvent: string,
  day: number,
  latest: Pick<StoryEntry, 'day' | 'userEvent'> | null
): 'write' | 'saved' | 'behind' {
  if (typeof wanted !== 'number' || !Number.isInteger(wanted)) return 'write'
  if (wanted === day + 1) return 'write'
  if (wanted === day && latest?.day === day && latest.userEvent === userEvent) return 'saved'
  return 'behind'
}
