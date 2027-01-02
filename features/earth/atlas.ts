import { cities, isCapital, type Era } from './history'

export type Atlas = { year: number; regions: {name: string; parts: number[][][]}[] }
export type Camera = { x: number; y: number; span: number }
export const asia: Camera = { x: 109, y: 35, span: 65 }
export const world: Camera = { x: 0, y: 13, span: 360 }
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max,v))
export function cameraAt(x:number, y:number, span:number): Camera {
  const width = clamp(span, 18, 360)
  return {x:clamp(x,-180+width/2,180-width/2), y:clamp(y,-75,75), span:width}
}

const names: Record<string,string> = {
  'Zhou states':'周代列国', Qin:'秦国', 'Han Empire':'西汉', Han:'东汉', Jin:'西晋', 'Sui Empire':'隋',
  'Tang Empire':'唐', 'Song Empire':'北宋', 'Great Khanate':'元', 'Ming Chinese Empire':'明',
  'Qing Empire':'清', 'Manchu Empire':'清', China:'中国', Xiongnu:'匈奴', 'Southern Xiongnu':'南匈奴',
  'Tibetan Empire':'吐蕃', Tibet:'西藏地区', 'Nan Chao':'南诏', Liao:'辽', Xixia:'西夏', Uyghurs:'回鹘',
  Parhae:'渤海', Göktürks:'突厥', Koguryo:'高句丽', Paekche:'百济', Silla:'新罗', Silia:'新罗', Yamato:'大和', Palas:'波罗王朝',
  Japan:'日本', Korea:'朝鲜半岛', 'Imperial Japan':'日本', 'Imperial Japan (Fujiwara)':'日本', 'Shogun Japan (Kamakura)':'日本',
  'Đại Việt':'大越', 'Khmer Empire':'高棉帝国', 'Chagatai Khanate':'察合台汗国', 'Khanate of the Golden Horde':'金帐汗国',
  Ilkhanate:'伊儿汗国', 'Sultanate of Delhi':'德里苏丹国', 'Ptolemaic Kingdom':'托勒密王国',
  'Achaemenid Empire':'波斯帝国', Parthia:'安息', 'Parthian Empire':'安息', 'Roman Republic':'罗马共和国',
  'Roman Empire':'罗马帝国', 'Eastern Roman Empire':'东罗马帝国', 'Byzantine Empire':'拜占庭帝国',
  'Abbasid Caliphate':'阿拔斯王朝', 'Carolingian Empire':'加洛林帝国', 'Mamluke Sultanate':'马穆鲁克苏丹国',
  'Holy Roman Empire':'神圣罗马帝国', 'Inca Empire':'印加帝国', 'Aztec Empire':'阿兹特克帝国',
  'Ottoman Empire':'奥斯曼帝国', 'Russian Empire':'俄罗斯帝国', 'British Raj':'英属印度',
  'United States of America':'美国', 'United States':'美国', 'United Kingdom':'英国', England:'英格兰', France:'法国',
  Italy:'意大利', Germany:'德国', Spain:'西班牙', Portugal:'葡萄牙', Brazil:'巴西', Egypt:'埃及', Australia:'澳大利亚',
  Russia:'俄罗斯', India:'印度', Canada:'加拿大', Mongolia:'蒙古国', Mongols:'蒙古诸部', Mexico:'墨西哥', Argentina:'阿根廷', Turkey:'土耳其',
  Sweden:'瑞典', Nepal:'尼泊尔', Bundelkhand:'本德尔坎德', Norway:'挪威', Poland:'波兰', 'Frankish Kingdom':'法兰克王国',
  'Korea, Republic of':'韩国','Korea, Democratic People\'s Republic of':'朝鲜', Thailand:'泰国', Vietnam:'越南',
  Burma:'缅甸', Laos:'老挝', Pakistan:'巴基斯坦', Kazakhstan:'哈萨克斯坦', Indonesia:'印度尼西亚',
  'New Zealand':'新西兰', Iran:'伊朗', 'South Africa':'南非', 'Saudi Arabia':'沙特阿拉伯', Greenland:'格陵兰',
}
export function displayName(key:string, year:number) {
  if (year === 1100 && key === 'Nan Chao') return '大理'
  if (year === 1100 && key === 'Korea') return '高丽'
  if (year === 2010 && key === 'Zaire') return '刚果（金）'
  return names[key] || key
}
const palette = ['#74545a','#545d8a','#416780','#715883','#3a726f','#77664a','#586d52','#775043','#436086']
function color(name:string) {
  let hash = 0
  for (const ch of name) hash = (hash*31 + ch.charCodeAt(0)) | 0
  return palette[Math.abs(hash) % palette.length]
}

