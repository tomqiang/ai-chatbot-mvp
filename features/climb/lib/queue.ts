import type { Try } from './schema'

export type Op = { action: 'try'; id: string; item: Try } | { action: 'untry'; id: string; item: string }
type Entry = { op: Op; time: number }
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

function storage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

// 一个操作一个键。不同标签页不会用自己的旧快照覆盖别人的尝试。
export function climbQueue(owner: string, store: Store | null = storage()) {
  const legacy = 'climb-queue:' + owner
  const prefix = legacy + ':'
  const keyOf = (op: Op) => prefix + op.id + ':' + op.action + ':' + (op.action === 'try' ? op.item.id : op.item)
  const memory = new Map<string, Entry>()
  function add(op: Op, time = Date.now()) {
    const entry = { op, time }
    const key = keyOf(op)
    try {
      if (store) {
        store.setItem(key, JSON.stringify(entry))
        return true
      }
    } catch { /* 禁用存储或容量不足时，仍可在当前页重试。 */ }
    memory.set(key, entry)
    return false
  }

  // 旧队列完整落盘后才移除；迁移重试时键不变。
  try {
    const old = JSON.parse(store?.getItem(legacy) ?? 'null')
    if (Array.isArray(old) && old.map((op, i) => add(op, i)).every(Boolean)) store?.removeItem(legacy)
  } catch { /* 保留损坏的旧数据，不影响新记录。 */ }

  function list(): Op[] {
    const entries = new Map(memory)
    if (store) {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i)
        if (!key?.startsWith(prefix)) continue
        try {
          const entry = JSON.parse(store.getItem(key) ?? 'null') as Entry
          if (keyOf(entry.op) === key) entries.set(key, entry)
        } catch { /* 跳过其他标签页刚删掉或无法解析的单条。 */ }
      }
    }
    return [...entries.values()]
      .sort((a, b) => a.time - b.time || a.op.action.localeCompare(b.op.action))
      .map((e) => e.op)
  }

  function done(op: Op) {
    const key = keyOf(op)
    memory.delete(key)
    store?.removeItem(key)
  }

  return { prefix, add, list, done, get volatile() { return memory.size > 0 } }
}
