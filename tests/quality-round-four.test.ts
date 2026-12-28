import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_READING, parseReading, placeIn, readHash } from '../features/story/lib/reading'
import { excerpt, monthCells, monthsWith, searchDays, shiftMonth, type DayRow } from '../features/adventure/find'
import { LIMITS, START, STEPS, changedLines, parsePage, push, redo, toHtml, undo, type History } from '../features/website-lab/lib/page'
import { parsePast, parsePlan } from '../features/decider/lib/memory'
import { MAX_PREVIEW, alreadyHere, pick, previewable, topTags, type Asset } from '../features/blender/lib/library'
import { loadModel } from '../features/blender/lib/preview'
import { cue } from '../features/interrogation/lib/sounds'
import { newGame } from '../features/interrogation/lib/engine'
import { door, movable, zones } from '../features/cottage/placement'
import { APPS } from '../shared/apps'

test('故事书阅读页：坏设置用默认，读到哪了认得出来', () => {
  assert.deepEqual(parseReading(null), DEFAULT_READING)
  assert.deepEqual(parseReading({ size: 99, line: 0, paper: 'constructor' }), { ...DEFAULT_READING, line: 0 })
  assert.deepEqual(placeIn([1, 2, 3], { day: 2, part: 4 }), { day: 2, part: 4 })
  assert.deepEqual(placeIn([1, 2], { day: 9, part: 4 }), { day: 1, part: 0 })
  assert.deepEqual(placeIn([], undefined), { day: 0, part: 0 })
  assert.deepEqual(['#read', '#read-12', '#reading', ''].map(readHash), [0, 12, null, null])
})

test('日记：月历的格子和搜索', () => {
  const cells = monthCells('2024-02')
  assert.equal(cells.length % 7, 0)
  assert.equal(cells.filter(Boolean).length, 29)
  assert.equal(cells.indexOf('2024-02-01'), 3) // 星期四
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  const days = [
    { date: '2025-12-20', title: '第一场雪', moment: '堆了雪人' },
    { date: '2026-01-05', title: '', moment: '去看海' },
  ] as unknown as DayRow[]
  assert.deepEqual(monthsWith(days, '2026-03-01'), ['2025-12', '2026-01', '2026-03'])
  const found = (q: string) => searchDays(days, q).map((d) => d.date)
  assert.deepEqual(found('雪'), ['2025-12-20'])
  assert.deepEqual(found('12月20日'), ['2025-12-20'])
  assert.deepEqual(found('2026年1月'), ['2026-01-05'])
  assert.deepEqual(found('1月'), ['2026-01-05']) // 不会连 11 月、12-01 一起搜出来
  assert.deepEqual(found('  '), [])
  assert.match(excerpt('一'.repeat(40) + '雪' + '二'.repeat(40), '雪'), /^….*雪.*…$/)
})

test('网站实验室：打进去的字不会变成代码，撤销一步是一步', () => {
  const html = toHtml({ ...START, headline: '<img src=x onerror=alert(1)>', name: '"</title><script>' })
  assert.ok(!html.includes('<img') && !html.includes('<script'))
  const longer = parsePage({ intro: '长'.repeat(999), palette: '__proto__', round: 900 })!
  assert.equal(longer.intro.length, LIMITS.intro)
  assert.equal(longer.palette, START.palette)
  assert.equal(longer.round, START.round)
  assert.equal(parsePage('x'), null)
  let h: History = { past: [], now: START, next: [] }
  h = push(h, { ...START, headline: '你' })
  h = push(h, { ...START, headline: '你好' }, true)
  h = push(h, { ...START, headline: '你好', center: true })
  assert.equal(undo(h).now.center, false)
  assert.equal(undo(undo(h)).now.headline, START.headline)
  assert.deepEqual(redo(undo(h)).now, h.now)
  assert.equal(changedLines(toHtml(START), toHtml({ ...START, center: true })).length, 1)
  assert.ok(STEPS.every((s) => !s.done(START, { phone: false, code: false })))
})

