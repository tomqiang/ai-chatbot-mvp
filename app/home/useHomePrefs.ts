import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { accountFetch, accountKey } from '@/shared/lib/accountClient'
import { DEFAULT_PREFS, homeChanges, parseChanges, parsePrefs, type HomePrefs } from '@/shared/lib/homePrefs'
import { keep, kept } from '@/shared/lib/localKeep'

type Update = { prefs: Partial<HomePrefs> | null }
type Status = '' | 'saving' | 'saved' | 'failed'
const key = () => accountKey('home-pending')

// 保存期间继续编辑时，本机保留整份未确认的改动。服务器确认后只移除已提交的字段。
export function useHomePrefs(saved: HomePrefs, canEdit: boolean) {
  const router = useRouter()
  const [prefs, setPrefs] = useState(saved)
  const [status, setStatus] = useState<Status>('')
  const pending = useRef<Update>()
  const sending = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const hiddenToday = useRef(saved.hidden.includes('today'))

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    timer.current = undefined
    if (sending.current || !pending.current) return
    sending.current = true
    setStatus('saving')
    try {
      while (pending.current) {
        const sent: Update = pending.current
        const body = JSON.stringify(sent)
        const r = await accountFetch('/api/home', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
        if (!r.ok) throw new Error('未保存')
        const server = parsePrefs((await r.json()).prefs)
        if (pending.current !== sent && sent.prefs && pending.current.prefs) {
          const rest: Partial<HomePrefs> = { ...pending.current.prefs }
          for (const field of Object.keys(sent.prefs) as (keyof HomePrefs)[]) {
            if (sent.prefs[field] === rest[field]) delete rest[field]
          }
          pending.current = Object.keys(rest).length ? { prefs: rest } : sent
          keep(key(), pending.current)
        }
        if (pending.current === sent) {
          pending.current = undefined
          // 其他标签页可能也在编辑，不能清掉它刚留下的改动。
          if (JSON.stringify(kept(key())) === body) keep(key(), undefined)
          setPrefs(server)
          if (hiddenToday.current && !server.hidden.includes('today')) router.refresh()
          hiddenToday.current = server.hidden.includes('today')
        }
      }
      setStatus('saved')
    } catch {
      setStatus('failed')
    } finally {
      sending.current = false
    }
  }, [router])

  const change = (next: HomePrefs, reset = false) => {
    const delta = homeChanges(prefs, next)
    if (!reset && !Object.keys(delta).length) return
    const previous = pending.current?.prefs
    pending.current = { prefs: reset ? null : { ...(previous === null ? DEFAULT_PREFS : previous), ...delta } }
    keep(key(), pending.current)
    setPrefs(next)
    setStatus('saving')
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 500)
  }

  useEffect(() => {
    if (!canEdit) return
    const stored = kept<Update>(key())
    const changes = stored?.prefs === null ? null : parseChanges(stored?.prefs)
    if (changes !== undefined) {
      pending.current = { prefs: changes }
      setPrefs((p) => changes === null ? DEFAULT_PREFS : { ...p, ...changes })
      void flush()
    }
    const away = () => {
      if (document.hidden && timer.current) void flush()
    }
    window.addEventListener('online', flush)
    document.addEventListener('visibilitychange', away)
    return () => {
      window.removeEventListener('online', flush)
      document.removeEventListener('visibilitychange', away)
      if (timer.current) void flush()
    }
  }, [canEdit, flush])

  return { prefs, status, change, flush }
}