export function drawMap(canvas:HTMLCanvasElement, map:Atlas, reference:Atlas | undefined, era:Era, view:Camera, focus:string) {
  const ctx = canvas.getContext('2d')!
  const w = canvas.clientWidth, h = canvas.clientHeight, pixel = Math.min(devicePixelRatio,2)
  canvas.width = w*pixel
  canvas.height = h*pixel
  ctx.scale(pixel,pixel)
  const sx = w/view.span
  const sy = view.span > 240 ? Math.min(sx*1.12,h/165) : sx*1.18
  const X = (lon:number) => (lon-view.x)*sx+w/2
  const Y = (lat:number) => (view.y-lat)*sy+h/2
  const paths: {name:string;path:Path2D}[] = []
  const labels: {name:string;area:number;x:number;y:number;path:Path2D}[] = []
  const markers: {name:string;x:number;y:number;left:number;right:number;top:number}[] = []
  const occupied: number[][] = []
  const available = (x:number,y:number,width:number,height:number) => x>3 && y>3 && x+width<w-3 && y+height<h-3 &&
    !occupied.some(([l,t,r,b]) => x<r && x+width>l && y<b && y+height>t)
  const background = ctx.createLinearGradient(0,0,w,h)
  background.addColorStop(0,'#112f48')
  background.addColorStop(1,'#061525')
  ctx.fillStyle = background
  ctx.fillRect(0,0,w,h)

  function polygons(layer:Atlas, overlay:boolean) {
    ctx.lineJoin = 'round'
    ctx.setLineDash(overlay ? [5,4] : [])
    ctx.lineWidth = overlay ? 1.6 : era.region ? 0.8 : 0.5
    for (const {name,parts} of layer.regions) {
      if (overlay && !name) continue
      const primary = name === era.region
      ctx.fillStyle = !era.region || !name ? '#30495b' : primary ? '#20857e' : color(name)
      ctx.strokeStyle = overlay ? '#ffcf70' : !era.region ? '#30495b' : primary ? '#9bfff3' : '#aecde681'
      for (const rings of parts) {
        let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
        const path = new Path2D()
        for (const ring of rings) {
          for (let i=0;i<ring.length;i+=2) {
            const x = X(ring[i]/10), y = Y(ring[i+1]/10)
            if (i) path.lineTo(x,y)
            else path.moveTo(x,y)
            left = Math.min(left,x); right = Math.max(right,x)
            top = Math.min(top,y); bottom = Math.max(bottom,y)
          }
          path.closePath()
        }
        if (right<0 || left>w || top>h || bottom<0) continue
        if (!overlay) {
          ctx.fill(path,'evenodd')
          if (era.region) {
            paths.push({name,path})
            if (name && names[name] && (right-left)>42 && (bottom-top)>26) {
              labels.push({name, area:(right-left)*(bottom-top),x:(left+right)/2,y:(top+bottom)/2,path})
            }
          }
        }
        ctx.stroke(path)
      }
    }
    ctx.setLineDash([])
  }
  polygons(map,false)
  const step = view.span < 90 ? 10 : 30
  ctx.strokeStyle = '#d1f1ff1a'
  ctx.lineWidth = 0.6
  ctx.beginPath()
  for (let a=-180;a<=180;a+=step) { ctx.moveTo(X(a),0); ctx.lineTo(X(a),h) }
  for (let a=-90;a<=90;a+=step) { ctx.moveTo(0,Y(a)); ctx.lineTo(w,Y(a)) }
  ctx.stroke()
  if (reference && era.region && reference.year !== era.year) polygons(reference,true)

  const candidates = cities.filter(c => c.records[era.year]).sort((a,b) => {
    const rank = (c:typeof a) => focus===c.name ? 2 : Number(isCapital(c.records[era.year][1]))
    return rank(b)-rank(a)
  })
  const list: typeof candidates = []
  for (const c of candidates) {
    // Keep the tracked city and capitals legible at low zoom.
    if (list.some(other => Math.hypot((c.lon-other.lon)*sx,(c.lat-other.lat)*sy) < 14)) continue
    list.push(c)
  }
  ctx.font = 'bold ' + (w<500 ? 12 : 14) + 'px sans-serif'
  ctx.textBaseline = 'middle'
  occupied.push([w-226,0,w,60])
  for (const c of list) {
    const x = X(c.lon), y = Y(c.lat)
    occupied.push([x-7,y-7,x+7,y+7])
  }
  for (const c of list) {
    const [name,role] = c.records[era.year]
    const x = X(c.lon), y = Y(c.lat)
    if (x<0 || x>w || y<0 || y>h) continue
    const capital = isCapital(role), active = focus === c.name
    const width = ctx.measureText(name).width+12
    const hue = capital ? '#ffdc88' : '#f4fbff'
    const marker = {name:c.name,x,y,left:x-6,right:x+6,top:y-11}
    markers.push(marker)
    ctx.fillStyle = hue
    ctx.strokeStyle = '#132333'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(x,y,capital || active ? 5 : 3.5,0,Math.PI*2)
    ctx.fill(); ctx.stroke()
    if (active || capital) {
      ctx.beginPath();ctx.arc(x,y,8,0,Math.PI*2);ctx.strokeStyle=hue;ctx.stroke()
    }
    if (view.span > 180 && !active && !capital) continue
    for (const [l,t] of [[x+10,y-11],[x-width-10,y-11],[x-width/2,y+10],[x-width/2,y-33],[x+8,y+8],[x-width-8,y-30]]) {
      if (!available(l,t,width,22)) continue
      occupied.push([l-6,t-4,l+width+6,t+26])
      Object.assign(marker,{left:l,right:l+width,top:t})
      ctx.fillStyle = active ? '#ffdc88' : '#081722e6'
      ctx.beginPath();ctx.roundRect(l,t,width,22,5);ctx.fill()
      ctx.fillStyle = active ? '#0c2034' : hue
      ctx.fillText(name,l+6,t+12)
      break
    }
  }
  ctx.textAlign = 'center'
  ctx.lineWidth = 3
  ctx.strokeStyle = '#102133a6'
  const used = new Set<string>()
  for (const {name,area,x,y,path} of labels.sort((a,b)=>b.area-a.area)) {
    if (used.has(name)) continue
    const label = displayName(name,era.year)
    const size = name === era.region ? 19 : area>18000 ? 15 : 12
    ctx.font = '600 '+size+'px sans-serif'
    const width = ctx.measureText(label).width + 8
    for (const [dx,dy] of [[0,0],[0,-30],[0,30],[-40,0],[40,0],[-60,30],[60,-30],[0,60],[0,-60]]) {
      const u = x+dx, v = y+dy
      if (!available(u-width/2,v-12,width,24) || !ctx.isPointInPath(path,u*pixel,v*pixel,'evenodd')) continue
      if (!ctx.isPointInPath(path,(u-width*0.35)*pixel,v*pixel,'evenodd') || !ctx.isPointInPath(path,(u+width*0.35)*pixel,v*pixel,'evenodd')) continue
      ctx.fillStyle = name === era.region ? '#dcffec' : '#e0ebed'
      ctx.strokeText(label,u,v);ctx.fillText(label,u,v)
      occupied.push([u-width/2-6,v-16,u+width/2+6,v+16])
      used.add(name)
      break
    }
  }
  ctx.resetTransform()
  paths.reverse()
  return {sx, sy, hit(x:number,y:number) {
    const city = markers.find(m => x>=m.left && x<=m.right && y>=m.top && y<=m.top+22) ||
      markers.find(m => Math.hypot(m.x-x,m.y-y)<10)
    const region = paths.find(p => ctx.isPointInPath(p.path,x,y,'evenodd'))
    return {city:city?.name, region:region?.name}
  }}
}
