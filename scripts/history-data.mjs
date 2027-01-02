// node scripts/history-data.mjs [optional directory of downloaded GeoJSON files named <year>.json]
// Historical Basemaps is a separate GPL-3.0 dataset. Keep its license with the maps.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const source = 'https://raw.githubusercontent.com/aourednik/historical-basemaps/2bc211ee968eef5706857a171e68c199ae47c80f/'
const folder = 'public/earth/history'
mkdirSync(folder, { recursive: true })

async function get(file, local) {
  if (process.argv[2]) return readFileSync(join(process.argv[2],local), 'utf8')
  const result = await fetch(source + file)
  if (!result.ok) throw Error(file + ' ' + result.status)
  return result.text()
}

// Use the same grid for adjacent polygons. Remove consecutive duplicates
// and collinear points so a shared border stays aligned on both sides.
function ring(points) {
  const line = []
  for (const [lon,lat] of points) {
    const x = Math.round(lon * 10), y = Math.round(lat * 10)
    const n = line.length
    if (x === line[n-2] && y === line[n-1]) continue
    if (n >= 4 && (x-line[n-2]) * (line[n-1]-line[n-3]) === (y-line[n-1]) * (line[n-2]-line[n-4])) line.length -= 2
    line.push(x,y)
  }
  if (line[0] === line.at(-2) && line[1] === line.at(-1)) line.length -= 2
  return line
}

writeFileSync(join(folder,'LICENSE.txt'), await get('LICENSE','license.txt'))
for (const year of [-500,-300,-100,100,300,600,800,1100,1300,1500,1800,1900,2010]) {
  const key = year < 0 ? 'bc' + -year : year
  const raw = JSON.parse(await get('geojson/world_' + key + '.geojson',key + '.json'))
  const regions = []
  for (const {properties,geometry} of raw.features) {
    if (geometry.type !== 'MultiPolygon') throw Error(geometry.type)
    const parts = []
    for (const polygon of geometry.coordinates) {
      const [outer,...holes] = polygon.map(ring)
      if (outer.length >= 6) parts.push([outer,...holes.filter(h => h.length >= 6)])
    }
    if (parts.length) regions.push({ name: properties.NAME?.trim() || '', parts })
  }
  writeFileSync(join(folder,year + '.json'), JSON.stringify({year, regions}) + '\n')
}
