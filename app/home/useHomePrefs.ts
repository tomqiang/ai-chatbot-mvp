import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { accountFetch, accountKey } from '@/shared/lib/accountClient'
import { editHome, parsePending, parsePrefs, unsent, type HomePrefs, type Pending } from '@/shared/lib/homePrefs'
import { keep, kept } from '@/shared/lib/localKeep'

type Status = '' | 'saving' | 'saved' | 'failed'
const key = () => accountKey('home-pending')

// 保存期间继续编辑时，本机保留整份未确认的改动。服务器确认后只移除已提交的字段。
export function useHomePrefs(saved: HomePrefs, canEdit: boolean) {
  const router = useRouter()
  const [prefs, setPrefs] = useState(saved)
  const [status, setStatus] = useState<Status>('')
  const latest = useRef(saved)
  const pending = useRef<Pending>()
  const sending = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const hiddenToday = useRef(saved.hidden.includes('today'))

  const show = useCallback((next: HomePrefs) => {
    latest.current = next
    setPrefs(next)
  }, [])

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    timer.current = undefined
    if (sending.current || !pending.current) return
    sending.current = true
    setStatus('saving')
    try {
      while (pending.current) {
        const sent: Pending = pending.current
        const r = await accountFetch('/api/home', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...sent, now: Date.now() }),
          keepalive: true,
        })
        if (!r.ok) throw new Error('未保存')
        const server = parsePrefs((await r.json()).prefs)
        const rest: Pending | undefined = unsent(pending.current, sent)
        pending.current = rest
        if (rest) {
          keep(key(), rest)
          continue
        }
        // 其他标签页可能也在编辑，不能清掉它刚留下的改动。
        if (JSON.stringify(kept(key())) === JSON.stringify(sent)) keep(key(), undefined)
        // 别的设备改得更晚的项，以那边为准，这里跟着换过来
        show(server)
        if (hiddenToday.current && !server.hidden.includes('today')) router.refresh()
        hiddenToday.current = server.hidden.includes('today')
      }
      setStatus('saved')
    } catch {
      setStatus('failed')
    } finally {
      sending.current = false
    }
  }, [router, show])

  // 只收改了的几项，跟眼前最新的比。「撤销」是从早先那一次画面里调过来的，不能拿它那时的样子比。
  const change = useCallback(
    (part: Partial<HomePrefs>, reset = false) => {
      const next = editHome(latest.current, pending.current, part, Date.now(), reset)
      if (!next) return
      pending.current = next
      keep(key(), next)
      show({ ...latest.current, ...next.prefs })
      setStatus('saving')
      clearTimeout(timer.current)
      timer.current = setTimeout(flush, 500)
    },
    [flush, show]
  )

  useEffect(() => {
    if (!canEdit) return
    const stored = parsePending(kept(key()))
    if (stored) {
      pending.current = stored
      show({ ...latest.current, ...stored.prefs })
      void flush()
    } else keep(key(), undefined)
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
  }, [canEdit, flush, show])

  return { prefs, status, change, flush }
}
