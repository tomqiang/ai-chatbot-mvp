import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto'
import { decrypt, encrypt } from '../features/backup/age'
import { B2Error, FILE, upload } from '../features/backup/b2'
import { dump, pack, restore, rowLinks, skipped, unpack, type Db } from '../features/backup/dump'
import { privateText, publicText, readPrivate, readPublic } from '../features/backup/key'
import { runBackup, backupNotice, dbOf } from '../features/backup/run'
import { NAMES, notice } from '../features/backup/status'
import { redis } from '../features/workout/lib/storage'
import { GET } from '../app/api/cron/backup/route'

const makeKey = () => {
  const pair = generateKeyPairSync('x25519')
  return {
    open: new Uint8Array(pair.privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32)),
    lock: new Uint8Array(pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)),
  }
}
async function* chunks(...parts: Uint8Array[]) {
  yield* parts
}
const all = async (source: AsyncIterable<Buffer>) => {
  const parts: Buffer[] = []
  for await (const part of source) parts.push(part)
  return Buffer.concat(parts)
}

// 只会备份用到的那几个命令的小数据库。真的 Redis 在最后一条测。
type Value = string | Map<string, string> | Set<string> | string[]
function tiny(start: Record<string, Value> = {}) {
  const data = new Map<string, Value>(Object.entries(start))
  const ttl = new Map<string, number>()
  const type = (v: Value) => (typeof v === 'string' ? 'string' : v instanceof Set ? 'set' : Array.isArray(v) ? 'list' : 'hash')
  const db: Db = {
    async call([name, key, ...rest]) {
      if (name === 'SCAN') return ['0', [...data].filter(([, v]) => type(v) === rest[rest.length - 1]).map(([k]) => k)]
      if (name === 'MGET') return [key, ...rest].map((k) => data.get(k) ?? null)
      const now = data.get(key)
      if (name === 'HSCAN') return ['0', [...(now as Map<string, string>)].flat()]
      if (name === 'SMEMBERS') return [...(now as Set<string>)]
      if (name === 'LRANGE') return now
      if (name === 'EXISTS') return now ? 1 : 0
      if (name === 'DEL') return data.delete(key)
      if (name === 'SET') {
        if (rest.includes('NX') && now !== undefined) return null
        data.set(key, rest[0])
        if (rest.includes('EX')) ttl.set(key, Number(rest[rest.indexOf('EX') + 1]))
        return 'OK'
      }
      if (name === 'HSET' || name === 'HSETNX') {
        const hash = (now as Map<string, string>) ?? new Map()
        for (let i = 0; i < rest.length; i += 2) if (name === 'HSET' || !hash.has(rest[i])) hash.set(rest[i], rest[i + 1])
        return data.set(key, hash)
      }
      if (name === 'SADD') return data.set(key, new Set([...((now as Set<string>) ?? []), ...rest]))
      if (name === 'RPUSH') return data.set(key, [...((now as string[]) ?? []), ...rest])
      throw new Error(name)
    },
  }
  return { db, data, ttl }
}

const OWNER = 'a'.repeat(32)
const sample = (): Record<string, Value> => ({
  'wk:tom:entry:1': '{"note":"卧推 🏋️\\n第二行"}',
  'wk:tom:summary:2026-W52': '{"text":"好"}',
  [`watch:${OWNER}:session:s1`]: JSON.stringify({ rows: ['r1', 'r2'], detail: 'x'.repeat(3000) }),
  [`watch:${OWNER}:row:r1`]: new Set(['s1']),
  [`watch:access:abc`]: 'secret-token',
  'ski:tom:log': new Map([['2026-12-28', '{}'], ['2026-12-29', '{"runs":5}']]),
  'stories:index': ['a', 'b', 'a'],
  'online:room': '{}',
})
const backupOf = async (db: Db) => unpack(pack(dump(db, { keys: 0 })))

test('钥匙：写成文字再读回来，抄错一个字就不认', () => {
  const { open, lock } = makeKey()
  assert.match(publicText(lock), /^age1[a-z0-9]{58}$/)
  assert.match(privateText(open), /^AGE-SECRET-KEY-1[A-Z0-9]{58}$/)
  assert.deepEqual(readPublic(` ${publicText(lock)}\n`), lock)
  assert.deepEqual(readPrivate(privateText(open)), open)
  const text = publicText(lock)
  assert.equal(readPublic(text.slice(0, 20) + (text[20] === 'q' ? 'p' : 'q') + text.slice(21)), null)
  assert.equal(readPublic(privateText(open)), null)
  assert.equal(readPrivate(publicText(lock)), null)
})

