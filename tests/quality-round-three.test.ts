import test from 'node:test'
import assert from 'node:assert/strict'
import { inflateRawSync } from 'node:zlib'
import { crc32, zip } from '../features/overview/export/zip'
import { buildFiles, csv, csvCell } from '../features/overview/export/build'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { clean, diaryRows, type ExportData } from '../features/overview/export/collect'

async function unpack(parts: AsyncGenerator<Uint8Array>) {
  const chunks: Uint8Array[] = []
  for await (const p of parts) chunks.push(p)
  const all = Buffer.concat(chunks)
  const end = all.length - 22
  assert.equal(all.readUInt32LE(end), 0x06054b50)
  let at = all.readUInt32LE(end + 16)
  return Array.from({ length: all.readUInt16LE(end + 10) }, () => {
    assert.equal(all.readUInt32LE(at), 0x02014b50)
    const method = all.readUInt16LE(at + 10)
    const crc = all.readUInt32LE(at + 16)
    const size = all.readUInt32LE(at + 20)
    const nameLength = all.readUInt16LE(at + 28)
    const local = all.readUInt32LE(at + 42)
    const name = all.subarray(at + 46, at + 46 + nameLength).toString()
    const from = local + 30 + all.readUInt16LE(local + 26)
    const body = all.subarray(from, from + size)
    const data = method === 8 ? inflateRawSync(body) : body
    assert.equal(crc32(data), crc, name)
    at += 46 + nameLength
    return { name, text: data.toString() }
  })
}

test('zip 解得开，中文名字和内容都对', async () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926)
  const files = [{ name: '日记.md', data: '今天'.repeat(500) }, { name: 'a.bin', data: 'x' }, { name: '空.txt', data: '' }]
  assert.deepEqual(await unpack(zip(files)), files.map((f) => ({ name: f.name, text: f.data })))
})

test('表格：公式当成字，逗号引号换行不串格', () => {
  assert.equal(csvCell('=1+1'), "'=1+1")
  assert.equal(csvCell('+1'), "'+1")
  assert.equal(csvCell(-3), '-3')
  assert.equal(csvCell('他说"好",\n走'), '"他说""好"",\n走"')
  assert.equal(csvCell(null), '')
  assert.ok(csv(['日期'], [['x']]).startsWith('\ufeff日期\r\n'))
})

test('照片地址、内部关联不会导出去', () => {
  const out = clean({ a: [{ photo: { url: 'https://x', pathname: 'p' }, note: '好' }], delivery: 1 })
  assert.deepEqual(out, { a: [{ photo: {}, note: '好' }] })
})

test('读不出来的 app 会写明，空的不出空表', () => {
  const data: ExportData = {
    schema: 'bubuqishi-export',
    version: 1,
    exportedAt: '2026-12-27T00:00:00.000Z',
    apps: {
      diary: [{ date: '2026-12-20', moment: '散步', title: '雪', chapter: '走呀走', photo: null }],
      story: [{ id: 's', world: 'middle_earth', createdAt: '', updatedAt: '', summary: '', chapters: [{ day: 1, title: '出发', event: '下雪', text: '他们走了。', createdAt: '' }] }],
    },
    problems: ['golf'],
  }
  const files = buildFiles(data)
  assert.deepEqual(files.map((f) => f.name.split('/')[0]), ['说明.txt', '全部数据.json', '日记.md', '故事书'])
  assert.match(String(files[0].data), /没读出来的：球场日记/)
  assert.match(String(files[2].data), /## 2026-12-20 雪\n\n> 散步\n\n走呀走/)
  assert.match(String(files[3].data), /## 第 1 章 出发/)
  assert.equal(JSON.parse(String(files[1].data)).schema, 'bubuqishi-export')
})

test('导出以照片、文字、章节的日期并集为准，单独的照片也有索引', () => {
  const rows = diaryRows({ '2026-11-10': '文字' }, { '2026-11-10': '{"title":"散步"}' }, { '2026-11-09': 'photo1' })
  assert.deepEqual(rows.map((r) => r.date), ['2026-11-09', '2026-11-10'])
  assert.deepEqual(rows[0], { date: '2026-11-09', moment: '', title: '', chapter: '', photo: '2026-11-09.jpg' })
  const files = buildFiles({ schema: 'bubuqishi-export', version: 1, exportedAt: '', apps: { diary: rows }, problems: [] })
  assert.match(String(files.find((f) => f.name === '日记.md')?.data), /2026-11-09.jpg/)
})

// 在假的浏览器里跑真的 sw.js
function worker(online: { on: boolean }) {
  const stores = new Map<string, Map<string, Response>>()
  const path = (r: Request | string) => new URL(typeof r === 'string' ? r : r.url, 'https://site.test').pathname
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const map = stores.get(name)!
    return {
      match: async (r: Request | string) => map.get(path(r))?.clone(),
      put: async (r: Request | string, v: Response) => void map.set(path(r), v),
      delete: async (r: Request | string) => map.delete(path(r)),
      keys: async () => [...map.keys()],
    }
  }
  const handlers: Record<string, (e: unknown) => void> = {}
  const asked: string[] = []
  const self = {
    location: { origin: 'https://site.test' },
    addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    registration: {},
  }
  const fetch = async (r: Request | string) => {
    asked.push(path(r))
    if (!online.on) throw new TypeError('offline')
    const shell = r === '/apps/climb'
    const html = '<html data-account="' + 'a'.repeat(32) + '"><div data-app="climb"><script src="/_next/static/climb.js"></script><link href="/_next/static/app.css"><img src="/api/climb/photo"></div></html>'
    const res = new Response(shell ? html : '服务器 ' + path(r), { status: path(r) === '/bad' ? 500 : 200, headers: { 'content-type': shell ? 'text/html' : 'text/plain' } })
    Object.defineProperty(res, 'type', { value: 'basic' })
    return res
  }
  const caches = { open, keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) }
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches, fetch, URL, Response, console })
  const fire = async (type: string, extra: object = {}) => {
    const later: Promise<unknown>[] = []
    let answer: Promise<Response> | undefined
    handlers[type]({ waitUntil: (p: Promise<unknown>) => later.push(p), respondWith: (p: Promise<Response>) => (answer = p), ...extra })
    const res = await answer
    await Promise.all(later)
    return res ? await res.text() : null
  }
  const get = (url: string, mode = 'navigate', headers: Record<string, string> = {}, method = 'GET') => {
    const request = new Request('https://site.test' + url, { method, headers })
    Object.defineProperty(request, 'mode', { value: mode })
    return fire('fetch', { request })
  }
  return { fire, get, stores, asked }
}

