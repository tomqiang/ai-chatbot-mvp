import { createGunzip, createGzip } from 'node:zlib'
import { Readable } from 'node:stream'

// 把整个数据库读成一行一行的 JSON，和反过来写回去。
//   {"format":"bubuqishi-backup","version":1,"at":"…"}
//   ["s", 键, 值]                       字符串
//   ["h", 键, [字段, 值, …]]            哈希，大的分成几行
//   ["z", 键, [成员, 分数, …]]          有序集合
//   ["S", 键, [成员, …]]                集合
//   ["l", 键, [值, …]]                  列表
//   {"end":true,"keys":…}               有这一行才算完整

export const FORMAT = 'bubuqishi-backup'
export const VERSION = 1

/** 只用这一个口子，测试和脚本也能接。编号一律用文字，免得很大的游标丢精度。 */
export interface Db {
  call(args: string[]): Promise<unknown>
}
export type Kind = 's' | 'h' | 'z' | 'S' | 'l'
export type Line = [Kind, string, string | string[]]

// 默认全都备份，新 app 不用来登记。这里只列不备份的。
const SKIP: RegExp[] = [
  /^watch:(access|refresh|code|web):/, // 登录凭证，不该进备份
  /^watch:[a-f0-9]{32}:row:/, // 能从手表那一场的记录算回来，见 rowLinks
  /^watch:[a-f0-9]{32}:brief:/, // 每场的摘要，缺了会从明细重算
  /^online:/, // 双人游戏的临时房间
  /^cottage:invite:/, // 10 分钟的邀请码
  /^ai:calls:/, // 两天就过期的计数
  /^overview:(open|ai|export):/, // 每天打开几次、AI 用了多少，只是统计，一天一个键，读起来很费次数
  /^library:[a-f0-9]{32}:log(s$|:)/, // 只留一天的调试日志
  /(^|:)lock(:|$)/,
  /^stories:taken-lock$/,
  /^backup:/,
]
export const skipped = (key: string) => SKIP.some((rule) => rule.test(key))

// 原来会过期的，写回去时照样给个期限。
const YEAR = 400 * 86_400
const expires = (key: string) => (/^wk:.+:(analysis|summary):[^:]+$/.test(key) ? YEAR : 0)

/** 手表那一场带来了哪几条健身记录。 */
export function rowLinks(key: string, value: string): { key: string; id: string }[] {
  const m = /^watch:([a-f0-9]{32}):session:(.+)$/.exec(key)
  if (!m) return []
  try {
    const rows: unknown = JSON.parse(value).rows
    return Array.isArray(rows) ? rows.map((row) => ({ key: `watch:${m[1]}:row:${row}`, id: m[2] })) : []
  } catch {
    return []
  }
}

const TYPES: [Kind, string][] = [['s', 'string'], ['h', 'hash'], ['z', 'zset'], ['S', 'set'], ['l', 'list']]
const MANY = 50 // 一次读几个字符串。手表一场最大几百 KB，别让一次回答太大
const BIG_HASH = /:(photos|covers|pending)$/ // 每一格是一张图

async function* scan(db: Db, head: string[], tail: string[]): AsyncGenerator<string[]> {
  let cursor = '0'
  do {
    const [next, found] = (await db.call([...head, cursor, ...tail])) as [unknown, string[]]
    yield found
    cursor = String(next)
  } while (cursor !== '0')
}

async function* readOne(db: Db, kind: Kind, key: string): AsyncGenerator<Line> {
  if (kind === 'h') {
    for await (const pairs of scan(db, ['HSCAN', key], ['COUNT', BIG_HASH.test(key) ? '20' : '200'])) if (pairs.length) yield ['h', key, pairs]
    return
  }
  const args = kind === 'z' ? ['ZRANGE', key, '0', '-1', 'WITHSCORES'] : kind === 'S' ? ['SMEMBERS', key] : ['LRANGE', key, '0', '-1']
  const values = (await db.call(args)) as string[]
  if (values.length) yield [kind, key, values]
}

