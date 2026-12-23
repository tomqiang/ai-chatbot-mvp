import { randomUUID } from 'crypto'
import { del, head, issueSignedToken, list, presignUrl } from '@vercel/blob'
import { ownerKey } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'
import {
  JPEG_PREFIX,
  LIMITS,
  LibraryError,
  MAX_FILES,
  MAX_PENDING,
  coverProblem,
  dayKey,
  downloadBlocked,
  parseOthersCache,
  safeFileName,
  sumWindow,
  totalBytes,
  uploadBlocked,
  uploadCost,
  type AssetFile,
  type Change,
  type Reserve,
  type Usage,
} from './library'
import { Asset, parseAssets } from './schema'

// Files live in the site's private Vercel Blob store, under blender/. The repo is
// public, so nothing of them goes there. Redis layout:
//   blender:{user}:items    hash  id -> asset (names, tags, note, list of files)
//   blender:{user}:covers   hash  id -> small JPEG shown in the gallery
//   blender:{user}:pending  hash  upload id -> an upload that has not finished
//   blender:files           hash  path in the store -> bytes, for every account
//   blender:days            hash  "2026-12-22:down" -> how much was used that day
//   blender:others          JSON  what else is in the store, from the last listing
// Covers stay in Redis so that looking through the gallery uses none of the
// store's download allowance.

const FILES = 'blender:files'
const DAYS = 'blender:days'
const OTHERS = 'blender:others'
const HOUR = 3_600_000
const STALE = 3 * HOUR // an upload left open this long was abandoned
export const FILE_TYPE = 'application/octet-stream' // always saved as a file, never opened as a page

const key = (user: string, name: string) => `blender:${ownerKey(user)}:${name}`
const folder = (user: string) => ownerKey(user).slice(0, 16)

interface Pending extends Omit<Reserve, 'action' | 'files'> {
  files: AssetFile[]
  at: number
}

async function count(kind: 'ops' | 'reads' | 'down', amount: number) {
  await (await redis()).hIncrBy(DAYS, `${dayKey(Date.now())}:${kind}`, Math.ceil(amount))
}

async function counters() {
  const db = await redis()
  const { total, old } = sumWindow(await db.hGetAll(DAYS), Date.now())
  if (old.length) await db.hDel(DAYS, old)
  return total
}

// Everything in the store that this library didn't put there, such as workout
// photos. Listing costs an operation, so the answer is kept for a while.
async function readOthers(maxAge: number): Promise<{ bytes: number; recent: number } | null> {
  const db = await redis()
  const value = parseOthersCache(await db.get(OTHERS))
  if (value && Date.now() - value.at < maxAge) return value
  try {
    const since = Date.now() - 31 * 24 * HOUR
    const own = await db.hGetAll(FILES)
    let bytes = 0
    let recent = 0
    let cursor: string | undefined
    do {
      await count('ops', 1)
      const page = await list({ limit: 1000, cursor })
      for (const blob of page.blobs) {
        if (blob.pathname in own) continue
        bytes += blob.size
        if (blob.uploadedAt.getTime() > since) recent += 1
      }
      cursor = page.hasMore ? page.cursor : undefined
    } while (cursor)
    const value = { bytes, recent, at: Date.now() }
    await db.set(OTHERS, JSON.stringify(value))
    return value
  } catch (error) {
    console.error('Blender store listing failed:', error)
    return null
  }
}

export async function getUsage(maxAge = 24 * HOUR): Promise<Usage> {
  const others = await readOthers(maxAge)
  const [sizes, used] = await Promise.all([(await redis()).hVals(FILES), counters()])
  return {
    mine: totalBytes(sizes),
    others: others?.bytes ?? null,
    // Photos other apps put in the store count against the same allowance.
    ops: used.ops + (others?.recent ?? 0),
    reads: used.reads,
    down: used.down,
  }
}

export async function listAssets(user: string): Promise<Asset[]> {
  return parseAssets(await (await redis()).hVals(key(user, 'items')))
}

async function getAsset(user: string, id: string): Promise<Asset> {
  const row = await (await redis()).hGet(key(user, 'items'), id)
  if (!row) throw new LibraryError('这件素材已经不在了，刷新一下页面。')
  try {
    return Asset.parse(JSON.parse(row))
  } catch {
    throw new LibraryError('这件素材的数据坏了，刷新一下页面。')
  }
}

async function putAsset(user: string, asset: Asset) {
  await (await redis()).hSet(key(user, 'items'), asset.id, JSON.stringify(asset))
}

async function dropFiles(files: AssetFile[]) {
  if (!files.length) return
  const paths = files.map((file) => file.pathname)
  await del(paths) // free, and fine when a file never arrived
  await (await redis()).hDel(FILES, paths)
}

async function getPending(user: string, uploadId: string): Promise<Pending> {
  const row = await (await redis()).hGet(key(user, 'pending'), uploadId)
  if (!row) throw new LibraryError('这次上传已经失效，请重新选文件。')
  return JSON.parse(row)
}

