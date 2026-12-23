import test from 'node:test'
import assert from 'node:assert/strict'
import { JPEG_PREFIX, LIMITS, coverProblem, downloadBlocked, formatSize, guessName, guessType, mapRole, pick, safeFileName, splitTags, sumWindow, uploadBlocked, uploadCost, type Asset } from '../features/blender/lib/library'
import { AssetFile } from '../features/blender/lib/schema'
import { readBlendThumb } from '../features/blender/lib/blendThumb'

const free = { mine: 0, others: 0, ops: 0, reads: 0, down: 0 }

test('uploads stop before the free plan runs out', () => {
  assert.equal(uploadBlocked(free, [LIMITS.bytes]), null)
  assert.match(uploadBlocked({ ...free, others: 1 }, [LIMITS.bytes]) ?? '', /空间不够/)
  assert.match(uploadBlocked({ ...free, mine: 600e6, others: 250e6 }, [30e6, 30e6]) ?? '', /只剩 50 MB/)
  assert.match(uploadBlocked({ ...free, others: null }, [1]) ?? '', /读不到/)
  assert.match(uploadBlocked({ ...free, ops: LIMITS.ops }, [1]) ?? '', /上传次数/)
  assert.equal(uploadCost(100e6), 1)
  assert.equal(uploadCost(200e6), 26)
})

test('downloads stop before the free plan runs out', () => {
  assert.equal(downloadBlocked(free, 86e6), null)
  assert.ok(downloadBlocked({ ...free, down: LIMITS.down - 1 }, 2))
  assert.ok(downloadBlocked({ ...free, reads: LIMITS.reads }, 1))
})

test('counters cover the last 31 days, today included', () => {
  const now = Date.parse('2026-12-31T12:00:00Z')
  const { total, old } = sumWindow({ '2026-12-31:ops': '2', '2026-12-01:ops': '3', '2026-11-30:ops': '50', '2026-12-05:down': '10' }, now)
  assert.deepEqual(total, { ops: 5, reads: 0, down: 10 })
  assert.deepEqual(old, ['2026-11-30:ops'])
})

test('maps, types and names come from the file names', () => {
  assert.equal(mapRole('old_wood_nor_gl_4k.exr'), 'normal')
  assert.equal(mapRole('metal_plate_diff_2k.jpg'), 'color')
  assert.equal(mapRole('Bricks_BaseColor.png'), 'color')
  assert.equal(mapRole('wood base color.png'), 'color')
  assert.equal(mapRole('Rock_AmbientOcclusion.png'), 'ao')
  assert.equal(mapRole('木板_粗糙度.png'), 'rough')
  assert.equal(mapRole('render.png'), null)
  assert.equal(mapRole('normal.blend'), null)
  assert.equal(guessType(['a_diff.png', 'a_rough.png']), 'material')
  assert.equal(guessType(['brick.png']), 'texture')
  assert.equal(guessType(['tree.glb', 'bark_diff.png', 'bark_nor.png']), 'model')
  assert.equal(guessType(['cabin.blend', 'render.png']), 'blend')
  assert.equal(guessName(['old_wood_nor_gl_4k.exr', 'old_wood_diff_4k.jpg']), 'old wood')
  assert.equal(guessName(['render.png', 'lake_cabin.blend']), 'lake cabin')
  assert.equal(guessName(['color.png']), 'color')
  assert.deepEqual(splitTags('木头，室外 #木头, wood'), ['木头', '室外', 'wood'])
})

test('stored file names keep their extension and only plain characters', () => {
  assert.equal(safeFileName('Lake House (final).blend'), 'Lake_House_final.blend')
  assert.equal(safeFileName('木屋.blend'), 'file.blend')
  assert.equal(safeFileName('木屋 v2.blend'), 'v2.blend')
  assert.equal(safeFileName('../../etc/passwd'), 'passwd')
  assert.equal(safeFileName('?x=1&y#.png'), 'x_1_y.png')
  assert.equal(safeFileName('README'), 'README')
  assert.equal(formatSize(312_400_000), '312 MB')
  assert.equal(formatSize(1_500_000), '1.5 MB')
  assert.equal(formatSize(900), '1 KB')
})