test('转盘：记下的方案和结果坏了也不碍事', () => {
  assert.equal(parsePlan(null), null)
  assert.deepEqual(parsePlan({ title: '吃什么', bias: 900 }), { title: '吃什么', yierPlan: '', bubuPlan: '', bias: 50, bestOf3: false, allowDiscuss: true })
  const good = { at: 1, title: '吃什么', outcome: 'yier', plan: '火锅' }
  assert.deepEqual(parsePast([good, { at: 1, outcome: 'toString' }, null, 3]), [good])
  assert.equal(parsePast(Array(20).fill(good)).length, 8)
})

const asset = (id: string, tags: string[], files: [string, number][]): Asset =>
  ({ id, name: id, type: 'model', tags, note: '', fav: false, createdAt: id, files: files.map(([name, size], i) => ({ id: String(i), name, size })) }) as unknown as Asset

test('素材库：标签、重复提醒、哪些能转着看', () => {
  const list = [asset('a', ['木头', '室外'], [['chair.glb', 10]]), asset('b', ['木头'], [['wall.blend', 10]]), asset('c', [], [['big.fbx', MAX_PREVIEW + 1]])]
  assert.deepEqual(topTags(list), ['木头', '室外'])
  assert.deepEqual(pick(list, 'all', '', 'new', '木头').map((a) => a.id), ['b', 'a'])
  assert.deepEqual(alreadyHere(list, [{ name: 'chair.glb', size: 10 }]).map((a) => a.id), ['a'])
  assert.deepEqual(alreadyHere(list, [{ name: 'chair.glb', size: 11 }]), [])
  assert.deepEqual(list.map((a) => previewable(a)?.name), ['chair.glb', undefined, undefined]) // .blend 读不了，太大的不读
})

test('素材库：模型文件里写的外面网址不会被打开', async () => {
  const T = await import('three')
  const real = globalThis.fetch
  const g = globalThis as unknown as Record<string, unknown>
  g.ProgressEvent ??= class extends Event {} // node 里没有，three 读文件要用
  const asked: string[] = []
  globalThis.fetch = (async (input: Request | string) => {
    asked.push(typeof input === 'string' ? input : input.url)
    return new Response(new Uint8Array(36))
  }) as typeof fetch
  try {
    const gltf = {
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [0, 0, 0] }],
      bufferViews: [{ buffer: 0, byteLength: 36 }],
      buffers: [{ uri: 'https://example.com/track.bin', byteLength: 36 }],
    }
    await loadModel(T, new File([JSON.stringify(gltf)], 'x.gltf'))
  } finally {
    globalThis.fetch = real
  }
  assert.ok(asked.length > 0)
  assert.ok(asked.every((url) => url.startsWith('data:')), asked.join())
})

test('审讯室：一次只响一个最要紧的', () => {
  const a = newGame()
  const b = { ...a, turn: 1, stress: a.stress + 1 }
  assert.equal(cue(a, b), 'answer')
  assert.equal(cue(a, { ...b, stress: a.stress + 20 }), 'stress')
  assert.equal(cue(a, { ...b, stress: a.stress + 20, unlocked: ['x' as never] }), 'clue')
  assert.equal(cue(a, { ...b, status: 'confession' }), 'won')
  assert.equal(cue(a, { ...b, status: 'failed' }), 'lost')
  assert.equal(cue(b, a), null) // 重新开始
  assert.equal(cue(a, { ...a, memo: [{} as never] }), null)
})

test('小屋：点家具去的都是已有的 app', () => {
  const known = new Set(APPS.map((a) => a.href))
  const ways = zones.flatMap((z) => movable.flatMap((m) => door(z, m) ?? []))
  assert.equal(new Set(ways.map((w) => w.href)).size, 4)
  for (const way of ways) assert.ok(known.has(way.href), way.href)
})
