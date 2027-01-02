'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Loading, Trouble } from '@/shared/ui/States'
import { atlasFactory, homeView, renderEvent, type View, type Prepared } from './campaignMap'
import { chapters, eventAt, stamp, type Period } from './campaigns'
import { scene } from './territories'
import shared from './earth.module.css'
import s from './campaign.module.css'

type Playback = 'preview'|'playing'|'paused'|'done'
const lengthMs=4600
const pad = (value:number)=>String(value).padStart(2,'0')

export function Campaign({period, year}:{period:Period;year?:number}) {
  const list=chapters[period]
  const [index,setIndex]=useState(()=>eventAt(period,year))
  const [mode,setMode]=useState<Playback>('preview')
  const [speed,setSpeed]=useState(1)
  const [compare,setCompare]=useState(false)
  const [view,setView]=useState<View>(homeView)
  const [picked,setPicked]=useState('')
  const [attempt,setAttempt]=useState(0)
  const [status,setStatus]=useState<'loading'|'ready'|'failed'>('loading')
  const canvas=useRef<HTMLCanvasElement>(null)
  const bar=useRef<HTMLDivElement>(null)
  const info=useRef<HTMLDialogElement>(null)
  const factory=useRef<ReturnType<typeof atlasFactory>>()
  const prepared=useRef<Prepared>()
  const time=useRef(0)
  const transform=useRef<ReturnType<typeof renderEvent>>()
  const drag=useRef<{id:number;x:number;y:number;view:View;moved:boolean}>()
  const entry=list[index]
  const {realms}=scene(period,entry)
  const running=mode==='playing'
  const enabled=status==='ready'

  useEffect(()=>{
    let active=true
    const image=new Image()
    image.src='/earth/basins.png'
    image.decode().then(()=>{
      if(!active) return
      factory.current=atlasFactory(image,period)
      setStatus('ready')
    }).catch(()=>{if(active) setStatus('failed')})
    return ()=>{active=false;factory.current=undefined}
  },[period,attempt])

  useEffect(()=>{
    if(!enabled || !factory.current) return
    prepared.current=factory.current(index)
    time.current=0
  },[index,enabled])

  useEffect(()=>{
    const map=prepared.current, el=canvas.current
    if (!map || !el || !enabled) return
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const duration=mode==='preview'?2700:lengthMs
    let frame=0, last=0
    function paint() {
      if (!map || !el) return
      transform.current=renderEvent(el,map,time.current,view,compare,reduced)
      if(bar.current) bar.current.style.transform='scaleX('+time.current+')'
    }
    function step(now:number) {
      const dt=last && !document.hidden ? Math.min(100,now-last) : 0
      last=now
      time.current=Math.min(1,time.current+dt*speed/duration)
      if (!reduced || time.current===1 || !dt) paint()
      else if (bar.current) bar.current.style.transform='scaleX('+time.current+')'
      if (time.current<1) frame=requestAnimationFrame(step)
      else if (mode==='playing' && index<list.length-1) {
        setIndex(i=>i+1);setPicked('')
      } else setMode('done')
    }
    const observer=new ResizeObserver(paint)
    observer.observe(el)
    if (running || mode==='preview') frame=requestAnimationFrame(step)
    else paint()
    return ()=>{observer.disconnect();cancelAnimationFrame(frame)}
  },[mode,running,index,list,compare,speed,view,enabled])

  function seek(i:number,play:Playback='preview') {
    setPicked('');setView(homeView)
    time.current=0
    setIndex(i);setMode(play)
  }
  function toggle() {
    if(running) setMode('paused')
    else if(mode==='paused') setMode('playing')
    else seek(index===list.length-1?0:index,'playing')
  }
  function zoom(factor:number) {
    const amount=Math.max(1,Math.min(3,view.zoom*factor))
    setView(amount===1?homeView:{...view,zoom:amount})
  }
  function move(e:PointerEvent<HTMLCanvasElement>) {
    const d=drag.current, projection=transform.current
    if(!d || d.id!==e.pointerId || !projection) return
    const dx=e.clientX-d.x,dy=e.clientY-d.y
    if (!d.moved && Math.hypot(dx,dy)<5) return
    d.moved=true
    const limit=(v:number)=>Math.max(-16,Math.min(16,v))
    setView({...d.view,dx:limit(d.view.dx-dx/projection.sx),dy:limit(d.view.dy+dy/projection.sy)})
  }

  return <main className={s.wrap}>
    <section className={s.scene}>
      <article className={s.text} aria-live="polite">
        <div className={s.chapter}>
          <span>{period==='states'?(entry.year<-475?'春秋':entry.year<-230?'战国':'秦并六国'):(entry.year<220?'东汉末年':entry.year<266?'三国':'西晋')}</span>
          <i/> {pad(index+1)} / {list.length}
        </div>
        <div className={s.year}>{entry.year<0?'公元前':'公元'} <b>{Math.abs(entry.year)}</b> 年{entry.phase?' · '+entry.phase:''}</div>
        <h1>{entry.title}</h1>
        <p>{entry.text}</p>
        <div className={s.legend} aria-label="主要势力">
          {realms.map(r=><span key={r.name}><i style={{backgroundColor:r.color}}/>{r.name}</span>)}
        </div>
      </article>
      <div className={s.right}>
        <div className={s.window}>
          {!enabled && (status==='failed'?<Trouble onRetry={()=>{setAttempt(n=>n+1);setStatus('loading')}}>地图没有载入。</Trouble>:<Loading>正在绘制地形…</Loading>)}
          <canvas ref={canvas} hidden={!enabled} role="img" tabIndex={0}
            aria-label={stamp(entry)+' '+entry.title+'，主要势力示意。方向键平移，加减号缩放。'}
            onPointerDown={e=>{
              if (!e.isPrimary) return
              drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,view,moved:false}
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={move}
            onPointerUp={e=>{
              if (!drag.current || drag.current.id!==e.pointerId || drag.current.moved) return
              const rect=e.currentTarget.getBoundingClientRect()
              setPicked(transform.current?.hit(e.clientX-rect.left,e.clientY-rect.top)||'')
              if(running) setMode('paused')
            }}
            onLostPointerCapture={()=>{drag.current=undefined}}
            onKeyDown={e=>{
              if(e.key==='+' || e.key==='=') zoom(1.4)
              if(e.key==='-') zoom(1/1.4)
              if(!e.key.startsWith('Arrow')) return
              e.preventDefault()
              const dx=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0
              const dy=e.key==='ArrowDown'?-1:e.key==='ArrowUp'?1:0
              setView(v=>({...v,dx:Math.max(-16,Math.min(16,v.dx+dx)),dy:Math.max(-16,Math.min(16,v.dy+dy))}))
            }}/>
          <div className={s.compass} aria-hidden="true">北<svg viewBox="0 0 20 30" width="16" height="25"><path d="M10 0L18 28L10 21L2 28Z" fill="#fff9dc"/><path d="M10 0V21L18 28Z" fill="#7494a4"/></svg></div>
          {picked && <button className={s.picked} onClick={()=>setPicked('')}>{picked} ×</button>}
          <div className={s.progress}><div ref={bar}/></div>
        </div>
        <div className={s.tools}>
          <button disabled={index===0} onClick={()=>setCompare(c=>!c)} aria-pressed={index>0 && compare}>前期边界</button>
          <button onClick={()=>seek(index)}>重看本段</button>
          <span/>
          <button aria-label="缩小" onClick={()=>zoom(1/1.4)} disabled={view.zoom<=1}>−</button>
          <button onClick={()=>setView(homeView)}>复位</button>
          <button aria-label="放大" onClick={()=>zoom(1.4)} disabled={view.zoom>=3}>＋</button>
        </div>
      </div>
    </section>
    <section className={s.timeline} aria-label="事件时间轴">
      <div className={s.transport}>
        <button disabled={index===0} aria-label="上一场" onClick={()=>seek(index-1)}>‹</button>
        <button className={s.play} disabled={!enabled} onClick={toggle}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path fill="currentColor" d={running?'M4 3H8V17H4ZM12 3H16V17H12Z':'M4 2L18 10L4 18Z'}/></svg>
          {running?'暂停':mode==='paused'?'继续':index===list.length-1?'重播':'播放'}</button>
        <button disabled={index===list.length-1} aria-label="下一场" onClick={()=>seek(index+1)}>›</button>
        <select value={index} aria-label="选择历史事件" onChange={e=>seek(Number(e.target.value))}>
          {list.map((item,i)=><option key={i} value={i}>{stamp(item)} · {item.title}</option>)}
        </select>
        <button aria-label="切换播放速度" onClick={()=>setSpeed(speed===1 ? 1.5 : speed===1.5 ? 2 : speed===2 ? .5 : 1)}>{speed}×</button>
      </div>
      <div className={s.track}>
        <input aria-label="专题年代" aria-valuetext={stamp(entry)+entry.title} type="range" min="0" max={list.length-1} value={index} onChange={e=>seek(Number(e.target.value))}/>
        <div>{list.map((item,i)=><span key={i} data-current={i===index} data-major={i===0 || i===list.length-1 || i%4===0 && i<list.length-2}
          style={{left:(100*i/(list.length-1))+'%'}}>{Math.abs(item.year)}{item.phase}</span>)}</div>
      </div>
    </section>
    <footer className={s.note}>
      <span>主要势力示意 · 箭头表示进军方向{compare && index>0?' · 金线为'+stamp(list[index-1])+'边界':''}</span>
      <button onClick={()=>{if(running || mode==='preview')setMode('paused');info.current?.showModal()}}>地图说明 ↗</button>
    </footer>
    <dialog className={shared.info} ref={info} aria-label="专题地图说明">
      <h2>怎样读这段历史</h2>
      <p>每一格是一个事件，间隔时长不同。点击地图可查询这一带前后两期的势力。点「前期边界」可叠加上期轮廓，点「重看本段」能重新观看本次变化。</p>
      <p>分区根据历史地图和史事手工概括，只表现主要势力的大致范围。部分小国、飞地、边远地区和争夺地带省略或合并。背景海岸、地势和河流采用现代地理数据。</p>
      <p>金色标记指向本期事件。线条只示意进军方向，不能用来还原实际路线。亮色闪过的地区表示两期之间归属有变化，可能包括期间发生的其他事件。战役胜负并不总会改变版图。</p>
      <p>地理数据来自 Natural Earth。<a href="/earth/campaign-sources.txt" target="_blank" rel="noreferrer">查看史料和数据来源</a></p>
      <button onClick={()=>info.current?.close()}>回到地图</button>
    </dialog>
  </main>
}
