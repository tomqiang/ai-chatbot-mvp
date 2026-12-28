// Rules shared by the page and the server: what an asset looks like, how files
// are recognised, and how much of the free Vercel Blob plan the site may use.

export const TYPES = ['material', 'texture', 'model', 'blend'] as const
export type AssetType = (typeof TYPES)[number]
export const TYPE_LABEL: Record<AssetType, string> = { material: '材质', texture: '贴图', model: '模型', blend: '.blend' }

const MB = 1_000_000
// The free plan includes 1 GB stored, 2,000 uploads and listings, 10,000 reads
// and 10 GB of downloads. Going over any of them locks the whole store for 30
// days, workout photos included, so uploads and downloads stop well before.
export const LIMITS = { bytes: 900 * MB, ops: 1500, reads: 7000, down: 8000 * MB }
export const WINDOW_DAYS = 31

// Bigger files go up in 8 MB parts (the size @vercel/blob uses), and every part
// counts as one operation.
export const MULTIPART_FROM = 100 * MB
const PART = 8 * 1024 * 1024
export function uploadCost(size: number): number {
  return size > MULTIPART_FROM ? Math.ceil(size / PART) + 2 : 1
}

export const MAX_FILES = 30
// Uploads left open at once per account. Each one holds its cover in Redis,
// so without a cap a script could reserve thousands of 1-byte files and fill
// Redis with covers before any of them is cleaned up as abandoned.
export const MAX_PENDING = 10
export const MAX_COVER_CHARS = 200_000
export const JPEG_PREFIX = 'data:image/jpeg;base64,'

// A cover the server will accept: a JPEG data URL, not just the prefix.
// Checked when the upload is reserved, so a bad cover fails before the files
// go up instead of after, when finishing would throw the whole upload away.
export function coverProblem(cover: string): string | null {
  // '/9j' is base64 for the JPEG start bytes FF D8; ~100 bytes minimum.
  const body = cover.slice(JPEG_PREFIX.length)
  if (!cover.startsWith(JPEG_PREFIX) || cover.length > MAX_COVER_CHARS || body.length < 136 || !body.startsWith('/9j'))
    return '封面图片读不出来，换一张试试。'
  return null
}

// 素材和改动的类型在 schema.ts（带 zod 校验，只在服务器上用）；
// 这里只借类型，页面打包时不会把 zod 带进来。
export type { Asset, AssetFile, Change, Reserve } from './schema'
import type { Asset } from './schema'

export interface Usage {
  mine: number // bytes in this library, every account together
  others: number | null // bytes of everything else in the store; null when it can't be read
  ops: number
  reads: number
  down: number
}

// A message the page can show as it is.
export class LibraryError extends Error {}

export function formatSize(bytes: number): string {
  if (bytes >= 1000 * MB) return `${(bytes / (1000 * MB)).toFixed(bytes % (1000 * MB) ? 1 : 0)} GB`
  if (bytes >= 10 * MB) return `${Math.round(bytes / MB)} MB`
  if (bytes >= 0.1 * MB) return `${(bytes / MB).toFixed(1).replace(/\.0$/, '')} MB`
  return `${Math.max(1, Math.round(bytes / 1000))} KB`
}

// Why these files can't go up, or null when they can.
export function uploadBlocked(usage: Usage, sizes: number[]): string | null {
  if (usage.others === null) return '现在读不到存储空间的用量，先不上传，免得超出免费额度。请稍后再试。'
  const need = sizes.reduce((sum, size) => sum + size, 0)
  const left = Math.max(0, LIMITS.bytes - usage.mine - usage.others)
  if (need > left) return `空间不够：这次要 ${formatSize(need)}，只剩 ${left ? formatSize(left) : '0 MB'}。可以先删掉不用的素材。`
  if (usage.ops + sizes.reduce((sum, size) => sum + uploadCost(size), 0) > LIMITS.ops)
    return `最近 ${WINDOW_DAYS} 天的上传次数快到免费上限了，先停一停，过几天再传。`
  return null
}

export function downloadBlocked(usage: Pick<Usage, 'ops' | 'reads' | 'down'>, size: number): string | null {
  if (usage.down + size > LIMITS.down || usage.reads + 1 > LIMITS.reads || usage.ops + 1 > LIMITS.ops)
    return `最近 ${WINDOW_DAYS} 天的下载量快到免费上限了，先停一停，过几天再下载。`
  return null
}