// Take an upload out of the pending hash, exactly once. Finishing and
// cancelling both start here, so they can never run at the same time on the
// same upload: a double finish used to make two assets sharing the same
// files (deleting one broke the other), and cancelling while a finish was
// in flight deleted the files out from under the asset it had just saved.
// Whoever loses the claim finds nothing and does nothing.
async function claimPending(user: string, uploadId: string): Promise<Pending | null> {
  return claimFrom(key(user, 'pending'), uploadId)
}

async function claimFrom(pendingKey: string, uploadId: string): Promise<Pending | null> {
  const db = await redis()
  const row = await db.hGet(pendingKey, uploadId)
  if (!row) return null
  if (!(await db.hDel(pendingKey, uploadId))) return null
  return JSON.parse(row) as Pending
}

// Put a claimed upload back when the work on it failed, so it can be retried
// or cleaned up as abandoned instead of leaving its files counted forever.
async function restorePending(user: string, uploadId: string, pending: Pending) {
  await restoreTo(key(user, 'pending'), uploadId, pending)
}

async function restoreTo(pendingKey: string, uploadId: string, pending: Pending) {
  await (await redis()).hSet(pendingKey, uploadId, JSON.stringify(pending)).catch(() => {})
}

async function cancel(user: string, uploadId: string) {
  await cancelFrom(key(user, 'pending'), uploadId)
}

async function cancelFrom(pendingKey: string, uploadId: string) {
  const pending = await claimFrom(pendingKey, uploadId)
  if (!pending) return
  try {
    await dropFiles(pending.files)
  } catch (error) {
    await restoreTo(pendingKey, uploadId, pending)
    throw error
  }
}

async function dropAbandoned(user: string) {
  await dropAbandonedIn(key(user, 'pending'))
}

async function dropAbandonedIn(pendingKey: string) {
  const rows = await (await redis()).hGetAll(pendingKey)
  for (const [id, row] of Object.entries(rows)) {
    try {
      if (Date.now() - (JSON.parse(row) as Pending).at > STALE) await cancelFrom(pendingKey, id)
    } catch (error) {
      console.error('Blender cleanup failed:', error)
    }
  }
}

// Abandoned uploads from accounts that never come back still count against
// the shared space. When space is what blocks an upload, sweep every
// account's stale pending uploads, not just this one's. The claim above
// means an upload being finished right now is never touched.
async function dropAbandonedEverywhere() {
  const db = await redis()
  for await (const pendingKey of db.scanIterator({ MATCH: 'blender:*:pending', COUNT: 100 })) {
    await dropAbandonedIn(pendingKey as string)
  }
}

// Step 1 of an upload: check that it fits and set the space aside.
async function reserve(user: string, input: Reserve) {
  if (input.cover) {
    const problem = coverProblem(input.cover)
    if (problem) throw new LibraryError(problem)
  }
  await dropAbandoned(user)
  if ((await (await redis()).hLen(key(user, 'pending'))) >= MAX_PENDING)
    throw new LibraryError('同时打开的上传太多了，等之前的传完或过几个小时再试。')
  if (input.target) {
    const asset = await getAsset(user, input.target)
    if (asset.files.length + input.files.length > MAX_FILES) throw new LibraryError(`一件素材最多放 ${MAX_FILES} 个文件。`)
  }
  const sizes = input.files.map((file) => file.size)
  let blocked = uploadBlocked(await getUsage(6 * HOUR), sizes)
  if (blocked) {
    // Space held by other accounts' abandoned uploads can be reclaimed.
    await dropAbandonedEverywhere().catch((error) => console.error('Blender cleanup failed:', error))
    blocked = uploadBlocked(await getUsage(6 * HOUR), sizes)
  }
  if (blocked) throw new LibraryError(blocked)

  const uploadId = randomUUID()
  const files = input.files.map((file) => {
    const id = randomUUID()
    return { id, name: file.name, size: file.size, pathname: `blender/${folder(user)}/${id}/${safeFileName(file.name)}` }
  })
  const { target, name, type, tags, note, cover } = input
  const pending: Pending = { target, name, type, tags, note, cover, files, at: Date.now() }
  const db = await redis()
  await db
    .multi()
    .hSet(key(user, 'pending'), uploadId, JSON.stringify(pending))
    .hSet(FILES, Object.fromEntries(files.map((file) => [file.pathname, String(file.size)])))
    .exec()
  // Two uploads can start at the same moment, so look again with both counted.
  const now = await getUsage(6 * HOUR)
  if (now.mine + (now.others ?? 0) > LIMITS.bytes) {
    await cancel(user, uploadId)
    throw new LibraryError('空间不够，另一个上传正在占用剩下的空间。等它传完再试。')
  }
  return { uploadId, files }
}