test('加密：各种长度都能原样打开，换一把钥匙、少一截、改一个字节都打不开', async () => {
  const { open, lock } = makeKey()
  for (const size of [0, 1, 65535, 65536, 65537, 131072, 200_001]) {
    const plain = randomBytes(size)
    const file = await all(encrypt(chunks(plain.subarray(0, size >> 1), plain.subarray(size >> 1)), lock))
    assert.ok((await all(decrypt(file, open))).equals(plain), String(size))
  }
  const plain = randomBytes(150_000)
  const file = await all(encrypt(chunks(plain), lock))
  assert.equal(file.includes(plain.subarray(0, 32)), false)
  await assert.rejects(all(decrypt(file, makeKey().open)), /打不开/)
  await assert.rejects(all(decrypt(file.subarray(0, file.length - 40), open)))
  // 正好在两块之间断掉
  const head = file.length - 150_000 - 3 * 16
  await assert.rejects(all(decrypt(file.subarray(0, head + 65_552), open)))
  const broken = Buffer.from(file)
  broken[broken.length - 1000] ^= 1
  await assert.rejects(all(decrypt(broken, open)))
  await assert.rejects(all(decrypt(Buffer.from('hello'), open)))
})

test('备份范围：登录凭证、临时房间和计数不带走，其余默认都带', () => {
  for (const key of ['watch:access:a', 'watch:refresh:a', 'watch:code:a', 'watch:web:a', `watch:${OWNER}:row:r`, `watch:${OWNER}:brief:1`, 'online:x', 'cottage:invite:1', 'ai:calls:u:1', 'overview:open:u:1', `climb:${OWNER}:lock`, 'backup:status']) assert.equal(skipped(key), true, key)
  for (const key of ['wk:tom:entry:1', `watch:${OWNER}:session:s`, `golf:${OWNER}:photos`, 'stories:index', 'cottage:room:1', '以后的新app:tom']) assert.equal(skipped(key), false, key)
  assert.deepEqual(rowLinks(`watch:${OWNER}:session:s`, '坏的'), [])
})

test('恢复：空数据库里和原来一样；默认只补缺的，overwrite 才换掉', async () => {
  const from = tiny(sample())
  const { lines, keys } = await backupOf(from.db)
  assert.equal(keys, 5)

  const empty = tiny()
  assert.equal(await restore(empty.db, lines), 5)
  const want = sample()
  delete want['watch:access:abc']
  delete want['online:room']
  want[`watch:${OWNER}:row:r2`] = new Set(['s1'])
  assert.deepEqual(new Map([...empty.data].sort()), new Map(Object.entries(want).sort()))
  assert.deepEqual([...empty.ttl], [['wk:tom:summary:2026-W52', 400 * 86_400]])

  const live = () => tiny({ 'wk:tom:entry:1': '新改的', 'ski:tom:log': new Map([['2026-12-29', '新的'], ['2026-12-30', '{}']]), 'stories:index': ['z'], 'new:key': '1' })
  const fill = live()
  await restore(fill.db, lines)
  assert.equal(fill.data.get('wk:tom:entry:1'), '新改的')
  assert.deepEqual(fill.data.get('stories:index'), ['z'])
  assert.deepEqual(fill.data.get('ski:tom:log'), new Map([['2026-12-29', '新的'], ['2026-12-30', '{}'], ['2026-12-28', '{}']]))

  const swap = live()
  await restore(swap.db, lines, true)
  assert.equal(swap.data.get('wk:tom:entry:1'), want['wk:tom:entry:1'])
  assert.deepEqual(swap.data.get('stories:index'), ['a', 'b', 'a'])
  assert.deepEqual(swap.data.get('ski:tom:log'), want['ski:tom:log'])
  assert.equal(swap.data.get('new:key'), '1')
})

test('没读完的备份不交出来，读数据库出错会传出来', async () => {
  const lines: string[] = []
  for await (const line of dump(tiny(sample()).db, { keys: 0 })) lines.push(line)
  async function* part(n: number) {
    yield* lines.slice(0, n)
  }
  await assert.rejects(unpack(pack(part(lines.length - 1))), /不完整/)
  async function* gap() {
    yield* lines.slice(0, 2)
    yield* lines.slice(3)
  }
  await assert.rejects(unpack(pack(gap())), /对不上/)
  const bad: Db = { call: async ([name, ...rest]) => (name === 'MGET' ? Promise.reject(new Error('断了')) : tiny(sample()).db.call([name, ...rest])) }
  await assert.rejects(backupOf(bad), /断了/)
})

