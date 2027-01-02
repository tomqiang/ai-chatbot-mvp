'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Loading, Trouble } from '@/shared/ui/States'
import Link from 'next/link'
import { cities, eras, nearest, stops, yearText } from './history'
import { asia, world, cameraAt, displayName, drawMap, type Atlas, type Camera } from './atlas'
import shared from './earth.module.css'
import s from './history.module.css'

const maps = new Map<number,Promise<Atlas>>()
function load(year:number) {
  let pending = maps.get(year)
  if (!pending) {
    pending = fetch('/earth/history/' + year + '.json').then(async response => {
      if (!response.ok) throw Error()
      const value:Atlas = await response.json()
      if (value.year !== year || !value.regions?.length) throw Error()
      return value
    }).catch(error => { maps.delete(year); throw error })
    maps.set(year,pending)
  }
  return pending
}

const borderYears = eras.filter(e => e.region)
const tracks = cities.filter(c => Object.keys(c.records).length > 1)
const title = (year:number) => eras.find(e=>e.year===year)?.name + ' · ' + yearText(year)
const shortTitle = (year:number) => title(year).replace('公元前 ', '前').replace(' 年', '年')

export function Civilization() {
  const [year,setYear] = useState(800)
  const [city,setCity] = useState('')
  const [view,setView] = useState<Camera>(asia)
  const [playing,setPlaying] = useState(false)
  const [compare,setCompare] = useState(0)
  const [picked,setPicked] = useState('')
  const [region,setRegion] = useState('')
  const [layers,setLayers] = useState<Atlas[]>([])
  const [failed,setFailed] = useState(false)
  const [retry,setRetry] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const drawing = useRef<ReturnType<typeof drawMap>>()
  const drag = useRef<{x:number;y:number;view:Camera;id:number;moved:boolean}>()
  const list = stops(city)
  const index = list.findIndex(e=>e.year===year)
  const era = list[index]
  const selected = cities.find(c=>c.name===(picked || city))
  const record = selected?.records[year]
  const previous = selected && [...eras].reverse().find(e=>e.year < year && selected.records[e.year])
  const base = era.region ? year : 2010
  const overlay = era.region && compare !== year ? compare : 0
  const ready = layers[0]?.year===base && (layers[1]?.year || 0)===overlay
  const last = list.length-1
  const next = list[index+1]

  useEffect(()=>{
    let current = true
    setFailed(false)
    Promise.all(overlay ? [load(base),load(overlay)] : [load(base)]).then(result=>{
      if (current) setLayers(result)
    }).catch(()=>{
      if (current) { setFailed(true); setPlaying(false) }
    })
    return ()=>{current=false}
  },[base,overlay,retry])

  useEffect(()=>{
    const el = canvas.current
    if (!el || !ready) return
    let frame = 0
    const paint = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(()=>{
        drawing.current = drawMap(el,layers[0],layers[1],era,view,picked || city)
      })
    }
    const observer = new ResizeObserver(paint)
    observer.observe(el)
    paint()
    return ()=>{observer.disconnect();cancelAnimationFrame(frame)}
  },[ready,layers,era,view,picked,city])

  useEffect(()=>{
    if (!playing || !ready) return
    if (!next) { setPlaying(false); return }
    void load(next.region ? next.year : 2010).catch(()=>{})
    const timer = window.setInterval(()=>{
      if (!document.hidden) setYear(next.year)
    },3400)
    return ()=>window.clearInterval(timer)
  },[playing,ready,next])

  function go(value:number) {
    setPlaying(false); setPicked(''); setRegion(''); setYear(value)
  }
  function center(camera:Camera) {
    setView(camera); setRegion(''); setPicked('')
  }
  function track(name:string) {
    const c = cities.find(t=>t.name===name)
    setCity(name)
    go(nearest(stops(name),year).year)
    center(c ? cameraAt(c.lon,c.lat,40) : asia)
  }
  function zoom(factor:number) {
    setView(v=>cameraAt(v.x,v.y,v.span*factor))
  }
  function pan(e:PointerEvent<HTMLCanvasElement>) {
    const d = drag.current, map = drawing.current
    if (!d || !map || d.id!==e.pointerId) return
    const dx = e.clientX-d.x, dy = e.clientY-d.y
    if (Math.hypot(dx,dy) < 4 && !d.moved) return
    d.moved=true
    setView(cameraAt(d.view.x-dx/map.sx,d.view.y+dy/map.sy,d.view.span))
  }
  function inspect(e:PointerEvent<HTMLCanvasElement>) {
    if (drag.current?.id !== e.pointerId || drag.current.moved || !drawing.current) return
    const rect = e.currentTarget.getBoundingClientRect()
    const hit = drawing.current.hit(e.clientX-rect.left,e.clientY-rect.top)
    setPlaying(false)
    setPicked(hit.city || '')
    setRegion(hit.city ? '' : hit.region ? displayName(hit.region,year) : era.region ? '此处未标注政权或文化区' : '')
  }

  return <main className={s.stage}>
    <div className={s.controls}>
      <label>追踪城市
        <select aria-label="追踪城市" value={city} onChange={e=>track(e.target.value)}>
          <option value="">全部历史节点</option>
          {tracks.map(c=><option key={c.name}>{c.name}</option>)}
        </select>
      </label>
      <label>叠加版图
        <select aria-label="叠加版图" value={compare} onChange={e=>{setPlaying(false);setCompare(Number(e.target.value))}}>
          <option value={0}>不叠加</option>
          {borderYears.map(e=><option key={e.year} value={e.year}>{shortTitle(e.year)}</option>)}
        </select>
      </label>
    </div>

    <div className={s.content}>
      <section className={s.story} aria-live="polite">
        <div className={s.kicker}>{yearText(year)} <span>{era.region ? '历史版图' : '城市记录'}</span></div>
        <h1>{era.name}</h1>
        <p>{era.story}</p>
        {[-500,-300,-221,250].includes(year) &&
          <Link className={s.deep} href={'/apps/earth?mode=history&chapter='+(year<0?'states':'three')+'&year='+year}>
            查看{year<0?'春秋战国':'汉末三国'}版图动画 →
          </Link>}
        <div className={s.detail}>
          {region ? <><strong>{region}</strong><small>底图标注 · {yearText(year)}</small></> :
            selected && record ? <>
              <strong>{record[0]} <i>·</i> {record[1]}</strong>
              <small>今{selected.name}一带</small>
              {previous && <small className={s.previous}>上一条　{yearText(previous.year)}　{selected.records[previous.year].join(' · ')}</small>}
              {picked && city!==picked && tracks.includes(selected) && <button onClick={()=>track(picked)}>追踪这座城 →</button>}
            </> : <>
              <strong>{era.region ? '点选版图或城市' : '此年只标城市'}</strong>
              <small>{era.region ? '拖动地图可查看同时期的其他地区。' : '缺少可靠的同期疆界，灰色仅表示陆地。'}</small>
            </>}
        </div>
      </section>
      <section className={s.chart} aria-label="历史地图">
        <div className={s.map}>
          <canvas ref={canvas} hidden={!ready} tabIndex={0} role="img"
            aria-label={title(year)+'，方向键移动地图，加减号缩放'}
            onPointerDown={e=>{
              if (!e.isPrimary) return
              drag.current={x:e.clientX,y:e.clientY,view,id:e.pointerId,moved:false}
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={pan} onPointerUp={inspect} onLostPointerCapture={()=>{drag.current=undefined}}
            onKeyDown={e=>{
              const delta:Record<string,number[]> = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}
              if (e.key==='+' || e.key==='=') zoom(0.7)
              if (e.key==='-') zoom(1.4)
              const d=delta[e.key]
              if (d) {
                e.preventDefault()
                setView(cameraAt(view.x+d[0]*view.span/10,view.y+d[1]*view.span/10,view.span))
              }
            }}/>
          {!ready && (failed ? <Trouble onRetry={()=>setRetry(r=>r+1)}>地图未能加载，请重试。</Trouble> : <Loading>正在展开地图…</Loading>)}
          <div className={s.tools}>
            <button onClick={()=>center(asia)}>东亚</button>
            <button onClick={()=>center(world)}>全球</button>
            <button aria-label="放大" disabled={view.span<=18} onClick={()=>zoom(.68)}>＋</button>
            <button aria-label="缩小" disabled={view.span>=360} onClick={()=>zoom(1.48)}>−</button>
          </div>
        </div>
        <div className={s.legend}>
          <span>◎ 都城</span><span>● 城市</span>
          {era.region && <span>▰ {displayName(era.region,year)}</span>}
          {compare!==0 && <span>{!era.region ? '无同期版图' : !overlay ? '同年版图' : '┄ ' + title(overlay)}</span>}
        </div>
      </section>
    </div>

    <section className={s.timeline} aria-label="文明时间轴">
      <div className={s.jumps}>
        <button aria-label="上一个节点" disabled={index===0} onClick={()=>go(list[index-1].year)}>‹</button>
        <select aria-label="选择历史节点" value={year} onChange={e=>go(Number(e.target.value))}>
          {list.map(e=><option key={e.year} value={e.year}>{shortTitle(e.year)}</option>)}
        </select>
        <button aria-label="下一个节点" disabled={index===last} onClick={()=>go(next.year)}>›</button>
        <span>{index+1} / {list.length}</span>
      </div>
      <div className={s.track}>
        <button className={s.play} onClick={()=>{
          setRegion('');setPicked('')
          if (index===last) setYear(list[0].year)
          setPlaying(!playing)
        }}>{playing ? '暂停' : index===last ? '重播' : '播放'}</button>
        <div className={s.ruler}>
          <input type="range" aria-label="文明年代" aria-valuetext={title(year)} min={0} max={last} value={index}
            onChange={e=>go(list[Number(e.target.value)].year)}/>
          <div>{list.map((e,i)=><span key={e.year} style={{left:(100*i/last)+'%'}} data-active={i===index}
            data-minor={i%Math.ceil(last/5)!==0 && i!==last} data-close={last-i===1 && last>5}>
            {e.name.slice(0,2)}</span>)}</div>
        </div>
      </div>
    </section>
    <footer className={s.footer}>
      <span>按历史节点排列 · 版图为近似范围</span>
      <button onClick={()=>{setPlaying(false);dialog.current?.showModal()}}>资料与局限 ↗</button>
    </footer>
    <dialog ref={dialog} className={shared.info} aria-label="资料与局限">
      <h2>怎样读这张地图</h2>
      <p>以中国朝代为线索选取 20 个年份。刻度等距，实际间隔不同。选定城市后只显示有记录的年份，位置以今天的城市或遗址附近为参照，不表示历史城墙范围。</p>
      <p>13 期世界地图来自 André Ourednik 等人的 <a href="https://github.com/aourednik/historical-basemaps" target="_blank" rel="noreferrer">Historical Basemaps</a>，已简化。颜色区分政权和文化区，灰色为未标注区域，金色虚线表示对照年代。部分地区的地名、实际控制范围及年代有误差，不代表当代国界主张。</p>
      <p>其余 7 期只有城市记录，使用现代陆地轮廓。选中城市可查看古名和职能，未标注不代表当时没有城市。城市追踪以同一地区为线索，古今城址可能不同。</p>
      <p>参考<a href="https://afe.easia.columbia.edu/timelines/china_timeline.htm" target="_blank" rel="noreferrer">哥伦比亚大学中国历史年表</a>、各地地方志和联合国教科文组织资料。<a href="/earth/history/README.txt" target="_blank" rel="noreferrer">完整来源</a> · <a href="/earth/history/LICENSE.txt" target="_blank" rel="noreferrer">地图许可 GPL 3.0</a></p>
      <button onClick={()=>dialog.current?.close()}>回到地图</button>
    </dialog>
  </main>
}
