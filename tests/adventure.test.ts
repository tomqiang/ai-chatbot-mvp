import test from 'node:test'
import assert from 'node:assert/strict'
import { journey, localTime } from '../features/adventure/journey'
import { Settings, type Goal, type Entry, type EntryBody } from '../features/workout/lib/schema'
import { normalizeChapter, parseStory, storyRequest } from '../features/adventure/story'
import { isDiaryPhoto, maxPhotoChars } from '../features/adventure/photo'
import { GET } from '../app/api/cron/adventure/route'

const settings = Settings.parse({ weightUnit: 'kg', distanceUnit: 'm', exercises: [] })
const base = { id: 'a', createdAt: '2026-01-01T00:00:00Z', achievedAt: '2026-12-14' }
const row = (date: string, e: EntryBody): Entry => ({
  ...e,
  date: '2026-12-' + date,
  id: date,
  source: 'text',
  createdAt: base.createdAt,
  raw: 'private',
  note: 'private',
  photo: { url: 'private', pathname: 'private' },
})
const climb = (date: string, sent: boolean | null) =>
  row(date, { sport: 'climb', climb: { problems: [{ grade: 'V5', attempts: 4, sent, angle: null }] } })
const goal: Goal = { ...base, kind: 'climb', grade: 'V5' }
const book = (entries: Entry[], goals: Goal[] = [goal]) => journey(entries, goals, settings, '2026-12-22', 'UTC')

test('local cutoff respects calendar date, DST and fractional time zones', () => {
  assert.equal(localTime(new Date('2026-07-02T04:59Z'), 'America/Los_Angeles').due, '2026-06-30')
  assert.equal(localTime(new Date('2026-07-02T05:00Z'), 'America/Los_Angeles').due, '2026-07-01')
  assert.equal(localTime(new Date('2026-12-02T06:00Z'), 'America/Los_Angeles').due, '2026-12-01')
  assert.equal(localTime(new Date('2026-12-01T16:15Z'), 'Asia/Kathmandu').due, '2026-12-01')
  assert.equal(localTime(new Date('2026-12-01T17:00Z'), 'Asia/Shanghai').today, '2026-12-02')
})

test('rest days, retries and future rows earn nothing, raw data stays out of the book', () => {
  assert.equal(book([]).days.length, 0)
  const result = book([climb('14', false), climb('14', null), climb('23', true)])
  assert.equal(result.xp, 20)
  assert.equal(result.stats.climb, 1)
  assert.deepEqual(result.days[0].wins, [])
  assert.doesNotMatch(JSON.stringify(result), /private/)
})

test('first actual send wins, independently of the cached achievement date', () => {
  const rows = [climb('14', false), climb('15', null), climb('16', true), climb('17', true)]
  assert.deepEqual(
    book(rows).days.map((d) => d.wins.length),
    [0, 0, 1, 0]
  )
  // 创建前达标不算，但创建后再次达标要算（不能被创建前那次吞掉）。
  assert.deepEqual(
    book(rows, [{ ...goal, createdAt: '2026-12-18T00:00Z' }]).days.flatMap((d) => d.wins),
    []
  )
  assert.equal(
    book(rows, [{ ...goal, createdAt: '2026-12-17T00:00Z' }]).days.flatMap((d) => d.wins).length,
    1
  )
})

test('weekly count resets on Monday, gym respects both reps and converted weight', () => {
  const gym = (date: string, reps: number) =>
    row(date, { sport: 'gym', gym: { exercise: '卧推', weightUnit: 'lb', sets: [{ weight: 111, reps }] } })
  const result = book(
    [gym('19', 4), climb('19', false), gym('20', 5), gym('21', 6), gym('22', 6)],
    [
      { ...base, kind: 'days', days: 2 },
      { ...base, kind: 'gym', weight: 50, unit: 'kg', reps: 5, exercise: '卧推' },
    ]
  )
  assert.deepEqual(
    result.days.map((d) => d.wins.length),
    [0, 2, 0, 1]
  )
  assert.equal(result.xp, 100)
})

test('carry requires five actual matching shots and never repeats a victory', () => {
  const golf = (date: string, n: number, carry: number) =>
    row(date, {
      sport: 'golf',
      golf: {
        mode: 'range',
        club: '1号木',
        distanceUnit: 'yd',
        shots: Array(n).fill({ carry, ballSpeed: null, total: null, launch: null, offline: null, spin: null }),
      },
    })
  const result = book(
    [golf('13', 4, 220), golf('14', 1, 220), golf('15', 6, 110), golf('16', 40, 240)],
    [{ ...base, kind: 'carry', club: '1号木', distance: 200, unit: 'm' }]
  )
  assert.deepEqual(
    result.days.map((d) => d.wins.length),
    [0, 1, 0, 0]
  )
})

