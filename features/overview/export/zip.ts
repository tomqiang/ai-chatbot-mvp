import { deflateRawSync } from 'node:zlib'

// 一个够用的 zip：一份一份地写，内存里不留整包。文件名用 UTF-8。
export interface ZipFile {
  name: string
  data: string | Uint8Array
}

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export async function* zip(files: Iterable<ZipFile> | AsyncIterable<ZipFile>, at = new Date()): AsyncGenerator<Uint8Array> {
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1)
  const day = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate()
  const index: Buffer[] = []
  let offset = 0
  let count = 0
  for await (const file of files) {
    const raw = Buffer.from(typeof file.data === 'string' ? new TextEncoder().encode(file.data) : file.data)
    const packed = deflateRawSync(raw)
    const small = packed.length < raw.length
    const body = small ? packed : raw
    const name = Buffer.from(file.name, 'utf8')
    // 两处头里一样的那一段：版本、UTF-8 标记、压缩方法、时间、校验、大小、名字长度
    const common = Buffer.alloc(26)
    common.writeUInt16LE(20, 0)
    common.writeUInt16LE(0x0800, 2)
    common.writeUInt16LE(small ? 8 : 0, 4)
    common.writeUInt16LE(time, 6)
    common.writeUInt16LE(day, 8)
    common.writeUInt32LE(crc32(raw), 10)
    common.writeUInt32LE(body.length, 14)
    common.writeUInt32LE(raw.length, 18)
    common.writeUInt16LE(name.length, 22)
    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), common, name])
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(offset, 10)
    index.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, tail, name]))
    offset += local.length + body.length
    count++
    yield local
    yield body
  }
  const table = Buffer.concat(index)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(count, 8)
  end.writeUInt16LE(count, 10)
  end.writeUInt32LE(table.length, 12)
  end.writeUInt32LE(offset, 16)
  yield table
  yield end
}
