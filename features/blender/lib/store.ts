import { randomUUID } from 'crypto'
import { del, head, issueSignedToken, list, presignUrl } from '@vercel/blob'
import { ownerKey } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'
import {
  Asset,
  JPEG_PREFIX,
  LIMITS,
  LibraryError,
  MAX_FILES,
  dayKey,
  downloadBlocked,
  safeFileName,
  sumWindow,
  uploadBlocked,
  uploadCost,
  type AssetFile,
  type Change,
  type Reserve,
  type Usage,
} from './library'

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
  const saved = await db.get(OTHERS)
  if (saved) {
    const value = JSON.parse(saved) as { bytes: number; recent: number; at: number }
    if (Date.now() - value.at < maxAge) return value
  }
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
    mine: sizes.reduce((sum, size) => sum + Number(size), 0),
    others: others?.bytes ?? null,
    // Photos other apps put in the store count against the same allowance.
    ops: used.ops + (others?.recent ?? 0),
    reads: used.reads,
    down: used.down,
  }
}

export async function listAssets(user: string): Promise<Asset[]> {
  const rows = await (await redis()).hVals(key(user, 'items'))
  return rows.flatMap((row) => {
    const parsed = Asset.safeParse(JSON.parse(row))
    return parsed.success ? [parsed.data] : []
  })
}

async function getAsset(user: string, id: string): Promise<Asset> {
  const row = await (await redis()).hGet(key(user, 'items'), id)
  if (!row) throw new LibraryError('这件素材已经不在了，刷新一下页面。')
  return Asset.parse(JSON.parse(row))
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

async function cancel(user: string, uploadId: string) {
  const row = await (await redis()).hGet(key(user, 'pending'), uploadId)
  if (!row) return
  await dropFiles((JSON.parse(row) as Pending).files)
  await (await redis()).hDel(key(user, 'pending'), uploadId)
}

async function dropAbandoned(user: string) {
  const rows = await (await redis()).hGetAll(key(user, 'pending'))
  for (const [id, row] of Object.entries(rows)) {
    if (Date.now() - (JSON.parse(row) as Pending).at > STALE) await cancel(user, id).catch((error) => console.error('Blender cleanup failed:', error))
  }
}

// Step 1 of an upload: check that it fits and set the space aside.
async function reserve(user: string, input: Reserve) {
  await dropAbandoned(user)
  if (input.target) {
    const asset = await getAsset(user, input.target)
    if (asset.files.length + input.files.length > MAX_FILES) throw new LibraryError(`一件素材最多放 ${MAX_FILES} 个文件。`)
  }
  const sizes = input.files.map((file) => file.size)
  const blocked = uploadBlocked(await getUsage(6 * HOUR), sizes)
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
  const pending = await getPending(user, uploadId)
  await count('reads', pending.files.length)
  for (const file of pending.files) {
    const found = await head(file.pathname).catch(() => null)
    if (!found || found.size !== file.size) throw new LibraryError(`「${file.name}」没有传完整，请再试一次。`)
  }
  let asset: Asset
  if (pending.target) {
    asset = await getAsset(user, pending.target)
    asset.files = [...asset.files, ...pending.files]
  } else {
    const { name, type, tags, note, files } = pending
    asset = { id: randomUUID(), name, type, tags, note, fav: false, files, cover: 0, createdAt: new Date().toISOString() }
  }
  if (pending.cover && !asset.cover) await saveCover(user, asset, pending.cover)
  await putAsset(user, asset)
  await (await redis()).hDel(key(user, 'pending'), uploadId)
  return asset
}

async function saveCover(user: string, asset: Asset, cover: string) {
  const bytes = Buffer.from(cover.slice(JPEG_PREFIX.length), 'base64')
  if (bytes.length < 100 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new LibraryError('封面图片读不出来，换一张试试。')
  await (await redis()).hSet(key(user, 'covers'), asset.id, bytes.toString('base64'))
  asset.cover = Date.now()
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
