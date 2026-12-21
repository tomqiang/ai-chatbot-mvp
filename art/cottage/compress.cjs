// Compress the separate attribute streams exported by Blender for these five untextured GLBs.
const { MeshoptEncoder } = require('meshoptimizer')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const ext = 'EXT_meshopt_compression'
function pack(file) {
  const b = fs.readFileSync(file)
  const start = 20 + b.readUInt32LE(12)
  const doc = JSON.parse(b.subarray(20, start))
  if (doc.extensionsUsed?.includes(ext)) return
  assert.equal(doc.buffers.length, 1)
  assert.equal(doc.accessors.length, doc.bufferViews.length)
  const chunks = []
  let offset = 0
  for (const [i, view] of doc.bufferViews.entries()) {
    const a = doc.accessors.find((a) => a.bufferView === i)
    const begin = start + 8 + (view.byteOffset || 0)
    const data = new Uint8Array(b.buffer, b.byteOffset + begin, view.byteLength)
    const mode = view.target === 34963 ? 'TRIANGLES' : 'ATTRIBUTES'
    const byteStride = data.length / a.count
    if (a.componentType === 5126) {
      // Sub-millimeter rounding on positions, retaining unit length normals.
      const values = new Float32Array(data.buffer, data.byteOffset, data.length / 4)
      if (a.min) {
        const round = (x) => Math.round(x * 8192) / 8192
        a.min = a.min.map(round)
        a.max = a.max.map(round)
        values.set(values.map(round))
      }
    }
    const result = MeshoptEncoder.encodeGltfBuffer(data, a.count, byteStride, mode)
    view.buffer = 1
    view.extensions = {
      [ext]: { buffer: 0, byteOffset: offset, byteLength: result.length, byteStride, count: a.count, mode },
    }
    const pad = Buffer.alloc(-result.length & 3)
    chunks.push(result, pad)
    offset += result.length + pad.length
  }
  doc.buffers.unshift({ byteLength: offset })
  doc.buffers[1].extensions = { [ext]: { fallback: true } }
  ;(doc.extensionsUsed ??= []).push(ext)
  ;(doc.extensionsRequired ??= []).push(ext)
  let json = Buffer.from(JSON.stringify(doc))
  json = Buffer.concat([json, Buffer.alloc(-json.length & 3, 32)])
  const header = Buffer.from(b.subarray(0, 20))
  header.writeUInt32LE(28 + json.length + offset, 8)
  header.writeUInt32LE(json.length, 12)
  const bin = Buffer.from(b.subarray(start, start + 8))
  bin.writeUInt32LE(offset)
  fs.writeFileSync(file, Buffer.concat([header, json, bin, ...chunks]))
}
MeshoptEncoder.ready.then(() => {
  for (const name of ['details', 'Together-Bubu', 'Together-Yier', 'Winter-Bubu', 'Winter-Yier'])
    pack('public/cottage/' + name + '.glb')
})