test('cron refuses absent configuration, missing and incorrect credentials', async () => {
  const original = process.env.CRON_SECRET
  const req = (authorization: string) => new Request('https://example.com', { headers: { authorization } })
  try {
    delete process.env.CRON_SECRET
    assert.equal((await GET(req('Bearer undefined'))).status, 401)
    process.env.CRON_SECRET = 'local'
    for (const auth of ['', 'Bearer abcde']) assert.equal((await GET(req(auth))).status, 401)
  } finally {
    if (original === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = original
  }
})

test('saved chapters with mixed literal and real line breaks read as paragraphs', () => {
  const saved = '地图的声音。\\n\\n“一二，你看！”\\r\\n布布举起灯。\r\n一二摊开地图。\\\\n走吧！'
  const text = normalizeChapter(saved)
  assert.deepEqual(text.split(/\n+/), ['地图的声音。', '“一二，你看！”', '布布举起灯。', '一二摊开地图。', '走吧！'])
  assert.equal(normalizeChapter(text), text)
})

test('new chapters store actual paragraph breaks after JSON decoding', () => {
  const paragraphs = ['布布提着星灯。'.repeat(10), '一二展开地图。'.repeat(10)]
  for (const separator of ['\n\n', '\\n\\n']) {
    const response = JSON.stringify({
      title: '星星的光辉',
      chapter: paragraphs.join(separator),
      next_story_state_summary: '他们出发了。',
      victories: [],
    })
    assert.equal(parseStory(response, []).chapter, paragraphs.join('\n\n'))
  }
})

test('a missing or invented victory is never saved as a valid chapter', () => {
  const response = JSON.stringify({
    title: '星灯',
    next_story_state_summary: '星灯亮了。',
    chapter: '布布和一二'.repeat(30),
    victories: ['岩壁守卫'],
  })
  assert.throws(() => parseStory(response, []))
  assert.throws(() => parseStory(response.replace('["岩壁守卫"]', '[]'), ['岩壁守卫']))
  assert.throws(() => parseStory('{}', []))
  assert.equal(parseStory(response, ['岩壁守卫']).title, '星灯')
})

test('private daily notes create rest-day pages but never training or wins', () => {
  const days = journey([climb('15', false), climb('16', true)], [goal], settings, '2026-12-22', 'UTC', {
    '2026-12-14': '我们去看了电影',
    '2026-12-15': '散步',
    '2026-12-16': '庆祝',
    '2026-12-25': 'future',
  })
  assert.equal(days.days.length, 3)
  const [rest, mixed, win] = days.days
  assert.equal(rest.xp, 0)
  assert.equal(days.xp, 40)
  assert.deepEqual(rest.wins, [])
  const note = storyRequest(rest, ['secret'])
  assert.match(note.system, /日常日记/)
  assert.match(note.prompt, /我们去看了电影/)
  assert.doesNotMatch(note.prompt, /secret|散步|future/)
  assert.match(storyRequest(mixed, []).system, /日常日记/)
  assert.match(storyRequest(win, []).system, /Boss/)
  assert.match(storyRequest(win, []).prompt, /庆祝/)
  assert.equal(win.wins.length, 1)
  assert.equal(JSON.stringify(book([climb('15', false)]).days[0]).includes('moment'), false)
})

test('one photo can create a daily page, but only workout evidence grants XP and victories', () => {
  const date = '2026-12-14'
  const trip = journey(
    [climb('16', true)],
    [goal],
    settings,
    '2026-12-22',
    'UTC',
    { '2026-12-15': '一起去打高尔夫', '2026-12-16': '今天完攀了' },
    { [date]: 'a', '2026-12-15': 'b', '2026-12-16': 'c', '2026-12-25': 'future' }
  )
  assert.deepEqual(
    trip.days.map((d) => [d.photoId, d.xp, d.wins.length]),
    [
      ['a', 0, 0],
      ['b', 0, 0],
      ['c', 20, 1],
    ]
  )
  assert.equal(trip.stats.golf, 0)
  assert.equal(trip.days[0].moment, undefined)
  assert.match(storyRequest(trip.days[0], []).system, /日常日记/)
  assert.match(storyRequest(trip.days[1], []).prompt, /一起去打高尔夫/)
  assert.match(storyRequest(trip.days[2], []).system, /Boss/)
  assert.equal('photoId' in book([climb('16', true)]).days[0], false)
})

test('photo intake refuses external URLs, non-JPEG, truncated and oversized uploads', () => {
  for (const input of [
    'https://example.com/golf.jpg',
    'data:image/svg+xml;base64,abcd',
    'data:image/jpeg;base64,abcd',
    'data:image/jpeg;base64,/9j/' + 'A'.repeat(200),
    'data:image/jpeg;base64,/9j/' + 'A'.repeat(maxPhotoChars) + '/9k=',
  ])
    assert.equal(isDiaryPhoto(input), false)
})
