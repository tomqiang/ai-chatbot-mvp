import { chapters, type Period, type Point } from './campaigns'
import { scene } from './territories'

const W = 1080, H = 780
const px = (lon:number) => 30*(lon-93)
const py = (lat:number) => 30*(46-lat)
const limit = (v:number) => Math.max(0,Math.min(1,v))
const ease = (v:number) => (1-Math.cos(Math.PI*limit(v)))/2
function surface() {
  const canvas = document.createElement('canvas')
  canvas.width=W; canvas.height=H
  return canvas.getContext('2d',{willReadFrequently:true})!
}

// Build a map once per event. The animation loop only composites prepared
// layers, camera motion, vector arrows and type, even on a high-DPI phone.
export function atlasFactory(image:HTMLImageElement, period:Period) {
  const temp = surface()
  temp.drawImage(image,0,0)
  const terrain = temp.getImageData(0,0,W,H).data
  const shake = new Int16Array(W*H)
  for (let i=0;i<shake.length;i++) {
    const x=i%W,y=(i/W)|0
    // Small deterministic displacement softens the deliberately schematic seams.
    const wiggle=(a:number,b:number)=>Math.round(2.8*Math.sin(a*.09+b*.05)+1.6*Math.cos(a*.19-b*.13)+Math.sin(a*.62+b*.42))
    shake[i]=wiggle(x,y)+W*wiggle(y,-x)
  }
  const cache = new Map<number, ReturnType<typeof build>>()
  function build(index:number) {
    const {zones,realms} = scene(period,chapters[period][index])
    temp.clearRect(0,0,W,H)
    temp.setTransform(30,0,0,-30,-93*30,46*30)
    for (const {owner,outline} of zones) {
      const id = 1+realms.findIndex(r=>r.name===owner)
      temp.fillStyle='rgb('+id*16+',0,0)'
      temp.fill(new Path2D(outline))
    }
    temp.resetTransform()
    const tags=temp.getImageData(0,0,W,H).data
    const cells=new Uint8Array(W*H)
    const colors=[[60,79,90],...realms.map(r=>r.color.slice(1).match(/../g)!.map(s=>parseInt(s,16)))]
    for(let i=0;i<cells.length;i++) {
      if(terrain[i*4+1]<128) continue
      const j=(i+shake[i])*4
      if (tags[j+3]>120) cells[i]=Math.round(tags[j]/16)
    }
    const base=surface(), borders=surface()
    const frame=base.createImageData(W,H), edge=borders.createImageData(W,H)
    const bytes=frame.data
    for(let i=0;i<cells.length;i++){
      const j=4*i, id=cells[i], land=terrain[j+1]>127
      const line=land && (cells[i-1]!==id || cells[i-W]!==id)
      const coast=land && (terrain[j-3]<128 || terrain[j+5]<128 || terrain[j-4*W+1]<128 || terrain[j+4*W+1]<128)
      const river=terrain[j+2]/255
      const light=Math.max(.57,Math.min(1.19,.86+(terrain[j]-206)*.013 + .048*Math.cos(i%W/97)))
      const rgb=colors[id]
      const shore=!land && (terrain[j+17]>127 || terrain[j-15]>127 || terrain[j+16*W+1]>127 || terrain[j-16*W+1]>127)
      bytes[j]   = land ? rgb[0]*light + (line?65:0)+river*13 : 6
      bytes[j+1] = land ? rgb[1]*light + (line?64:0)+river*39 : shore?56:36
      bytes[j+2] = land ? rgb[2]*light + (line?42:0)+river*78 : shore?78:56
      bytes[j+3] = 255
      if(coast) {bytes[j]+=20;bytes[j+1]+=38;bytes[j+2]+=38}
      if (line && !coast) {edge.data[j]=255;edge.data[j+1]=216;edge.data[j+2]=119;edge.data[j+3]=255}
    }
    base.putImageData(frame,0,0);borders.putImageData(edge,0,0)
    return {base:base.canvas,borders:borders.canvas,realms,cells}
  }
  function get(i:number) {
    if(!cache.has(i)) {
      if (cache.size>=3) cache.delete(cache.keys().next().value!)
      cache.set(i,build(i))
    }
    return cache.get(i)!
  }
  return function prepare(index:number) {
    const event=chapters[period][index]
    const now=get(index), before=get(Math.max(0,index-1))
    const from=before.realms.map(r=>r.color), to=now.realms.map(r=>r.color)
    const changes=surface(), diff=changes.createImageData(W,H)
    let reach=0
    const x=px(event.at[0]), y=py(event.at[1])
    for(let i=0;i<now.cells.length;i++) {
      const a=before.cells[i], b=now.cells[i]
      if (to[b-1]===from[a-1] || !b) continue
      reach=Math.max(reach,(i%W-x)**2+((i/W|0)-y)**2)
      const j=i*4
      diff.data[j]=255;diff.data[j+1]=221;diff.data[j+2]=136;diff.data[j+3]=190
    }
    changes.putImageData(diff,0,0)
    return {event,now,before,changes:changes.canvas,period,reach:Math.sqrt(reach)/30}
  }
}

