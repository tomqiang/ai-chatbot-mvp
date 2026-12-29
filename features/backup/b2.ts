import { createHash } from 'node:crypto'

// 把一份文件传到 Backblaze B2（https://www.backblaze.com/apidocs）。只用到「写」这一种权限。

export const FILE = 'bubuqishi-backup.age' // 每晚同一个名字：旧的变成历史版本，由存储桶的规则留 30 天，最新的一份永远在
const START = 'https://api.backblazeb2.com/b2api/v4/b2_authorize_account'
const TRIES = 4

/** message 会显示在应用总览上，不能带钥匙和对方返回的原文。 */
export class B2Error extends Error {}

interface Allowed {
  buckets?: { id: string; name: string | null }[] | null
  capabilities?: string[]
}

async function read(response: Response): Promise<Record<string, unknown>> {
  return ((await response.json().catch(() => null)) ?? {}) as Record<string, unknown>
}
const worthRetry = (status: number) => status === 401 || status === 408 || status === 429 || status >= 500

export async function upload(file: Buffer, key: { id: string; secret: string }, go: typeof fetch = fetch, pause = 1500): Promise<void> {
  const sha1 = createHash('sha1').update(file).digest('hex')
  let last: B2Error | null = null
  for (let i = 0; i < TRIES; i++) {
    if (i) await new Promise((r) => setTimeout(r, pause * i))
    try {
      const signIn = await go(START, {
        headers: { Authorization: 'Basic ' + Buffer.from(`${key.id}:${key.secret}`).toString('base64') },
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      })
      if (signIn.status === 401) throw new B2Error('Backblaze 不认 Vercel 里填的那把钥匙')
      if (!signIn.ok) {
        last = new B2Error('Backblaze 暂时连不上')
        continue
      }
      const account = await read(signIn)
      const api = (account.apiInfo as { storageApi?: { apiUrl?: string; allowed?: Allowed } } | undefined)?.storageApi
      const buckets = api?.allowed?.buckets ?? []
      if (buckets.length !== 1) throw new B2Error('Backblaze 的钥匙要限定在一个存储桶里')
      if (!api?.allowed?.capabilities?.includes('writeFiles')) throw new B2Error('Backblaze 的钥匙没有写的权限')

      const where = await go(`${api.apiUrl}/b2api/v4/b2_get_upload_url?bucketId=${encodeURIComponent(buckets[0].id)}`, {
        headers: { Authorization: String(account.authorizationToken) },
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      })
      const target = await read(where)
      if (!where.ok) {
        last = failure(where.status, target)
        if (worthRetry(where.status)) continue
        throw last
      }
      const sent = await go(String(target.uploadUrl), {
        method: 'POST',
        headers: {
          Authorization: String(target.authorizationToken),
          'X-Bz-File-Name': FILE,
          'Content-Type': 'application/octet-stream',
          'X-Bz-Content-Sha1': sha1,
        },
        body: new Uint8Array(file.buffer as ArrayBuffer, file.byteOffset, file.byteLength),
        cache: 'no-store',
        signal: AbortSignal.timeout(120_000),
      })
      const saved = await read(sent)
      if (!sent.ok) {
        last = failure(sent.status, saved)
        if (worthRetry(sent.status)) continue
        throw last
      }
      if (saved.contentSha1 !== sha1 || Number(saved.contentLength) !== file.length) {
        last = new B2Error('传到 Backblaze 的那份对不上')
        continue
      }
      return
    } catch (error) {
      if (error instanceof B2Error) throw error
      // 断网、超时
      last = new B2Error('Backblaze 暂时连不上')
    }
  }
  throw last ?? new B2Error('Backblaze 暂时连不上')
}

function failure(status: number, body: Record<string, unknown>): B2Error {
  if (body.code === 'storage_cap_exceeded') return new B2Error('Backblaze 的免费空间满了')
  if (status === 403) return new B2Error('Backblaze 不让写，可能到了账号的上限')
  return new B2Error('没能传到 Backblaze')
}
