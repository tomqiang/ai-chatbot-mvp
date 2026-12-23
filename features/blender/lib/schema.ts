import { z } from 'zod'
import { JPEG_PREFIX, LIMITS, MAX_COVER_CHARS, MAX_FILES, TYPES } from './library'

// 服务器端的校验规则（zod）。页面只用 library.ts 里的纯函数和类型，
// 不把 zod 打进首屏 JS。

const Name = z.string().trim().min(1).max(80)
const Tags = z.array(z.string().trim().min(1).max(20)).max(12)
const Note = z.string().max(2000)
const Id = z.string().regex(/^[a-zA-Z0-9-]{8,64}$/)
const Cover = z.string().max(MAX_COVER_CHARS).startsWith(JPEG_PREFIX)

// Pathnames are only ever minted by the server as blender/<account>/<id>/<name>.
// Pinning the shape here means a damaged or tampered row can never point a
// download or a delete at some other app's file in the shared store.
export const AssetFile = z.object({
  id: Id,
  name: z.string().min(1).max(200),
  size: z.number().int().min(1),
  pathname: z.string().regex(/^blender\/[a-f0-9]{16}\/[a-zA-Z0-9-]{8,64}\/[^/]+$/),
})
export type AssetFile = z.infer<typeof AssetFile>

export const Asset = z.object({
  id: Id,
  name: Name,
  type: z.enum(TYPES),
  tags: Tags.default([]),
  note: Note.default(''),
  fav: z.boolean().default(false),
  files: z.array(AssetFile),
  cover: z.number().default(0), // version of the stored cover, 0 when there is none
  createdAt: z.string(),
})
export type Asset = z.infer<typeof Asset>

export const Change = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('reserve'),
    target: Id.optional(), // add the files to this asset instead of making a new one
    name: Name,
    type: z.enum(TYPES),
    tags: Tags.default([]),
    note: Note.default(''),
    cover: Cover.optional(),
    files: z.array(z.object({ name: z.string().min(1).max(200), size: z.number().int().min(1).max(LIMITS.bytes) })).min(1).max(MAX_FILES),
  }),
  z.object({ action: z.literal('finish'), uploadId: Id }),
  z.object({ action: z.literal('cancel'), uploadId: Id }),
  z.object({
    action: z.literal('edit'),
    id: Id,
    name: Name.optional(),
    type: z.enum(TYPES).optional(),
    tags: Tags.optional(),
    note: Note.optional(),
    fav: z.boolean().optional(),
    cover: Cover.optional(),
  }),
  z.object({ action: z.literal('remove'), id: Id }),
  z.object({ action: z.literal('removeFile'), id: Id, fileId: Id }),
])
export type Change = z.infer<typeof Change>
export type Reserve = Extract<Change, { action: 'reserve' }>

// Redis 里读回来的素材列表：坏掉的一条跳过（打日志），不让整个素材库打不开。
// 只读不写，所以跳过不会覆盖掉原数据。
export function parseAssets(rows: string[]): Asset[] {
  return rows.flatMap((row) => {
    try {
      const parsed = Asset.safeParse(JSON.parse(row))
      if (parsed.success) return [parsed.data]
    } catch {
      // fall through to the log below
    }
    console.error('Blender asset unreadable, skipped:', row.slice(0, 120))
    return []
  })
}