test('search looks at names, tags, notes and file names', () => {
  const asset = (id: string, extra: Partial<Asset>): Asset => ({ id, name: id, type: 'texture', tags: [], note: '', fav: false, files: [], cover: 0, createdAt: '2026-12-22T00:00:00Z', ...extra })
  const list = [asset('a', { tags: ['木头'] }), asset('b', { note: '木头地板', fav: true, createdAt: '2026-12-23T00:00:00Z' }), asset('c', { files: [{ id: 'f', name: 'Oak.png', size: 5, pathname: 'p' }] })]
  assert.deepEqual(pick(list, 'all', '木头', 'new').map((a) => a.id), ['b', 'a'])
  assert.deepEqual(pick(list, 'all', 'oak', 'new').map((a) => a.id), ['c'])
  assert.deepEqual(pick(list, 'fav', '', 'new').map((a) => a.id), ['b'])
  assert.deepEqual(pick(list, 'all', '', 'size').map((a) => a.id)[0], 'c')
})

test('a cover is checked before the files go up, not after', () => {
  const jpeg = JPEG_PREFIX + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)]).toString('base64')
  assert.equal(coverProblem(jpeg), null)
  assert.ok(coverProblem(JPEG_PREFIX + Buffer.alloc(200).toString('base64'))) // right prefix, not a JPEG
  assert.ok(coverProblem(JPEG_PREFIX + '/9j/')) // a JPEG header and nothing else
  assert.ok(coverProblem('data:image/png;base64,' + Buffer.alloc(200).toString('base64')))
  assert.ok(coverProblem(jpeg + 'A'.repeat(200_000)))
})

test('a stored file can only point inside the blender folder', () => {
  const good = { id: '12345678-1234-1234-1234-123456789012', name: 'oak.png', size: 5, pathname: 'blender/0123456789abcdef/12345678-1234-1234-1234-123456789012/oak.png' }
  assert.equal(AssetFile.safeParse(good).success, true)
  for (const pathname of ['workout/0123456789abcdef/photo.jpg', 'blender/../workout/photo.jpg', 'blender/0123456789abcdef/../../etc/passwd', 'p'])
    assert.equal(AssetFile.safeParse({ ...good, pathname }).success, false, pathname)
  assert.equal(AssetFile.safeParse({ ...good, size: -1 }).success, false)
})

// A 2x2 picture, bottom row first as Blender writes it.
const rows = [1, 1, 1, 255, 2, 2, 2, 255, 3, 3, 3, 255, 4, 4, 4, 255]
function blend(header: string, block: (code: string, data: Buffer) => Buffer, height = 2) {
  const size = Buffer.alloc(8)
  size.writeInt32LE(2, 0)
  size.writeInt32LE(height, 4)
  const all = Buffer.concat([Buffer.from(header), block('REND', Buffer.alloc(72)), block('TEST', Buffer.concat([size, Buffer.from(rows)])), block('GLOB', Buffer.alloc(16))])
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer
}
const oldBlock = (code: string, data: Buffer) => {
  const head = Buffer.alloc(24)
  head.write(code)
  head.writeInt32LE(data.length, 4)
  return Buffer.concat([head, data])
}
const newBlock = (code: string, data: Buffer) => {
  const head = Buffer.alloc(32)
  head.write(code)
  head.writeBigInt64LE(BigInt(data.length), 16)
  return Buffer.concat([head, data])
}

test('the picture inside a .blend file is read, old format and new', () => {
  for (const file of [blend('BLENDER-v405', oldBlock), blend('BLENDER17-01v0503', newBlock)]) {
    const thumb = readBlendThumb(file)
    assert.equal(thumb?.width, 2)
    assert.deepEqual(Array.from(thumb!.pixels), [...rows.slice(8), ...rows.slice(0, 8)])
  }
})

test('a .blend file without a readable picture gives none', () => {
  assert.equal(readBlendThumb(new Uint8Array([0x28, 0xb5, 0x2f, 0xfd, ...new Array(60).fill(0)]).buffer), null)
  assert.equal(readBlendThumb(blend('BLENDER-v405', oldBlock, 900)), null)
  assert.equal(readBlendThumb(new ArrayBuffer(4)), null)
})