// 假的 Backblaze
function fake(over: { signIn?: number[]; upload?: number[]; buckets?: unknown[]; can?: string[]; code?: string; sha?: string } = {}) {
  const calls: string[] = []
  const signIn = [...(over.signIn ?? [])]
  const send = [...(over.upload ?? [])]
  let file: Buffer | undefined
  const go = (async (url: string, init: RequestInit = {}) => {
    const headers = init.headers as Record<string, string>
    const say = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
    if (url.endsWith('b2_authorize_account')) {
      calls.push('signIn')
      assert.equal(headers.Authorization, 'Basic ' + Buffer.from('id:secret').toString('base64'))
      const status = signIn.shift() ?? 200
      return say(status, status === 200 ? { authorizationToken: 't', apiInfo: { storageApi: { apiUrl: 'https://api.test', allowed: { buckets: over.buckets ?? [{ id: 'b1', name: 'x' }], capabilities: over.can ?? ['writeFiles'] } } } } : {})
    }
    if (url === 'https://api.test/b2api/v4/b2_get_upload_url?bucketId=b1') {
      calls.push('where')
      return say(200, { uploadUrl: 'https://up.test/1', authorizationToken: 'u' })
    }
    assert.equal(url, 'https://up.test/1')
    calls.push('send')
    const status = send.shift() ?? 200
    if (status !== 200) return say(status, { code: over.code ?? 'x', message: '原文 secret' })
    file = Buffer.from(init.body as Uint8Array)
    assert.equal(headers['X-Bz-File-Name'], FILE)
    const sha = createHash('sha1').update(file).digest('hex')
    assert.equal(headers['X-Bz-Content-Sha1'], sha)
    return say(200, { contentSha1: over.sha ?? sha, contentLength: file.length })
  }) as unknown as typeof fetch
  return { go, calls, file: () => file }
}
const key = { id: 'id', secret: 'secret' }

test('上传：忙的时候换地址再试，配置不对就直接说清楚', async () => {
  const body = randomBytes(5000)
  const good = fake({ upload: [503, 401], signIn: [500] })
  await upload(body, key, good.go, 0)
  assert.ok(good.file()?.equals(body))
  assert.deepEqual(good.calls, ['signIn', 'signIn', 'where', 'send', 'signIn', 'where', 'send', 'signIn', 'where', 'send'])

  const cases: [Parameters<typeof fake>[0], RegExp, number][] = [
    [{ signIn: [401] }, /不认/, 1],
    [{ buckets: [] }, /限定在一个存储桶/, 1],
    [{ can: ['readFiles'] }, /没有写的权限/, 1],
    [{ upload: [403], code: 'storage_cap_exceeded' }, /满了/, 3],
    [{ upload: [400] }, /没能传到/, 3],
    [{ upload: [500, 500, 500, 500] }, /没能传到/, 12],
    [{ sha: 'none' }, /对不上/, 12],
  ]
  for (const [over, message, count] of cases) {
    const site = fake(over)
    await assert.rejects(upload(body, key, site.go, 0), (error) => error instanceof B2Error && message.test(error.message) && !error.message.includes('secret'))
    assert.equal(site.calls.length, count, String(message))
  }
  await assert.rejects(upload(body, key, (async () => Promise.reject(new TypeError('fetch failed'))) as typeof fetch, 0), /连不上/)
})

test('应用总览上的那句话', () => {
  const now = new Date('2026-12-30T17:00:00Z')
  const ok = { at: '2026-12-30T11:20:00Z', bytes: 420_000, keys: 100 }
  assert.equal(notice([...NAMES], null, now), null)
  assert.match(notice(['BACKUP_B2_KEY'], null, now)!.text, /还差 BACKUP_B2_KEY。/)
  assert.equal(notice([], null, now)!.bad, false)
  assert.deepEqual(notice([], { ok }, now), { bad: false, text: '自动备份正常，上次成功是 12月30日 03:20，420 KB。' })
  assert.equal(notice([], { ok }, new Date('2026-12-31T22:00:00Z'))!.bad, false)
  assert.match(notice([], { ok }, new Date('2027-01-01T00:00:00Z'))!.text, /停了/)
  assert.match(notice([], { ok, fail: { at: ok.at, why: 'Backblaze 的免费空间满了' } }, now)!.text, /没成功：Backblaze 的免费空间满了。上次成功是/)
  assert.match(notice([], { fail: { at: ok.at, why: 'x' } }, now)!.text, /还没有成功过/)
  const shrunk = notice([], { ok, shrunk: { from: 100, to: 20, at: ok.at } }, now)!
  assert.equal(shrunk.bad, true)
  assert.match(shrunk.text, /100 项变成 20 项/)
})

test('没设置时：定时任务要口令，备份什么都不碰，总览什么都不说', async () => {
  const before = { ...process.env }
  try {
    for (const name of [...NAMES, 'REDIS_URL', 'CRON_SECRET']) delete process.env[name]
    const ask = (auth?: string) => GET(new Request('https://site.test/api/cron/backup', { headers: auth ? { authorization: auth } : {} }))
    assert.equal((await ask('Bearer ')).status, 401)
    process.env.CRON_SECRET = 'cron'
    assert.equal((await ask()).status, 401)
    assert.equal((await ask('Bearer nope')).status, 401)
    // 没有 REDIS_URL，要是碰了数据库就会报错
    const response = await ask('Bearer cron')
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { result: 'off' })
    assert.equal(await backupNotice(), null)
  } finally {
    for (const name of Object.keys(process.env)) if (!(name in before)) delete process.env[name]
    Object.assign(process.env, before)
  }
})

