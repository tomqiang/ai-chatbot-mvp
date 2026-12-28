import { upload } from '@vercel/blob/client'
import { accountFetch, pageOwner } from '@/shared/lib/accountClient'
import { MULTIPART_FROM, type Asset, type AssetFile, type Change, type Usage } from './library'

export interface Reply {
  asset?: Asset
  usage?: Usage
}

async function read<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.error || '连不上服务器，请稍后再试。')
  return body as T
}

export async function loadLibrary() {
  return read<{ assets: Asset[]; usage: Usage }>(await accountFetch('/api/blender/items'))
}

export async function change<T = Reply>(body: Change): Promise<T> {
  return read<T>(await accountFetch('/api/blender/items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
}

export async function download(asset: Asset, file: AssetFile) {
  const { url } = await read<{ url: string }>(await accountFetch(`/api/blender/file/${asset.id}/${file.id}`))
  // The store sends every file as an attachment, so this page stays open.
  window.location.assign(url)
}

// 把文件读进页面，给 3D 预览用。和下载一样算进下载量。
export async function readFile(asset: Asset, file: AssetFile, signal: AbortSignal): Promise<File> {
  const { url } = await read<{ url: string }>(await accountFetch(`/api/blender/file/${asset.id}/${file.id}`))
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error('文件没读下来')
  return new File([await response.blob()], file.name)
}

export function coverUrl(asset: Asset): string | null {
  return asset.cover ? `/api/blender/cover/${asset.id}?v=${asset.cover}` : null
}

export async function sendFiles(
  draft: Omit<Extract<Change, { action: 'reserve' }>, 'action' | 'files'>,
  files: File[],
  options: { signal: AbortSignal; onProgress: (sent: number) => void }
): Promise<Reply> {
  const { uploadId, files: slots } = await change<{ uploadId: string; files: AssetFile[] }>({
    action: 'reserve',
    ...draft,
    files: files.map((file) => ({ name: file.name.slice(-200), size: file.size })),
  })
  try {
    let done = 0
    for (let i = 0; i < files.length; i++) {
      options.signal.throwIfAborted()
      await upload(slots[i].pathname, files[i], {
        access: 'private',
        handleUploadUrl: '/api/blender/upload',
        clientPayload: uploadId,
        contentType: 'application/octet-stream',
        multipart: files[i].size > MULTIPART_FROM,
        headers: { 'x-page-owner': pageOwner() },
        abortSignal: options.signal,
        onUploadProgress: ({ loaded }) => options.onProgress(done + loaded),
      })
      done += files[i].size
      options.onProgress(done)
    }
    options.signal.throwIfAborted()
    return await change({ action: 'finish', uploadId })
  } catch (error) {
    // Give the space back. If this fails too, the server clears it a few hours later.
    await change({ action: 'cancel', uploadId }).catch(() => {})
    if (error instanceof Error && error.message.startsWith('Vercel Blob')) throw new Error('文件没有传上去，请检查网络，再试一次。')
    throw error
  }
}
