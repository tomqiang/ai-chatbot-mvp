import { createCipheriv, createDecipheriv, createHmac, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, timingSafeEqual, type KeyObject } from 'node:crypto'

// 按公开的 age v1 格式加密（https://c2sp.org/age），只做备份用得到的那一种钥匙（X25519）。
// 用公开格式的好处：就算这份代码没了，拿官方的 age 工具和自己的钥匙也打得开。

const VERSION = 'age-encryption.org/v1'
const CHUNK = 64 * 1024
const TAG = 16
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64').replace(/=+$/, '')

const SPKI = Buffer.from('302a300506032b656e032100', 'hex')
const PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex')
const publicKey = (raw: Uint8Array) => createPublicKey({ key: Buffer.concat([SPKI, raw]), format: 'der', type: 'spki' })
const privateKey = (raw: Uint8Array) => createPrivateKey({ key: Buffer.concat([PKCS8, raw]), format: 'der', type: 'pkcs8' })
const rawPublic = (key: KeyObject) => createPublicKey(key).export({ format: 'der', type: 'spki' }).subarray(-32)
const derive = (secret: Uint8Array, salt: Uint8Array, info: string) => Buffer.from(hkdfSync('sha256', secret, salt, info, 32))

function seal(key: Uint8Array, nonce: Uint8Array, data: Uint8Array): Buffer {
  const c = createCipheriv('chacha20-poly1305', key, nonce, { authTagLength: TAG })
  return Buffer.concat([c.update(data), c.final(), c.getAuthTag()])
}
function open(key: Uint8Array, nonce: Uint8Array, box: Uint8Array): Buffer {
  const d = createDecipheriv('chacha20-poly1305', key, nonce, { authTagLength: TAG })
  d.setAuthTag(box.subarray(box.length - TAG))
  return Buffer.concat([d.update(box.subarray(0, box.length - TAG)), d.final()])
}

const wrapKey = (shared: Uint8Array, share: Uint8Array, to: Uint8Array) => derive(shared, Buffer.concat([share, to]), VERSION + '/X25519')
const headerMac = (fileKey: Uint8Array, header: string) => createHmac('sha256', derive(fileKey, Buffer.alloc(0), 'header')).update(header).digest()
const counter = (n: number, last: boolean) => {
  const nonce = Buffer.alloc(12)
  nonce.writeUInt32BE(n, 7)
  nonce[11] = last ? 1 : 0
  return nonce
}

// 切成一样大的块，最后一块单独标出来：少了尾巴的文件打不开，不会当成完整的。
async function* chunks(input: AsyncIterable<Uint8Array>, size: number): AsyncGenerator<{ data: Buffer; last: boolean }> {
  let held: Buffer[] = []
  let length = 0
  for await (const part of input) {
    held.push(Buffer.from(part))
    length += part.length
    if (length <= size) continue
    const all = Buffer.concat(held)
    let at = 0
    for (; all.length - at > size; at += size) yield { data: all.subarray(at, at + size), last: false }
    held = [all.subarray(at)]
    length = all.length - at
  }
  yield { data: Buffer.concat(held), last: true }
}

export async function* encrypt(input: AsyncIterable<Uint8Array>, to: Uint8Array): AsyncGenerator<Buffer> {
  const fileKey = randomBytes(16)
  const once = generateKeyPairSync('x25519')
  const share = rawPublic(once.privateKey)
  const shared = diffieHellman({ privateKey: once.privateKey, publicKey: publicKey(to) })
  const header = `${VERSION}\n-> X25519 ${b64(share)}\n${b64(seal(wrapKey(shared, share, to), Buffer.alloc(12), fileKey))}\n---`
  const nonce = randomBytes(16)
  yield Buffer.concat([Buffer.from(`${header} ${b64(headerMac(fileKey, header))}\n`), nonce])
  const key = derive(fileKey, nonce, 'payload')
  let n = 0
  for await (const { data, last } of chunks(input, CHUNK)) yield seal(key, counter(n++, last), data)
}

export async function* decrypt(file: Buffer, identity: Uint8Array): AsyncGenerator<Buffer> {
  const bad = () => new Error('这不是备份文件，或者文件坏了。')
  const lineEnd = file.indexOf('\n', file.indexOf('\n--- ') + 1)
  const text = file.subarray(0, Math.min(Math.max(lineEnd, 0), 4096)).toString('latin1')
  const m = /^age-encryption\.org\/v1\n-> X25519 ([\w+/]{43})\n([\w+/]{43})\n--- ([\w+/]{43})$/.exec(text)
  if (!m) throw bad()
  const [share, box, mac] = m.slice(1).map((v) => Buffer.from(v, 'base64'))
  const mine = privateKey(identity)
  const shared = diffieHellman({ privateKey: mine, publicKey: publicKey(share) })
  let fileKey: Buffer
  try {
    fileKey = open(wrapKey(shared, share, rawPublic(mine)), Buffer.alloc(12), box)
  } catch {
    throw new Error('这把钥匙打不开这份备份。')
  }
  if (!timingSafeEqual(headerMac(fileKey, text.slice(0, text.lastIndexOf(' '))), mac)) throw bad()
  const start = lineEnd + 1
  const key = derive(fileKey, file.subarray(start, start + 16), 'payload')
  let n = 0
  for (let at = start + 16; ; at += CHUNK + TAG) {
    const last = at + CHUNK + TAG >= file.length
    try {
      yield open(key, counter(n++, last), file.subarray(at, at + CHUNK + TAG))
    } catch {
      throw bad()
    }
    if (last) return
  }
}