export type Prepared = ReturnType<ReturnType<typeof atlasFactory>>
export type View = {zoom:number; dx:number; dy:number}
export const homeView:View = {zoom:1,dx:0,dy:0}

// Follow distance along a polyline, not a fixed time per segment.
export function trail(points:Point[],progress:number):Point[] {
  const distances=points.slice(1).map(([x,y],i)=>Math.hypot(x-points[i][0],y-points[i][1]))
  let left=limit(progress)*distances.reduce((a,b)=>a+b,0)
  const result=[points[0]]
  for(let i=0;i<distances.length;i++){
    const [x,y]=points[i], [u,v]=points[i+1]
    const k=limit(left/(distances[i]||1))
    result.push([x+(u-x)*k,y+(v-y)*k])
    left-=distances[i]
    if(left<=0) break
  }
  return result
}

export function renderEvent(canvas:HTMLCanvasElement, data:Prepared, progress:number, view:View, compare:boolean, reduced:boolean) {
  const {event,now,before,changes,period}=data
  const ctx=canvas.getContext('2d')!
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio)
  if (canvas.width!==Math.round(w*dpr) || canvas.height!==Math.round(h*dpr)) {
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  }
  ctx.setTransform(dpr,0,0,dpr,0,0)
  const t=reduced?1:progress
  const drift=Math.sin(t*Math.PI)**2
  const late=period==='three'
  const sx=Math.max(w/36,h/(26*1.12),Math.min(w/(late?31:26),h/(late?26:21))) *view.zoom*(1+drift*.055)
  const sy=sx*1.12
  const cx=Math.max(93+w/(2*sx),Math.min(129-w/(2*sx),(late?111.9:113.1)+view.dx+(event.at[0]-112)*.05*drift))
  const cy=Math.max(20+h/(2*sy),Math.min(46-h/(2*sy),(late?32.6:34.1)+view.dy+(event.at[1]-33)*.05*drift))
  const X=(x:number)=>w/2+(x-cx)*sx, Y=(y:number)=>h/2+(cy-y)*sy
  const place=([x,y]:Point):Point=>[X(x),Y(y)]
  const layer=(src:HTMLCanvasElement)=>ctx.drawImage(src,X(93),Y(46),36*sx,26*sy)
  ctx.fillStyle='#062438';ctx.fillRect(0,0,w,h)
  const [ax,ay]=place(event.at)
  const mix=ease((t-.33)/.43)
  if (mix===1) layer(now.base)
  else {
    layer(before.base)
    if (mix>0) {
      // A reveal radiating from the event marker is a transition between two
      // snapshots. It doesn't assign intermediate dates to individual places.
      ctx.save()
      ctx.globalAlpha=mix
      layer(now.base)
      const radius=(data.reach*sy+24)*mix
      ctx.beginPath();ctx.arc(ax,ay,radius,0,Math.PI*2);ctx.clip()
      ctx.globalAlpha=1
      layer(now.base)
      ctx.globalAlpha=(1-mix)*.7
      layer(changes)
      ctx.beginPath();ctx.arc(ax,ay,radius,0,Math.PI*2)
      ctx.clip()
      ctx.beginPath();ctx.arc(ax,ay,Math.max(0,radius-16),0,Math.PI*2);ctx.rect(0,0,w,h)
      ctx.clip('evenodd')
      ctx.globalAlpha=(1-mix)*.96
      layer(changes)
      ctx.restore()
    }
  }
  if (compare) {
    ctx.save()
    ctx.shadowBlur=3; ctx.shadowColor='#ffe596'
    layer(before.borders);layer(before.borders)
    ctx.restore()
  }
  ctx.lineWidth=.6;ctx.strokeStyle='#c9deec20';ctx.beginPath()
  for(let x=95;x<=125;x+=5){ctx.moveTo(X(x),0); ctx.lineTo(X(x),h)}
  for(let y=20;y<=45;y+=5){ctx.moveTo(0,Y(y)); ctx.lineTo(w,Y(y))}
  ctx.stroke()
  const shade=ctx.createRadialGradient(w/2,h/2,h*.16,w/2,h/2,Math.hypot(w,h)*.54)
  shade.addColorStop(0,'#020e1a00'); shade.addColorStop(.72,'#020e1a28'); shade.addColorStop(1,'#020e1ac9')
  ctx.fillStyle=shade;ctx.fillRect(0,0,w,h)

  const occupied:number[][]=[]
  const compact=w<550
  const size=compact?14:21
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineCap='round'
  ctx.font='600 '+(compact?12:14)+'px sans-serif'
  const tw=ctx.measureText(event.target).width+18
  const tx=Math.max(tw/2+5,Math.min(w-tw/2-5,ax))
  const ty=ay<58?ay+31:ay-32
  occupied.push([tx-tw/2-3,ty-14,tx+tw/2+3,ty+14],[ax-12,ay-12,ax+12,ay+12])
  const labels=mix<.5?before.realms:now.realms
  const source=mix<.5?before:now
  for(const [i,r] of labels.entries()){
    const [x,y]=place(r.anchor)
    const font=r.name.length>2?size-3:size
    const half=font*r.name.length/2+2
    ctx.font='bold '+font+'px "Songti SC","SimSun",serif'
    const changed=!(mix<.5?now:before).realms.some(b=>b.name===r.name)
    const free=(a:number,b:number)=>a>half+2 && b>font && a<w-half-2 && b<h-font &&
      !occupied.some(([l,u,m,n])=>a+half>l && a-half<m && b+font*.57>u && b-font*.57<n)
    for (let k=0;k<110;k++) {
      const distance=k?Math.sqrt(k)*.31*sx:0
      const a=x+Math.sin(k*2.4)*distance, b=y+Math.cos(k*2.4)*distance
      if (!free(a,b)) continue
      const at=Math.floor(px(cx+(a-w/2)/sx))+W*Math.floor(py(cy-(b-h/2)/sy))
      if (source.cells[at]!==i+1) continue
      occupied.push([a-half-2,b-font*.6,a+half+2,b+font*.6])
      ctx.globalAlpha=changed?Math.abs(mix*2-1):1
      ctx.lineWidth=3;ctx.strokeStyle='#021729a0';ctx.fillStyle='#fff8e8'
      ctx.strokeText(r.name,a,b); ctx.fillText(r.name,a,b)
      ctx.globalAlpha=1
      break
    }
  }

  for(const [i,route] of (event.routes||[]).entries()) {
    const travel=ease((t-.045-i*.05)/.51)
    const points=trail(route.map(place),travel)
    if(travel<.01) continue
    const [x,y]=points[points.length-1], [u,v]=points[points.length-2]
    const angle=Math.atan2(y-v,x-u)
    const ink=i?'#bdf3ff':'#ffe2a0'
    ctx.save()
    ctx.globalAlpha=1-ease((t-.72)/.28)*.23
    ctx.beginPath();points.forEach(([a,b])=>ctx.lineTo(a,b))
    ctx.strokeStyle='#201729b0';ctx.lineWidth=compact?4:6;ctx.stroke()
    ctx.shadowColor=ink;ctx.shadowBlur=7
    ctx.strokeStyle=ink;ctx.lineWidth=compact?2:3;ctx.stroke()
    ctx.shadowBlur=0;ctx.strokeStyle='#fff';ctx.lineWidth=1.5
    ctx.setLineDash([2,12]);ctx.lineDashOffset=-t*130;ctx.stroke()
    ctx.translate(x,y);ctx.rotate(angle);ctx.translate(-Math.min(9,Math.hypot(x-u,y-v)*.3),0)
    ctx.fillStyle=ink
    ctx.beginPath();ctx.moveTo(3,0);ctx.lineTo(-11,-6);ctx.lineTo(-8,0);ctx.lineTo(-11,6);ctx.closePath()
    ctx.setLineDash([]);ctx.lineWidth=1;ctx.strokeStyle='#352d21';ctx.stroke();ctx.fill()
    ctx.restore()
  }
  for(let i=0;i<2;i++) {
    const k=(t-.36)*2.35-i*.47
    if (k<=0 || k>=1) continue
    ctx.beginPath();ctx.arc(ax,ay,7+k*(compact?31:57),0,Math.PI*2)
    ctx.globalAlpha=1-k;ctx.lineWidth=2;ctx.strokeStyle='#fff2ac';ctx.stroke()
  }
  ctx.globalAlpha=1
  ctx.beginPath();ctx.arc(ax,ay,6,0,Math.PI*2);ctx.fillStyle='#fff3b8';ctx.fill()
  ctx.lineWidth=2;ctx.strokeStyle='#432319';ctx.stroke()
  ctx.fillStyle='#ffdf94';ctx.beginPath();ctx.roundRect(tx-tw/2,ty-12,tw,24,6);ctx.fill()
  ctx.fillStyle='#271b13';ctx.font='600 '+(compact?12:14)+'px sans-serif';ctx.fillText(event.target,tx,ty+1)
  return {sx,sy,hit(x:number,y:number) {
    const a=Math.floor(px(cx+(x-w/2)/sx)),b=Math.floor(py(cy-(y-h/2)/sy))
    if (a<0||b<0||a>=W||b>=H) return ''
    const here = now.realms[now.cells[a+b*W]-1]?.name
    const was = before.realms[before.cells[a+b*W]-1]?.name
    return was && was!==here ? was+' → '+(here || '未标示') : here || '未标示'
  }}
}