// Step 2: the browser asks for permission to send one file straight to the store.
export async function allowUpload(user: string, uploadId: string, pathname: string) {
  const pending = await getPending(user, uploadId)
  const file = pending.files.find((item) => item.pathname === pathname)
  if (!file) throw new LibraryError('这个文件不在这次上传里。')
  const blocked = uploadBlocked({ ...(await getUsage()), mine: 0, others: 0 }, [file.size])
  if (blocked) throw new LibraryError(blocked)
  await count('ops', uploadCost(file.size))
  return { maximumSizeInBytes: file.size, validUntil: Date.now() + 2 * HOUR }
}

// Step 3: every file arrived, so the asset can show in the gallery.
async function finish(user: string, uploadId: string): Promise<Asset> {
  const pending = await claimPending(user, uploadId)
  if (!pending) throw new LibraryError('这次上传已经处理过了，刷新一下看看素材在不在。')
  try {
    await count('reads', pending.files.length)
    for (const file of pending.files) {
      const found = await head(file.pathname).catch(() => null)
      if (!found || found.size !== file.size) throw new LibraryError(`「${file.name}」没有传完整，请再试一次。`)
    }
    let asset: Asset
    if (pending.target) {
      asset = await getAsset(user, pending.target)
      // Never list the same file twice, even if this upload was retried.
      const have = new Set(asset.files.map((file) => file.id))
      asset.files = [...asset.files, ...pending.files.filter((file) => !have.has(file.id))]
      if (asset.files.length > MAX_FILES) throw new LibraryError(`一件素材最多放 ${MAX_FILES} 个文件。`)
    } else {
      const { name, type, tags, note, files } = pending
      asset = { id: randomUUID(), name, type, tags, note, fav: false, files, cover: 0, createdAt: new Date().toISOString() }
    }
    if (pending.cover && !asset.cover) await saveCover(user, asset, pending.cover)
    await putAsset(user, asset)
    return asset
  } catch (error) {
    await restorePending(user, uploadId, pending)
    throw error
  }
}

async function saveCover(user: string, asset: Asset, cover: string) {
  const problem = coverProblem(cover)
  if (problem) throw new LibraryError(problem)
  const bytes = Buffer.from(cover.slice(JPEG_PREFIX.length), 'base64')
  const isJpeg = bytes.length >= 100 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9
  if (!isJpeg) throw new LibraryError('封面图片读不出来，换一张试试。')
  await (await redis()).hSet(key(user, 'covers'), asset.id, bytes.toString('base64'))
  asset.cover = Math.max(Date.now(), asset.cover + 1) // 版本号只增不重，免得撞上浏览器长期缓存
}

export async function readCover(user: string, id: string): Promise<Buffer | null> {
  const row = await (await redis()).hGet(key(user, 'covers'), id)
  return row ? Buffer.from(row, 'base64') : null
}

export async function changeLibrary(user: string, change: Change) {
  switch (change.action) {
    case 'reserve':
      return reserve(user, change)
    case 'finish':
      return { asset: await finish(user, change.uploadId), usage: await getUsage() }
    case 'cancel':
      await cancel(user, change.uploadId)
      return { usage: await getUsage() }
    case 'edit': {
      const asset = await getAsset(user, change.id)
      const { action: _action, id: _id, cover, ...fields } = change
      Object.assign(asset, Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)))
      if (cover) await saveCover(user, asset, cover)
      await putAsset(user, asset)
      return { asset }
    }
    case 'remove': {
      const asset = await getAsset(user, change.id)
      await dropFiles(asset.files)
      const db = await redis()
      await db.multi().hDel(key(user, 'items'), asset.id).hDel(key(user, 'covers'), asset.id).exec()
      return { usage: await getUsage() }
    }
    case 'removeFile': {
      const asset = await getAsset(user, change.id)
      const file = asset.files.find((item) => item.id === change.fileId)
      if (!file) throw new LibraryError('这个文件已经不在了，刷新一下页面。')
      if (asset.files.length === 1) throw new LibraryError('这是最后一个文件。不要的话，直接删掉整件素材。')
      await dropFiles([file])
      asset.files = asset.files.filter((item) => item.id !== file.id)
      await putAsset(user, asset)
      return { asset, usage: await getUsage() }
    }
  }
}

// A link that works for ten minutes and goes straight to the store, so big files
// don't pass through a function.
export async function downloadLink(user: string, id: string, fileId: string): Promise<string> {
  const asset = await getAsset(user, id)
  const file = asset.files.find((item) => item.id === fileId)
  if (!file) throw new LibraryError('这个文件已经不在了，刷新一下页面。')
  const blocked = downloadBlocked(await getUsage(), file.size)
  if (blocked) throw new LibraryError(blocked)
  await Promise.all([count('down', file.size), count('reads', 1), count('ops', 1)])
  const validUntil = Date.now() + HOUR / 6
  const token = await issueSignedToken({ pathname: file.pathname, operations: ['get'], validUntil })
  const { presignedUrl } = await presignUrl(token, { operation: 'get', pathname: file.pathname, access: 'private' })
  return presignedUrl
}
