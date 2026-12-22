import { createHash, randomUUID } from 'crypto'
import { del, get, put } from '@vercel/blob'
import type { Entry } from './schema'

// Route photos live in the project's private Vercel Blob store. They are only
// read through /api/workout/photo/[id], which checks that the entry belongs to
// the signed-in user. When the store is not set up, saving a photo fails
// quietly and the entry is saved without it.

type Photo = NonNullable<Entry['photo']>

const MAX_BYTES = 1_100_000

function folderFor(user: string): string {
  return createHash('sha256').update(user).digest('hex').slice(0, 16)
}

export async function savePhoto(user: string, dataUrl: string): Promise<Photo> {
  const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
  if (bytes.length === 0) throw new Error('照片是空的')
  if (bytes.length > MAX_BYTES) throw new Error('照片太大')
  // 只收真 JPEG（SOI 开头、EOI 结尾），和日记照片同一套校验。
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) {
    throw new Error('照片格式不对')
  }
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const blob = await put(`workout/${folderFor(user)}/${randomUUID()}.jpg`, body, {
    access: 'private',
    contentType: 'image/jpeg',
    addRandomSuffix: false,
  })
  return { url: blob.url, pathname: blob.pathname }
}

export async function deletePhoto(photo: Photo): Promise<void> {
  try {
    await del(photo.url)
  } catch (error) {
    console.error('Workout photo delete failed:', error)
  }
}

export async function readPhoto(photo: Photo, ifNoneMatch?: string) {
  return get(photo.pathname, { access: 'private', ifNoneMatch })
}
