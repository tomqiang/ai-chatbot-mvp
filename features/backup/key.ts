// 备份用的一对钥匙，写法和开源工具 age 一样（https://age-encryption.org）。
//   age1…             公开的，填在 Vercel 里，只能上锁
//   AGE-SECRET-KEY-1… 私有的，只在本人手里，能开锁
// 浏览器和服务器共用，不能引用 node 的模块。

const CHARS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
const PUBLIC = 'age'
const PRIVATE = 'age-secret-key-'

function checksum(values: number[]): number {
  let sum = 1
  for (const v of values) {
    const top = sum >>> 25
    sum = ((sum & 0x1ffffff) << 5) ^ v
    ;[0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3].forEach((g, i) => {
      if ((top >>> i) & 1) sum ^= g
    })
  }
  return sum
}
const spread = (name: string) => [...[...name].map((c) => c.charCodeAt(0) >> 5), 0, ...[...name].map((c) => c.charCodeAt(0) & 31)]

function regroup(input: Iterable<number>, from: number, to: number, pad: boolean): number[] | null {
  const out: number[] = []
  let bits = 0
  let held = 0
  for (const v of input) {
    held = (held << from) | v
    bits += from
    while (bits >= to) {
      bits -= to
      out.push((held >>> bits) & ((1 << to) - 1))
    }
    held &= (1 << bits) - 1
  }
  if (pad) {
    if (bits) out.push((held << (to - bits)) & ((1 << to) - 1))
  } else if (bits >= from || held) return null
  return out
}

function encode(name: string, bytes: Uint8Array): string {
  const data = regroup(bytes, 8, 5, true)!
  const sum = checksum([...spread(name), ...data, 0, 0, 0, 0, 0, 0]) ^ 1
  return name + '1' + [...data, ...[0, 1, 2, 3, 4, 5].map((i) => (sum >>> (5 * (5 - i))) & 31)].map((v) => CHARS[v]).join('')
}

function decode(name: string, text: string): Uint8Array | null {
  const value = text.trim()
  if (value !== value.toLowerCase() && value !== value.toUpperCase()) return null
  const lower = value.toLowerCase()
  if (!lower.startsWith(name + '1')) return null
  const data = [...lower.slice(name.length + 1)].map((c) => CHARS.indexOf(c))
  if (data.length < 6 || data.includes(-1) || checksum([...spread(name), ...data]) !== 1) return null
  const bytes = regroup(data.slice(0, -6), 5, 8, false)
  return bytes?.length === 32 ? new Uint8Array(bytes) : null
}

export const publicText = (bytes: Uint8Array) => encode(PUBLIC, bytes)
export const privateText = (bytes: Uint8Array) => encode(PRIVATE, bytes).toUpperCase()
/** 抄错一个字也认得出来：不对就是 null。 */
export const readPublic = (text: string) => decode(PUBLIC, text)
export const readPrivate = (text: string) => decode(PRIVATE, text)
