// Run manually from the repo root: node scripts/earth-data.mjs [directory-of-cached-responses]
// EarthByte GPlates Web Service, Müller et al. (2022). No service calls in the app.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { Matrix4, Quaternion, Vector3 } from 'three'

const towns = {
  北京: [116.4,39.9], 上海: [121.47,31.23], 西雅图: [-122.33,47.61], 纽约: [-74.01,40.71],
  里约热内卢: [-43.17,-22.91], 开普敦: [18.42,-33.92], 新德里: [77.21,28.61], 悉尼: [151.21,-33.87],
  伦敦: [-0.13,51.51], 开罗: [31.24,30.04], 东京: [139.69,35.68], 成都: [104.07,30.67],
}
const positions = Object.values(towns)
const axis = n => positions.map(p => p[n]).join(',')
const cache = process.argv[2]
async function read(age, points) {
  const path = cache && join(cache, (points ? 'towns' : '') + age + '.json')
  if (path && existsSync(path)) return JSON.parse(readFileSync(path,'utf8'))
  const method = points ? 'reconstruct_points' : 'coastlines'
  const response = await fetch('https://gws.gplates.org/reconstruct/' + method + '/?time=' + age +
    '&model=MULLER2022' + (points ? '&lons=' + axis(0) + '&lats=' + axis(1) : ''))
  if (!response.ok) throw Error(response.statusText)
  const data = await response.json()
  if (path) writeFileSync(path, JSON.stringify(data))
  return data
}

const deg = Math.PI / 180
function vector([lon, lat]) {
  const c = Math.cos(lat * deg)
  return new Vector3(c * Math.sin(lon * deg), Math.sin(lat * deg), c * Math.cos(lon * deg))
}

// A rigid rotation preserves distances. The service omits younger features in
// older frames and doesn't supply IDs. Match a ring by its vertex count and
// verify the fitted rotation against every vertex before accepting it.
function basis(ring, end) {
  const x = ring[0]
  const z = new Vector3().crossVectors(x, ring[end]).normalize()
  return new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z)
}
function rotation(base, ring) {
  const q = new Quaternion().setFromRotationMatrix(basis(ring, base.end).multiply(base.inverse)).normalize()
  const v = new Vector3()
  if (!base.ring.every((p, i) => v.copy(p).applyQuaternion(q).distanceToSquared(ring[i]) < 1e-9)) return null
  return q.toArray().map(a => +a.toFixed(6))
}

// Douglas-Peucker on unit vectors, keeping small peninsulas and the dateline.
function simplify(points) {
  const line = new Vector3(), v = new Vector3()
  const output = []
  function visit(a, b) {
    line.subVectors(points[b], points[a])
    const length = line.lengthSq() || 1
    let error = (0.095 * deg) ** 2, index = -1
    for (let i = a + 1; i < b; i++) {
      v.subVectors(points[i], points[a])
      const t = Math.max(0, Math.min(1, v.dot(line) / length))
      const dist = v.addScaledVector(line, -t).lengthSq()
      if (dist > error) { error = dist; index = i }
    }
    if (index < 0) output.push(...points[a].toArray().map(c => Math.round(c * 100000)))
    else { visit(a, index); visit(index, b) }
  }
  visit(0, points.length - 1)
  return output
}

const tracks = [], locations = []
for (let age = 0; age <= 200; age += 20) {
  const { features } = await read(age, false)
  const { coordinates } = await read(age, true)
  if (coordinates.length !== positions.length || !coordinates.every(p => p?.length === 2 && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90)) throw Error('Invalid city coordinates')
  locations.push(coordinates)
  const bySize = new Map()
  for (const { geometry } of features) {
    if (geometry.type !== 'Polygon') throw Error(geometry.type)
    const coords = geometry.coordinates[0]
    if (!bySize.has(coords.length)) bySize.set(coords.length, [])
    bySize.get(coords.length).push(coords.map(vector))
  }
  for (const track of tracks) {
    if (track.start + track.frames.length !== age / 20) continue
    const candidates = bySize.get(track.ring.length) ?? []
    for (const ring of candidates) {
      const q = rotation(track, ring)
      if (q) {
        track.frames.push(q)
        candidates.splice(candidates.indexOf(ring), 1)
        break
      }
    }
  }
  // A dateline cut can create new rings. Keep them at the nearest keyframe.
  for (const ring of [...bySize.values()].flat()) {
    let end = 0
    ring.forEach((p, i) => { if (p.distanceToSquared(ring[0]) > ring[end].distanceToSquared(ring[0])) end = i })
    if (ring[0].distanceTo(ring[end]) < 0.45 * deg) continue
    const points = simplify(ring)
    if (points.length >= 9) tracks.push({ start: age / 20, ring, end, points, inverse: basis(ring, end).transpose(), frames: [[0,0,0,1]] })
  }
  const matched = tracks.filter(t => t.start + t.frames.length === age / 20 + 1)
  console.log(age, matched.length, 'rings,', matched.reduce((n,t) => n+t.points.length / 3,0), 'vertices')
  if (matched.length < tracks.length / 2) throw Error('Insufficient matching coastlines')
}
mkdirSync('public/earth', {recursive:true})
writeFileSync('public/earth/plates.json', JSON.stringify({
  cities: Object.keys(towns), locations, tracks: tracks.map(({start, points, frames}) => ({start, points, frames})),
}) + '\n')