// 要一个空的本机 Redis：
//   redis-server --port 16482 --save '' &
//   BACKUP_TEST_REDIS=local REDIS_URL=redis://127.0.0.1:16482/14 npx tsx --test tests/backup.test.ts
test('真的 Redis：整晚走一遍，再完整恢复', { skip: process.env.BACKUP_TEST_REDIS !== 'local' }, async () => {
  assert.equal(process.env.REDIS_URL, 'redis://127.0.0.1:16482/14')
  const client = await redis()
  const db = dbOf(client)
  const { open, lock } = makeKey()
  try {
    assert.equal(await client.dbSize(), 0)
    const many = Array.from({ length: 2500 }, (_, i) => [`e${i}`, `值${i}`])
    for (const [k, v] of many) client.set(`wk:tom:entry:${k}`, v).catch(() => {})
    await client.hSet(`golf:${OWNER}:photos`, Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`p${i}`, randomBytes(30_000).toString('base64')])))
    await client.zAdd('wk:tom:entries', many.map(([k], i) => ({ value: k, score: 1.7e12 + i + 0.5 })))
    await client.rPush('stories:index', ['a', 'b', 'a'])
    await client.sAdd('some:set', ['x', '中文'])
    await client.hSet('climb:x:lines', { a: '', b: '\n"\\' })
    await client.set(`watch:${OWNER}:session:s1`, JSON.stringify({ rows: ['r1'] }))
    await client.sAdd(`watch:${OWNER}:row:r1`, 's1')
    await client.set('watch:access:zzz', 'token')
    await client.set('watch:web:zzz', 'fake-web-session')
    // 每个键的样子：类型加内容（顺序无关的先排好）
    const look = async () => {
      const seen: Record<string, unknown> = {}
      for await (const k of client.scanIterator()) {
        if (k.startsWith('backup:')) continue
        const t = await client.type(k)
        seen[k] = t === 'string' ? await client.get(k) : t === 'hash' ? { ...(await client.hGetAll(k)) } : t === 'set' ? (await client.sMembers(k)).sort() : t === 'list' ? await client.lRange(k, 0, -1) : await client.zRangeWithScores(k, 0, -1)
      }
      return seen
    }
    const before = await look()
    delete before['watch:access:zzz']
    delete before['watch:web:zzz']

    Object.assign(process.env, { BACKUP_PUBLIC_KEY: publicText(lock), BACKUP_B2_KEY_ID: 'id' })
    const site = fake()
    const go = (file: Buffer, k: typeof key) => upload(file, k, site.go, 0)
    const night = new Date('2026-12-30T11:20:00Z')
    assert.equal(await runBackup(night, go), 'failed')
    assert.match((await backupNotice(night))!.text, /BACKUP_B2_KEY/)
    process.env.BACKUP_B2_KEY = 'secret'
    assert.equal(await runBackup(night, async () => Promise.reject(new B2Error('Backblaze 的免费空间满了'))), 'failed')
    assert.match((await backupNotice(night))!.text, /满了。还没有成功过/)
    // 同时叫两次，只有一个在做
    assert.deepEqual((await Promise.all([runBackup(night, go), runBackup(night, go)])).sort(), ['busy', 'done'])
    assert.equal(await runBackup(new Date('2026-12-31T07:00:00Z'), go), 'already')
    assert.match((await backupNotice(night))!.text, /^自动备份正常/)
    assert.equal(await client.exists('backup:lock'), 0)

    const file = site.file()!
    if (process.env.BACKUP_TEST_OUT) {
      const { writeFileSync } = await import('node:fs')
      writeFileSync(`${process.env.BACKUP_TEST_OUT}/b.age`, file)
      writeFileSync(`${process.env.BACKUP_TEST_OUT}/key.txt`, privateText(open) + '\n')
    }
    const { lines } = await unpack(decrypt(file, open))
    await client.flushDb()
    await restore(db, lines)
    assert.deepEqual(await look(), before)
    await restore(db, lines, true)
    assert.deepEqual(await look(), before)

    // 第二天少了一大半
    await client.set('backup:status', JSON.stringify({ ok: { at: night.toISOString(), bytes: 1, keys: 9000 } }))
    const next = new Date('2026-12-31T11:20:00Z')
    assert.equal(await runBackup(next, go), 'done')
    assert.match((await backupNotice(next))!.text, /少了一大半/)
  } finally {
    for (const name of NAMES) delete process.env[name]
    await client.flushDb()
    await client.quit()
  }
})