export function dayKey(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}

// Daily counters are stored as "2026-12-22:down". Adds up the last 31 days and
// lists the older fields, which can go.
export function sumWindow(fields: Record<string, string>, now: number) {
  const first = dayKey(now - (WINDOW_DAYS - 1) * 86_400_000)
  const total = { ops: 0, reads: 0, down: 0 }
  const old: string[] = []
  for (const [field, value] of Object.entries(fields)) {
    const day = field.slice(0, 10)
    const kind = field.slice(11) as keyof typeof total
    if (day < first) old.push(field)
    else if (kind in total) total[kind] += Number(value) || 0
  }
  return { total, old }
}

// The last part of the stored path becomes the downloaded file's name. Only
// plain characters, so the signed download link stays valid everywhere.
export function safeFileName(name: string): string {
  const last = name.split(/[\\/]/).pop() ?? ''
  const clean = last.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^[_.]+/, '').replace(/_+(\.[a-zA-Z0-9]+)$/, '$1')
  const dot = clean.lastIndexOf('.')
  const ext = extension(last).replace(/[^a-z0-9]/g, '')
  const base = (dot > 0 ? clean.slice(0, dot) : dot === 0 || clean.toLowerCase() === ext ? '' : clean).slice(0, 80)
  return (/[a-zA-Z0-9]/.test(base) ? base : 'file') + (ext ? '.' + ext : '')
}

export function extension(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

const IMAGES = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp']
const RAW_IMAGES = ['exr', 'hdr', 'tga', 'tif', 'tiff']
const MODELS = ['glb', 'gltf', 'obj', 'fbx', 'stl', 'ply', 'usd', 'usdz', 'usdc', 'abc', 'dae', '3ds']

export type FileKind = 'image' | 'raw' | 'model' | 'blend' | 'other'
export function fileKind(name: string): FileKind {
  const ext = extension(name)
  if (/^blend\d*$/.test(ext)) return 'blend'
  if (IMAGES.includes(ext)) return 'image'
  if (RAW_IMAGES.includes(ext)) return 'raw'
  if (MODELS.includes(ext)) return 'model'
  return 'other'
}

export type MapRole = 'color' | 'normal' | 'rough' | 'metal' | 'ao' | 'height' | 'opacity'
export const ROLE_LABEL: Record<MapRole, string> = { color: '颜色', normal: '法线', rough: '粗糙度', metal: '金属度', ao: '环境光遮蔽', height: '高度', opacity: '透明度' }
const ROLES: [MapRole, RegExp][] = [
  ['normal', /^(normal|normals|nor|nrm|norm|normalgl|normaldx|法线)$/],
  ['rough', /^(roughness|rough|rgh|粗糙度?)$/],
  ['metal', /^(metalness|metallic|metal|mtl|金属度)$/],
  ['ao', /^(ao|occlusion|ambientocclusion)$/],
  ['height', /^(height|displacement|disp|bump|高度|置换)$/],
  ['opacity', /^(opacity|alpha|mask|透明度?)$/],
  ['color', /^(basecolor|albedo|diffuse|diff|color|colour|col|base|颜色)$/],
]
function words(name: string): string[] {
  const dot = name.lastIndexOf('.')
  return (dot > 0 ? name.slice(0, dot) : name)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/(base|ambient)[ _-](color|occlusion)/g, '$1$2')
    .replace(/normal[ _-](gl|dx)\b/g, 'normal$1')
    .split(/[^a-z0-9\u4e00-\u9fff]+/)
    .filter(Boolean)
}
// Which map of a material a picture is, from the end of its file name:
// "old_wood_nor_gl_4k.exr" is a normal map. "metal_plate_diff.png" is a color.
export function mapRole(name: string): MapRole | null {
  if (!['image', 'raw'].includes(fileKind(name))) return null
  const parts = words(name)
  for (const word of parts.slice().reverse()) {
    const hit = ROLES.find(([, pattern]) => pattern.test(word))
    if (hit) return hit[0]
  }
  return null
}