/** 只读，不改任何东西。count 会随着读一直更新。 */
export async function* dump(db: Db, count: { keys: number }, at = new Date()): AsyncGenerator<string> {
  yield JSON.stringify({ format: FORMAT, version: VERSION, at: at.toISOString() }) + '\n'
  for (const [kind, type] of TYPES) {
    // 一个键可能被扫到两次
    const keys = new Set<string>()
    for await (const found of scan(db, ['SCAN'], ['COUNT', '1000', 'TYPE', type])) for (const key of found) if (!skipped(key)) keys.add(key)
    const list = [...keys].sort()
    if (kind === 's') {
      for (let i = 0; i < list.length; i += MANY) {
        const part = list.slice(i, i + MANY)
        const values = (await db.call(['MGET', ...part])) as (string | null)[]
        // 刚好在这时被删掉的就没有值
        for (const [j, value] of values.entries()) {
          if (value === null) continue
          count.keys++
          yield JSON.stringify(['s', part[j], value]) + '\n'
        }
      }
      continue
    }
    for (const key of list) {
      let any = false
      for await (const line of readOne(db, kind, key)) {
        any = true
        yield JSON.stringify(line) + '\n'
      }
      if (any) count.keys++
    }
  }
  yield JSON.stringify({ end: true, keys: count.keys }) + '\n'
}

export const pack = (lines: AsyncIterable<string>): AsyncIterable<Buffer> => {
  const zip = createGzip()
  const from = Readable.from(lines)
  // 读数据库出错时，让等着压缩结果的那边也收到同一个错
  from.on('error', (error) => zip.destroy(error))
  return from.pipe(zip)
}

export interface Opened {
  at: string
  keys: number
  lines: Line[]
}

/** 整份读完、确认有头有尾才交出来，半份的不给用。 */
export async function unpack(zipped: AsyncIterable<Buffer>): Promise<Opened> {
  const from = Readable.from(zipped)
  const zip = createGunzip()
  from.on('error', (error) => zip.destroy(error))
  const parts: Buffer[] = []
  for await (const part of from.pipe(zip)) parts.push(part as Buffer)
  const all = Buffer.concat(parts)
  const rows: unknown[] = []
  // 一行一行转，整份变成一个字符串可能超过上限
  for (let at = 0; at < all.length; ) {
    const end = all.indexOf(10, at)
    if (end < 0) break
    rows.push(JSON.parse(all.toString('utf8', at, end)))
    at = end + 1
  }
  const head = rows.shift() as { format?: string; version?: number; at?: string } | undefined
  const tail = rows.pop() as { end?: boolean; keys?: number } | undefined
  if (head?.format !== FORMAT || !head.at) throw new Error('这不是网站的备份。')
  if (head.version !== VERSION) throw new Error(`这份备份是第 ${head.version} 版的，这个脚本只认第 ${VERSION} 版。`)
  if (!tail?.end) throw new Error('这份备份不完整，换前一天的试试。')
  const lines = rows as Line[]
  if (new Set(lines.map((l) => l[1])).size !== tail.keys) throw new Error('这份备份里的数目对不上，换前一天的试试。')
  return { at: head.at, keys: tail.keys, lines }
}

/**
 * 写回数据库。默认只补没有的：已经在的键、字段和成员都不动。
 * overwrite：备份里有的键整个换成备份里的样子；备份里没有的键仍然不动。
 */
export async function restore(db: Db, lines: Line[], overwrite = false): Promise<number> {
  const seen = new Set<string>()
  let jobs: Promise<unknown>[] = []
  let size = 0
  const send = async (args: string[]) => {
    jobs.push(db.call(args))
    size += args.reduce((n, a) => n + a.length, 0)
    if (jobs.length >= 200 || size > 4_000_000) {
      await Promise.all(jobs)
      jobs = []
      size = 0
    }
  }
  for (const [kind, key, value] of lines) {
    const first = !seen.has(key)
    seen.add(key)
    if (overwrite && first && kind !== 's') await send(['DEL', key])
    if (kind === 's') {
      const ttl = expires(key)
      await send(['SET', key, value as string, ...(overwrite ? [] : ['NX']), ...(ttl ? ['EX', String(ttl)] : [])])
      for (const link of rowLinks(key, value as string)) await send(['SADD', link.key, link.id])
      continue
    }
    const list = value as string[]
    if (kind === 'h') {
      if (overwrite) await send(['HSET', key, ...list])
      else for (let i = 0; i < list.length; i += 2) await send(['HSETNX', key, list[i], list[i + 1]])
    } else if (kind === 'z') {
      const pairs: string[] = []
      for (let i = 0; i < list.length; i += 2) pairs.push(list[i + 1], list[i])
      await send(['ZADD', key, ...(overwrite ? [] : ['NX']), ...pairs])
    } else if (kind === 'S') await send(['SADD', key, ...list])
    else if (overwrite || !(await db.call(['EXISTS', key]))) await send(['RPUSH', key, ...list])
  }
  await Promise.all(jobs)
  return seen.size
}