test('离线：页面先问服务器，没网才给说明页；接口、视频、登录完全不经手', async () => {
  const online = { on: true }
  const sw = worker(online)
  sw.stores.set('site-pages-v0', new Map())
  sw.stores.set('workout-quick-v3', new Map())
  await sw.fire('install')
  await sw.fire('activate')
  assert.deepEqual([...sw.stores.keys()].sort(), ['site-pages-v2', 'workout-quick-v3']) // 只清自己的旧版

  assert.equal(await sw.get('/apps/story'), '服务器 /apps/story')
  // 从首页跳转没有 navigate。其他账号的文档不能写进当前离线缓存。
  await sw.fire('message', { data: { type: 'prepare-climb', owner: 'b'.repeat(32) } })
  assert.ok(!sw.stores.get('site-pages-v2')!.has('/apps/climb'))
  await sw.fire('message', { data: { type: 'prepare-climb', owner: 'a'.repeat(32) } })
  assert.equal(await sw.get('/_next/static/a.js', 'no-cors'), '服务器 /_next/static/a.js')
  for (const [url, mode, headers, method] of [
    ['/api/workout/entries', 'cors'], ['/api/auth/callback/google', 'navigate'], ['/api/adventure/photo?id=1', 'no-cors'],
    ['/swing/a.mp4', 'no-cors', { range: 'bytes=0-1' }], ['/_next/static/a.js', 'no-cors', { range: 'bytes=0-1' }], ['/apps/climb', 'navigate', {}, 'POST'], ['/games/x/index.pck', 'cors'],
  ] as [string, string, Record<string, string>?, string?][]) {
    assert.equal(await sw.get(url, mode, headers, method), null, url)
  }
  online.on = false
  assert.match((await sw.get('/apps/climb'))!, /data-app="climb"/) // 上次存的空壳
  assert.equal(await sw.get('/apps/story'), '服务器 /offline.html')
  assert.equal(await sw.get('/_next/static/a.js', 'no-cors'), '服务器 /_next/static/a.js')
  // 存下来的只有说明页、空壳和脚本
  assert.deepEqual([...sw.stores.get('site-pages-v2')!.keys()], ['/offline.html', '/apps/climb'])
  assert.deepEqual([...sw.stores.get('site-static-v2')!.keys()], ['/_next/static/climb.js', '/_next/static/app.css', '/_next/static/a.js'])
  // 连上网马上又是服务器的
  online.on = true
  const before = sw.asked.length
  await sw.get('/apps/climb')
  assert.equal(sw.asked.length, before + 1)
})

test('健身的离线缓存不会清掉整站的', () => {
  assert.match(readFileSync('public/workout-sw.js', 'utf8'), /name\.startsWith\('workout-quick'\)/)
})