export function guessType(names: string[]): AssetType {
  const kinds = names.map(fileKind)
  if (kinds.includes('blend')) return 'blend'
  if (kinds.includes('model')) return 'model'
  const roles = new Set(names.map(mapRole).filter(Boolean))
  return roles.size > 1 || (kinds.includes('other') && !kinds.includes('image')) ? 'material' : 'texture'
}

export function guessName(names: string[]): string {
  const main = names.find((n) => fileKind(n) === 'blend') ?? names.find((n) => fileKind(n) === 'model') ?? names[0] ?? ''
  const dot = main.lastIndexOf('.')
  const parts = (dot > 0 ? main.slice(0, dot) : main).split(/[\s_-]+/).filter(Boolean)
  while (parts.length > 1) {
    const last = parts[parts.length - 1].toLowerCase()
    if (/^(\d+k|gl|dx|jpg|png|exr)$/.test(last) || ROLES.some(([, pattern]) => pattern.test(last))) parts.pop()
    else break
  }
  return (parts.join(' ') || '新素材').slice(0, 80)
}

export function splitTags(text: string): string[] {
  return Array.from(new Set(text.split(/[,，、\s#]+/).map((t) => t.trim().slice(0, 20)).filter(Boolean))).slice(0, 12)
}

export type Filter = 'all' | AssetType | 'fav'
export type Sort = 'new' | 'name' | 'size'
export const assetSize = (asset: Asset) => asset.files.reduce((sum, file) => sum + file.size, 0)

export function pick(assets: Asset[], filter: Filter, query: string, sort: Sort, tag = ''): Asset[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = assets.filter((a) => {
    if (filter === 'fav' ? !a.fav : filter !== 'all' && a.type !== filter) return false
    if (tag && !a.tags.includes(tag)) return false
    const text = [a.name, a.note, ...a.tags, ...a.files.map((f) => f.name)].join('\n').toLowerCase()
    return terms.every((term) => text.includes(term))
  })
  return found.sort((a, b) =>
    sort === 'name' ? a.name.localeCompare(b.name, 'zh-CN') : sort === 'size' ? assetSize(b) - assetSize(a) : b.createdAt.localeCompare(a.createdAt)
  )
}

// 3D 预览能读的格式。.blend 浏览器读不了，只有封面图。
export const MAX_PREVIEW = 80 * MB
export function previewable(asset: Asset): Asset['files'][number] | undefined {
  return asset.files.find((file) => /\.(glb|gltf|fbx|obj|stl|ply)$/i.test(file.name) && file.size <= MAX_PREVIEW)
}

// 用得最多的标签排前面
export function topTags(assets: Asset[], max = 12): string[] {
  const count = new Map<string, number>()
  for (const asset of assets) for (const tag of asset.tags) count.set(tag, (count.get(tag) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN')).slice(0, max).map(([tag]) => tag)
}

// 名字和大小都一样，多半是同一个文件传了两次。只提醒，不拦。
export function alreadyHere(assets: Asset[], files: { name: string; size: number }[]): Asset[] {
  return assets.filter((asset) => asset.files.some((old) => files.some((file) => file.name === old.name && file.size === old.size)))
}

export function subtitle(asset: Asset): string {
  const { files } = asset
  const what = files.length > 1 ? `${files.length} 个文件` : files[0] ? '.' + (extension(files[0].name) || '文件') : '没有文件'
  return `${what} · ${formatSize(assetSize(asset))}`
}

// 文件大小账本求和：坏值（NaN、负数）不算，免得 NaN 让配额检查全部失效。
export function totalBytes(sizes: string[]): number {
  return sizes.reduce((sum, size) => {
    const n = Number(size)
    return Number.isFinite(n) && n > 0 ? sum + n : sum
  }, 0)
}

// 「其他文件用量」的缓存读回来时验一遍形状，坏了就当没有，重新去数。
export function parseOthersCache(saved: string | null): { bytes: number; recent: number; at: number } | null {
  if (!saved) return null
  try {
    const value = JSON.parse(saved) as { bytes?: unknown; recent?: unknown; at?: unknown }
    if ([value.bytes, value.recent, value.at].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) {
      return value as { bytes: number; recent: number; at: number }
    }
  } catch {
    // 坏缓存当没有
  }
  return null
}
