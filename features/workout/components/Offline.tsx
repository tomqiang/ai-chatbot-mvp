'use client'

import { useEffect, useState } from 'react'
import { SaveRequest } from '../lib/schema'
import { api, ApiError } from './client'
import { useSettings } from './SettingsContext'
import s from './tools.module.css'

const prefix = (owner: string) => 'wk-outbox:' + owner + ':'
const changed = 'workout-outbox'
export async function saveWorkout(body: SaveRequest, owner: string) {
  // Photo batches stay in the editor on failure. Never put image data into local storage.
  if (body.photos.length || !owner) return api.save(body)
  const delivery = { owner, id: crypto.randomUUID(), at: new Date().toISOString() }
  const data = SaveRequest.parse({ ...body, delivery })
  try {
    if (navigator.onLine) return await api.save(data)
  } catch (err) {
    if (!(err instanceof ApiError) || (err.status > 0 && err.status < 500)) throw err
  }
  try {
    localStorage.setItem(prefix(owner) + delivery.id, JSON.stringify(data))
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
    const keys = () => Object.keys(localStorage).filter((k) => k.startsWith(prefix(owner)))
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
            // 服务器明确拒绝（4xx）或本机数据坏了：隔离到 dead 区，不再无限重试堵队列。
            const refused = e instanceof ApiError ? e.status >= 400 && e.status < 500 : !(e instanceof TypeError)
            if (refused) {
              try {
                localStorage.setItem('wk-outbox-dead:' + owner + ':' + key.slice(prefix(owner).length), raw)
              } catch {}
              localStorage.removeItem(key)
              setError('有一条记录服务器不收，已隔离在本机，其余继续同步。')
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
  if (!pending && !offline && !done) return null
  return (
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
  )
}
