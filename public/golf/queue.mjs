// 断网也能记：改动先存在这台设备上，按顺序发，发成功才划掉。
// 照片比较大，放 IndexedDB；浏览器不给用时退到内存里，关页面前会提醒。

export function memoryStore() {
  const ops = new Map()
  const kv = new Map()
  return {
    kept: false,
    all: async () => [...ops.values()].sort((a, b) => a.key.localeCompare(b.key)),
    put: async (op) => void ops.set(op.key, op),
    drop: async (key) => void ops.delete(key),
    replace: async (keys, op) => {
      for (const key of keys) ops.delete(key)
      ops.set(op.key, op)
    },
    get: async (key) => kv.get(key),
    set: async (key, value) => void (value === undefined ? kv.delete(key) : kv.set(key, value)),
  }
}

export async function openStore(owner) {
  try {
    const db = await new Promise((ok, no) => {
      const q = indexedDB.open('golf-' + owner, 1)
      q.onupgradeneeded = () => {
        q.result.createObjectStore('ops', { keyPath: 'key' })
        q.result.createObjectStore('kv')
      }
      q.onsuccess = () => ok(q.result)
      q.onerror = q.onblocked = () => no(q.error ?? new Error('blocked'))
      setTimeout(() => no(new Error('timeout')), 3000)
    })
    const run = (name, mode, work) =>
      new Promise((ok, no) => {
        const tx = db.transaction(name, mode)
        const q = work(tx.objectStore(name))
        tx.oncomplete = () => ok(q.result)
        tx.onerror = tx.onabort = () => no(tx.error ?? new Error('没存上'))
      })
    return {
      kept: true,
      all: () => run('ops', 'readonly', (s) => s.getAll()),
      put: (op) => run('ops', 'readwrite', (s) => s.put(op)),
      drop: (key) => run('ops', 'readwrite', (s) => s.delete(key)),
      replace: (keys, op) => run('ops', 'readwrite', (s) => {
        for (const key of keys) s.delete(key)
        return s.put(op)
      }),
      get: (key) => run('kv', 'readonly', (s) => s.get(key)),
      set: (key, value) => run('kv', 'readwrite', (s) => (value === undefined ? s.delete(key) : s.put(value, key))),
    }
  } catch {
    return memoryStore()
  }
}

const target = (body) => (body.action === 'save' ? body.round.id : body.action === 'remove' ? body.id : body.action === 'want' ? 'want:' + body.course : body.round)

/**
 * send(body) 返回 { ok, status, data }；网络断了就抛错。
 * 断网：停下，稍后从头再来。服务器一时的错：先跳过同一篇的，别的照发，稍后再试。
 * 服务器说内容不行（4xx）：记下原因，跳过它和同一篇的后续。
 */
export function createQueue({ store, send, onChange, onResult, now = Date.now }) {
  let ops = []
  let busy = false
  let seq = 0
  let stuck = false
  const makeOp = (body) => ({ key: String(now()).padStart(15, '0') + '-' + String(seq++).padStart(6, '0') + '-' + crypto.randomUUID(), body })
  const pending = (op) => ops.some((o) => o.key === op.key)
  const reload = async () => {
    ops = await store.all()
    onChange?.(ops)
  }

  async function flush() {
    if (busy) return
    busy = true
    try {
      await reload()
      stuck = false
      const blocked = new Set(ops.filter((o) => o.failed).map((o) => target(o.body)))
      for (const op of [...ops]) {
        if (!pending(op) || op.failed || blocked.has(target(op.body))) continue
        let res
        try {
          res = await send(op.body)
        } catch {
          if (!pending(op)) continue
          stuck = true
          return
        }
        // 用户可能在请求途中重存或删除了这篇，丢弃旧响应（包括 4xx）。
        if (!pending(op)) continue
        if (res.ok) {
          await store.drop(op.key)
          ops = ops.filter((o) => o.key !== op.key)
          onResult?.(res.data, op.body)
          onChange?.(ops)
        } else if (res.status >= 400 && res.status < 500 && ![401, 408, 409, 425, 429].includes(res.status)) {
          const bad = { ...op, failed: res.data?.error || '没存上。' }
          await store.put(bad)
          ops = ops.map((o) => (o.key === op.key ? bad : o))
          blocked.add(target(op.body))
          onChange?.(ops)
        } else {
          stuck = true
          blocked.add(target(op.body))
        }
      }
    } finally {
      busy = false
      onChange?.(ops)
    }
    // 发的时候又记了新的
    if (!stuck && ops.some((o) => !o.failed && !ops.some((p) => p.failed && target(p.body) === target(o.body)))) await flush()
  }

  return {
    get ops() {
      return ops
    },
    get stuck() {
      return stuck
    },
    load: reload,
    flush,
    async add(...bodies) {
      for (const body of bodies) {
        const op = makeOp(body)
        await store.put(op)
        ops = [...ops, op]
      }
      onChange?.(ops)
    },
    async remove(id) {
      const keys = ops.filter((o) => target(o.body) === id).map((o) => o.key)
      // 同一个事务内换成删除，关闭页面后也能接着发。
      await store.replace(keys, makeOp({ action: 'remove', id }))
      await reload()
    },
    // 改好重存、或者不要了：把那篇没发成的都拿掉。
    async discard(id) {
      for (const op of ops.filter((o) => target(o.body) === id)) await store.drop(op.key)
      await reload()
    },
  }
}
