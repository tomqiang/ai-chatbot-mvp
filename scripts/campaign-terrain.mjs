// node scripts/campaign-terrain.mjs <folder containing SR_50M.tif, 50m_land.json, 10m_rivers_lake_centerlines.json>
// Natural Earth, public domain. Store relief, land mask and river coverage as R/G/B channels.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
// Offline generation only. Install sharp separately or supply it via NODE_PATH.
const sharp = createRequire(import.meta.url)('sharp')

const path = name => join(process.argv[2],name)
const file = name => JSON.parse(readFileSync(path(name + '.json'),'utf8')).features
const width=1080, height=780
const relief = await sharp(path('SR_50M.tif')).extract({left:8190,top:1320,width,height}).greyscale().raw().toBuffer()
const project = ([x,y]) => [Math.round((x-93)*300)/10, Math.round((46-y)*300)/10]
const lines = (rings,close) => rings.map(points=>'M'+points.map(project).join(' ')+(close?'Z':'')).join(' ')
const mask = body=>sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="780">'+body+'</svg>')).ensureAlpha().extractChannel('alpha').raw().toBuffer()
const near = r=>r.some(([x,y])=>x>=92 && x<=130 && y>=19 && y<=47)
const land = await mask(file('50m_land').filter(f=>near(f.geometry.coordinates[0])).map(f=>'<path fill-rule="evenodd" d="'+lines(f.geometry.coordinates,true)+'"/>').join(''))
const main = ['Yangtze','Chang Jiang','Huang']
const rivers = await mask(file('10m_rivers_lake_centerlines').flatMap(({properties,geometry})=>{
  if (!geometry || ![...main,'Wei','Huai','Xiang','Han','Gan','Min','Jialing','Fen','Jinsha','Xi'].includes(properties.name)) return []
  const parts=geometry.coordinates.filter(near)
  return parts.length ? ['<path fill="none" stroke="white" stroke-width="'+(main.includes(properties.name)?1.65:.85)+'" d="'+lines(parts,false)+'"/>'] : []
}).join(''))
const pixels=Buffer.alloc(width*height*3)
for (let i=0;i<width*height;i++) {
  pixels[i*3]=relief[i]
  pixels[i*3+1]=land[i]
  pixels[i*3+2]=rivers[i]
}
await sharp(pixels,{raw:{width,height,channels:3}}).png({compressionLevel:9}).toFile('public/earth/basins.png')
