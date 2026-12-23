import { randomUUID } from 'crypto'
import type { StoryMeta } from './kvStorage'
import { getRedisClient } from './kvStorage'
import { storyKeys } from './scope'

// Stories written before 2026-12-20, when every invited account shared one
// library. They sit outside every personal library. The site cannot know whose
// they are, so a signed-in person has to take them with a button. The first
// account to do so gets them. They are copied: the originals stay where they are.
const INDEX = 'stories:index'
const OWNER = 'stories:taken-by'
const DONE = 'stories:taken-done'
const LOCK = 'stories:taken-lock'
const oldMeta = (id: string) => `story:meta:${id}`
const oldState = (id: string) => `story:state:${id}`
const oldDays = (id: string) => `story:index:${id}`
const oldEntry = (id: string, day: string) => `story:entry:${id}:${day}`

type Client = Awaited<ReturnType<typeof getRedisClient>>

async function waiting(client: Client, owner: string) {
  const [takenBy, done] = await client.mGet([OWNER, DONE])
  if (done || (takenBy && takenBy !== owner)) return []
  const stories = await client.zRangeWithScores(INDEX, 0, -1)
  const readAll = client.multi()
  for (const { value: id } of stories) readAll.hGetAll(oldMeta(id))
  const metas = stories.length ? ((await readAll.exec()) as unknown as Record<string, string>[]) : []
  const found: { id: string; score: number; meta: Record<string, string> }[] = []
  stories.forEach(({ value: id, score }, i) => {
    const meta = metas[i] ?? {}
    if (Object.keys(meta).length > 0) found.push({ id, score, meta })
  })
  return found
}

export async function listOldStories(owner: string, injected?: Client): Promise<Pick<StoryMeta, 'storyId' | 'worldId' | 'title' | 'lastDay' | 'createdAt'>[]> {
  const found = await waiting(injected ?? (await getRedisClient()), owner)
  return found.reverse().map(({ id, meta }) => ({
    storyId: id,
    worldId: meta.worldId || 'middle_earth',
    title: meta.title,
    lastDay: parseInt(meta.lastDay || '0', 10),
    createdAt: meta.createdAt || '',
  }))
}

// Returns how many stories were added, or null when another account has them.
export async function takeOldStories(owner: string, injected?: Client): Promise<number | null> {
  const client = injected ?? (await getRedisClient())
  // One take at a time, whoever asks. The OWNER set below already stops a
  // second account, but the same account in two tabs could copy twice at
  // once, and the slower copy would overwrite chapters written in between.
  const token = randomUUID()
  const until = Date.now() + 10_000
  while (!(await client.set(LOCK, token, { NX: true, PX: 30_000 }))) {
    if (Date.now() > until) throw new Error('旧故事正在被认领，请稍后重试。')
    await new Promise((resolve) => setTimeout(resolve, 60))
  }
  try {
    const keys = storyKeys(owner)
    // Nothing there: do not mark anything as taken.
    if (!(await client.exists(OWNER)) && (await waiting(client, owner)).length === 0) return 0
    await client.set(OWNER, owner, { NX: true })
    if ((await client.get(OWNER)) !== owner) return null

    let added = 0
    for (const { id, score, meta } of await waiting(client, owner)) {
      // Copied by an earlier try that stopped halfway, and maybe written on since.
      if (await client.exists(keys.meta(id))) continue
      const state = await client.hGetAll(oldState(id))
      const days = await client.zRangeWithScores(oldDays(id), 0, -1)
      const chapters = await Promise.all(days.map(async (day) => ({ ...day, fields: await client.hGetAll(oldEntry(id, day.value)) })))
      // One story lands whole or not at all. The id inside the meta is made
      // to match the index id it was copied under.
      const copy = client.multi().hSet(keys.meta(id), { ...meta, storyId: id }).zAdd(keys.index, { score, value: id })
      if (Object.keys(state).length > 0) copy.hSet(keys.state(id), state)
      else copy.hSet(keys.state(id), { day: meta.lastDay || '0', summary: meta.lastSummary || '', worldId: meta.worldId || 'middle_earth' })
      for (const chapter of chapters) {
        if (Object.keys(chapter.fields).length === 0) continue
        copy.hSet(keys.entry(id, Number(chapter.value)), chapter.fields).zAdd(keys.days(id), { score: chapter.score, value: chapter.value })
      }
      await copy.exec()
      added++
    }
    await client.set(DONE, new Date().toISOString())
    return added
  } finally {
    await client
      .eval("if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0", { keys: [LOCK], arguments: [token] })
      .catch(() => {})
  }
}
