'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ClimbGym } from '@/features/workout/lib/constants'
import { addTry, dropTry } from '../lib/plan'
import type { Change, LineView } from '../lib/schema'
import { climbQueue, type Op } from '../lib/queue'
import { prepareClimb } from '@/shared/ui/SiteWorker'
import { keep, kept } from '@/shared/lib/localKeep'

export interface Known {
  name: string
  gym: string | null
  attempts: number
  photo: string | null
}
interface Data {
  owner: string
  lines: LineView[]
  gyms: ClimbGym[]
  known: Known[]
}
class HttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

async function request<T>(owner: string, body?: Change): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api/climb', {
      method: body ? 'POST' : 'GET',
      cache: 'no-store',
      headers: { 'content-type': 'application/json', ...(owner ? { 'x-workout-owner': owner } : {}) },
      body: body && JSON.stringify(body),
    })
  } catch {
    throw new HttpError('网络连不上，稍后再试。', 0)
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 409 && data.accountChanged) window.location.reload()
    throw new HttpError(data.error || `出错了（${res.status}）`, res.status)
  }
  return data as T
}

const LAST = 'climb-last:'

export function useClimb() {
  const [state, setState] = useState<{ data: Data | null; ops: Op[] }>({ data: null, ops: [] })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [old, setOld] = useState(false) // 没有网，看的是上次留在本机的
  const live = useRef(state)
  const queue = useRef<ReturnType<typeof climbQueue> | null>(null)
  const busy = useRef(false)
  const stale = useRef(false)
  stale.current = old

  const update = useCallback((next: (s: { data: Data | null; ops: Op[] }) => { data: Data | null; ops: Op[] }) => {
    const value = next(live.current)
    live.current = value
    setState(value)
  }, [])

  const flush = useCallback(async () => {
    const journal = queue.current
    if (!journal || busy.current) return
    const send = async () => {
      // 等待锁时别的页面可能已经同步，重新读取，避免撤销后又重放旧尝试。
      const ops = journal.list()
      if (ops.length || live.current.ops.length) update((s) => ({ ...s, ops }))
      while (live.current.data && live.current.ops.length) {
        const op = live.current.ops[0]
        try {
          const { line, warning } = await request<{ line: LineView | null; warning: string | null }>(live.current.data.owner, op)
          journal.done(op)
          update((s) => ({ data: s.data && line ? { ...s.data, lines: s.data.lines.map((l) => (l.id === line.id ? line : l)) } : s.data, ops: s.ops.filter((x) => x !== op) }))
          setWaiting(false)
          if (warning) setNotice(warning)
        } catch (e) {
          const status = e instanceof HttpError ? e.status : 0
          if (status === 400 || status === 422) {
            // 这一条服务器永远不会收，丢掉并说明
            journal.done(op)
            update((s) => ({ ...s, ops: s.ops.filter((x) => x !== op) }))
            setNotice(e instanceof Error ? e.message : '有一次没记上。')
            continue
          }
          setWaiting(true)
          if (status === 401) setNotice('登录过期了。重新登录后，存在本机的记录会自动补上。')
          return
        }
      }
      setWaiting(false)
    }
    busy.current = true
    try {
      if (navigator.locks) await navigator.locks.request(journal.prefix, send)
      else await send()
    } finally {
      busy.current = false
    }
  }, [update])

  const prepared = useRef(false)
  const load = useCallback(async () => {
    setError('')
    try {
      const data = await request<Data>('')
      const journal = (queue.current ??= climbQueue(data.owner))
      if (live.current.data && live.current.data.owner !== data.owner) return window.location.reload()
      update((s) => ({ data, ops: s.data ? s.ops : journal.list() }))
      setOld(false)
      // 照片要登录才读得到，不留；线和岩点留一份，馆里没信号也能打开接着记
      if (keep(LAST + data.owner, data) && !prepared.current) {
        prepared.current = true
        void prepareClimb(data.owner).catch(() => { prepared.current = false })
      }
      void flush()
    } catch (e) {
      const owner = document.documentElement.dataset.account
      const last = owner && e instanceof HttpError && e.status === 0 && !live.current.data ? kept<Data>(LAST + owner) : undefined
      if (last?.owner === owner && Array.isArray(last?.lines)) {
        const journal = (queue.current ??= climbQueue(last.owner))
        update(() => ({ data: last, ops: journal.list() }))
        setOld(true)
        return
      }
      setError(e instanceof Error ? e.message : '读取失败')
    }
  }, [flush, update])

  useEffect(() => {
    void load()
    const again = () => {
      if (document.visibilityState !== 'visible') return
      if (stale.current) void load()
      else void flush()
    }
    // 另一页确认成功后重新读服务端，保持两页的路线统计一致。
    let refresh: number | undefined
    const changed = (event: StorageEvent) => {
      if (!queue.current || !event.key?.startsWith(queue.current.prefix)) return
      window.clearTimeout(refresh)
      refresh = window.setTimeout(() => event.newValue === null ? void load() : again(), 200)
    }
    window.addEventListener('storage', changed)
    const timer = window.setInterval(again, 15000)
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.clearTimeout(refresh)
      window.removeEventListener('storage', changed)
      window.clearInterval(timer)
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [load, flush])

  const log = useCallback(
    (op: Op) => {
      queue.current?.add(op)
      update((s) => ({ ...s, ops: [...s.ops, op] }))
      void flush()
    },
    [flush, update]
  )

  // 新建、修改、拆线、删除：要联网，成功才算。排队的尝试先发完，免得岩点对不上。
  const change = useCallback(
    async (body: Exclude<Change, { action: 'try' | 'untry' }>) => {
      await flush()
      if (live.current.ops.length && body.action !== 'create') throw new Error('还有几次尝试没同步上，联网后再改。')
      const { line, warning } = await request<{ line: LineView | null; warning: string | null }>(live.current.data?.owner ?? '', body)
      update((s) => {
        if (!s.data) return s
        const rest = s.data.lines.filter((l) => l.id !== body.id)
        const known = line ? s.data.known.filter((k) => k.name !== line.name || (k.gym ?? '') !== (line.gym ?? '')) : s.data.known
        return { ...s, data: { ...s.data, known, lines: line ? [line, ...rest] : rest } }
      })
      setNotice(warning ?? '')
      return line
    },
    [flush, update]
  )

  const lines = useMemo(
    () =>
      (state.data?.lines ?? []).map((line) =>
        state.ops.filter((op) => op.id === line.id).reduce((l, op) => (op.action === 'try' ? addTry(l, op.item) : dropTry(l, op.item)), line)
      ),
    [state]
  )

  return { ready: state.data !== null, lines, gyms: state.data?.gyms ?? [], known: state.data?.known ?? [], pending: waiting ? state.ops.length : 0, volatile: queue.current?.volatile, old, error, notice, setNotice, load, log, change }
}
