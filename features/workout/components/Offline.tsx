'use client'

import { ask } from '@/shared/ui/ask'
import { useEffect, useRef, useState } from 'react'
import { describeStored, isRefused, outboxPrefix, refusedPrefix } from '../lib/outbox'
import { SaveRequest } from '../lib/schema'
import { api, ApiError } from './client'
import { useSettings } from './SettingsContext'
import s from './tools.module.css'

const changed = 'workout-outbox'
export async function saveWorkout(body: SaveRequest, owner: string, id: string = crypto.randomUUID()) {
  // Photo batches stay in the editor on failure. Never put image data into local storage.
  if (body.photos.length || !owner) return api.save(body)
  const delivery = { owner, id, at: new Date().toISOString() }
  const data = SaveRequest.parse({ ...body, delivery })
  try {
    if (navigator.onLine) return await api.save(data)
  } catch (err) {
    if (!(err instanceof ApiError) || (err.status > 0 && err.status < 500)) throw err
  }
  try {
    localStorage.setItem(outboxPrefix(owner) + delivery.id, JSON.stringify(data))
  } catch {
    throw new Error('本机无法暂存，记录仍在这里，请联网后再保存。')
  }
  window.dispatchEvent(new Event(changed))
  return null
}

export function SyncStatus() {
  const { owner, settings } = useSettings()
  const [pending, setPending] = useState(0)
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)
  const [done, setDone] = useState(false)
  const [refused, setRefused] = useState<{ id: string; text: string }[]>([])
  const reasons = useRef(new Map<string, string>())
  useEffect(() => {
    if (!owner) return
    try {
      localStorage.setItem('wk-offline-profile:' + owner, JSON.stringify({ owner, unit: settings.weightUnit }))
    } catch {}
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/workout-sw.js', { scope: '/apps/workout' }).catch(() => {})
    }
    let stopped = false,
      busy = false
    const keys = () => Object.keys(localStorage).filter((k) => k.startsWith(outboxPrefix(owner)))
    const listRefused = () =>
      setRefused(
        Object.keys(localStorage)
          .filter((k) => k.startsWith(refusedPrefix(owner)))
          .map((k) => ({ id: k.slice(refusedPrefix(owner).length), text: describeStored(localStorage.getItem(k) ?? '') }))
      )
    const sync = async () => {
      if (busy || stopped) return
      busy = true
      setOffline(!navigator.onLine)
      try {
        // 按保存时间顺序同步；解析不了的排最后隔离，不挡后面的。
        const work = keys()
          .map((key) => {
            let at = '9999'
            try {
              at = JSON.parse(localStorage.getItem(key) || '{}')?.delivery?.at ?? at
            } catch {}
            return { key, at }
          })
          .sort((a, b) => a.at.localeCompare(b.at))
          .map((x) => x.key)
        setPending(work.length)
        listRefused()
        if (!navigator.onLine || !work.length) return
        setError('')
        let count = 0
        for (const key of work) {
          if (stopped) return
          const raw = localStorage.getItem(key)
          if (!raw) continue
          try {
            const data = SaveRequest.parse(JSON.parse(raw))
            if (data.delivery?.owner !== owner) throw new Error('账号不匹配')
            await api.save(data)
            localStorage.removeItem(key)
            count++
          } catch (e) {
            // 服务器明确不收，或本机数据坏了：放到一边让人处理，不再重试，也不挡后面的。
            // 登录过期、账号切换、限流这类会过去的，记录留在队列里。
            const refused = e instanceof ApiError ? isRefused(e.status) : !(e instanceof TypeError)
            if (refused) {
              // Only leave the queue once the copy is written.
              const id = key.slice(outboxPrefix(owner).length)
              localStorage.setItem(refusedPrefix(owner) + id, raw)
              localStorage.removeItem(key)
              reasons.current.set(id, e instanceof ApiError ? e.message : '本机存的内容坏了')
            } else {
              setError(e instanceof Error ? e.message : '同步失败')
            }
          }
        }
        if (count && !stopped) {
          setDone(true)
          window.dispatchEvent(new Event('workout-synced'))
        }
        setPending(keys().length)
        listRefused()
      } catch {
        // Restricted storage still permits online saves.
      } finally {
        busy = false
      }
    }
    void sync()
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void sync()
    }, 30000)
    const events = [changed, 'online', 'offline', 'focus', 'storage']
    events.forEach((e) => window.addEventListener(e, sync))
    return () => {
      stopped = true
      window.clearInterval(interval)
      events.forEach((e) => window.removeEventListener(e, sync))
    }
  }, [owner, settings.weightUnit])
  const settle = async (id: string, again: boolean) => {
    if (!again && !(await ask('删掉这条没存上的记录？删了就找不回来。', { yes: '删掉', danger: true }))) return
    try {
      const from = refusedPrefix(owner) + id
      const raw = localStorage.getItem(from)
      if (again && raw) localStorage.setItem(outboxPrefix(owner) + id, raw)
      localStorage.removeItem(from)
    } catch {}
    window.dispatchEvent(new Event(changed))
  }

  if (!pending && !offline && !done && !refused.length) return null
  return (
    <>
      {(pending > 0 || offline || done) && (
        <div role="status" className={s.sync}>
          {offline ? '离线 · 可手动记或训练' : pending ? '等待同步' : '已同步'}
          {pending > 0 && (
            <span>
              {' '}
              · {pending} 次保存在本机 {error}
            </span>
          )}
          {pending > 0 && !offline && <button onClick={() => window.dispatchEvent(new Event(changed))}>重试</button>}
          {!pending && done && <button onClick={() => setDone(false)}>知道了</button>}
        </div>
      )}
      {refused.map(({ id, text }) => (
        <div key={id} role="status" className={s.sync}>
          <span className={s.refused}>
            没存上：{text}
            {reasons.current.get(id) && <small>{reasons.current.get(id)}</small>}
          </span>
          <button onClick={() => settle(id, true)} disabled={offline}>重试</button>
          <button onClick={() => settle(id, false)}>删掉</button>
        </div>
      ))}
    </>
  )
}
