'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Loading, Trouble } from '@/shared/ui/States'
import { ageLabel, cityAt, oldest, type EarthData, type Place } from './model'
import { makeGlobe } from './globe'
import styles from './earth.module.css'

function chapter(age: number, future: boolean) {
  if (future) return ['未来想象', '十二座灯塔', '假如夜里的城市只为远航者留一盏灯，太空中还能看见哪些星点？这里点亮了今天的十二座城市。']
  if (age > 143) return ['侏罗纪', '盘古大陆的裂缝', '找找南美洲东边的凸起和非洲西边的凹口。它们曾经紧挨着，像两块拼图。']
  if (age > 100) return ['白垩纪', '一片海正在打开', '南美洲和非洲逐渐分离。沿着两块大陆之间的缝隙，从南往北看，南大西洋正在形成。']
  if (age > 66) return ['白垩纪', '印度向北漂移', '选中新德里，跟着印度板块穿过大洋。今天这座城市脚下的地块，此时还在南半球。']
  if (age === 66) return ['白垩纪末', '恐龙时代的落幕', '一颗小行星撞上今天的尤卡坦半岛附近。包括非鸟恐龙在内的许多物种在这次大灭绝中消失。']
  if (age > 50) return ['古近纪', '跨过赤道', '印度板块继续北移，它和欧亚大陆之间的海洋越来越窄。试着追踪新德里所在的位置。']
  if (age > 23) return ['古近纪', '山脉从碰撞中升起', '印度与欧亚大陆碰撞，地壳受到挤压，喜马拉雅山脉逐渐隆起。']
  if (age > 0) return [age > 2 ? '新近纪' : '第四纪', '熟悉的轮廓', '打开今日海岸线，在澳大利亚附近比较两条边界。越接近今天，它们就越接近重合。']
  return ['第四纪', '海洋隔开的拼图', '隔着大西洋，南美洲和非洲的轮廓仍然彼此呼应。把时间拉回两亿年前，再看一次。']
}

const home: Place = [-14, 1]
const clamp = (n: number) => Math.min(90, Math.max(-90, n))

export function EarthSlider() {
  const [data, setData] = useState<EarthData>()
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/earth/plates.json', { signal: controller.signal }).then(r => {
      if (!r.ok) throw Error()
      return r.json()
    }).then(value => {
      if (!value?.tracks?.length || !value?.locations?.length) throw Error()
      setData(value)
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [attempt])
  if (error) return <Trouble onRetry={() => {setError(false); setAttempt(a => a+1)}}>地球地图没有加载成功，请检查网络或重新登录。</Trouble>
  if (!data) return <Loading>正在展开两亿年的地图…</Loading>
  return <Explorer data={data} />
}

function Explorer({data}: {data: EarthData}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const draw = useRef<ReturnType<typeof makeGlobe>>()
  const dialog = useRef<HTMLDialogElement>(null)
  const [age, setAge] = useState(oldest)
  const [future, setFuture] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [compare, setCompare] = useState(false)
  const [city, setCity] = useState(-1)
  const [view, setView] = useState<Place>(home)
  const [era, title, text] = chapter(age, future)
  const current = city < 0 ? view : cityAt(data, city, age)
  const [lon, lat] = current
  const drag = useRef<{id:number; x:number; y:number; center:Place}>()

  useEffect(() => {
    draw.current = makeGlobe(canvas.current!, data)
    return () => { draw.current = undefined }
  }, [data])
  useEffect(() => {
    let frame = 0, timer = 0
    const update = () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      frame = requestAnimationFrame(() => {
        draw.current?.(age, [lon,lat], compare, true, future)
        if (!playing) timer = window.setTimeout(() => draw.current?.(age, [lon,lat], compare, false, future), 135)
      })
    }
    const observer = new ResizeObserver(update)
    observer.observe(canvas.current!)
    return () => { observer.disconnect(); cancelAnimationFrame(frame); window.clearTimeout(timer) }
  }, [age, lon, lat, compare, playing, future])
  useEffect(() => {
    if (!playing) return
    const interval = window.setInterval(() => {
      if (!document.hidden) setAge(a => Math.max(0, a-1))
    }, 110)
    return () => window.clearInterval(interval)
  }, [playing])
  useEffect(() => { if (age === 0) setPlaying(false) }, [age])

  function jump(n: number) {
    setPlaying(false)
    setFuture(n < 0)
    setAge(Math.max(0, n))
  }
  function rotate(next: Place) {
    setCity(-1)
    setView([((next[0] % 360 + 540) % 360) - 180, clamp(next[1])])
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const scale = 145 / e.currentTarget.clientWidth
    rotate([d.center[0] - (e.clientX - d.x)*scale, d.center[1] + (e.clientY - d.y)*scale])
  }

  return <main className={styles.sky}>
    <div className={styles.explorer}>
      <div className={styles.panel}>
      <section className={styles.story}>
        <div className={styles.era}>EARTH SLIDER <span/> {era}</div>
        <h1>{future ? '公元 3000 年' : ageLabel(age)}</h1>
        <h2>{title}</h2>
        <p>{text}</p>
      </section>
      <div className={styles.actions}>
        <select value={city} aria-label="追踪城市所在地" onChange={e => {
          const value = Number(e.target.value)
          if (value < 0) setView(home)
          setCity(value)
        }}>
          <option value={-1}>追踪城市</option>
          {data.cities.map((name,i) => <option value={i} key={name}>{name}</option>)}
        </select>
        <button disabled={!age} aria-pressed={compare && !!age} onClick={() => setCompare(c => !c)}>今日海岸线</button>
        <button onClick={() => rotate(home)}>回正</button>
      </div>
      </div>
      <div className={styles.world}>
        <div className={styles.globe}>
          <canvas ref={canvas} tabIndex={0} role="img" aria-label="地球，可拖动或用方向键旋转"
            onPointerDown={e => {
              if (!e.isPrimary) return
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = {id:e.pointerId, x:e.clientX, y:e.clientY, center:current}
            }}
            onLostPointerCapture={() => { drag.current = undefined }}
            onPointerMove={move}
            onKeyDown={e => {
              const delta: Record<string, Place> = {ArrowLeft:[-8,0], ArrowRight:[8,0], ArrowUp:[0,8], ArrowDown:[0,-8]}
              if (!delta[e.key]) return
              e.preventDefault()
              rotate([lon + delta[e.key][0], lat + delta[e.key][1]])
            }} />
          {city >= 0 && <div className={styles.marker}><span>{data.cities[city]}</span></div>}
        </div>
        <div className={styles.caption}>{city < 0 ? '拖动旋转地球' : '追踪今天的' + data.cities[city] + '所在地'}　·　{Math.abs(lat).toFixed(1)}°{lat >= 0 ? 'N' : 'S'}　{Math.abs(lon).toFixed(1)}°{lon >= 0 ? 'E' : 'W'}</div>
      </div>
      <section className={styles.timeline} aria-label="时间轴">
        <div className={styles.bookmarks}>
          {[[200,'盘古大陆'],[120,'大西洋'],[66,'大灭绝'],[0,'今天'],[-1,'未来想象']].map(([n,label]) =>
            <button key={n} aria-pressed={future ? n === -1 : age === n} onClick={() => jump(Number(n))}>{label}</button>)}
        </div>
        <div className={styles.transport}>
          <button aria-label={playing ? '暂停' : age ? '播放' : '从头播放'} className={styles.play} onClick={() => {
            if (!age) jump(oldest)
            setPlaying(!playing)
          }}><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={playing ? 'M5 4h5v16H5zM14 4h5v16h-5z' : 'M6 3L21 12 6 21Z'}/>
          </svg></button>
          <div className={styles.scale}>
            <input type="range" aria-label="地质年代" aria-valuetext={ageLabel(age)} min={0} max={oldest} value={oldest-age}
              style={{backgroundSize: (oldest-age)/2 + '% 3px'}} onChange={e => jump(oldest - Number(e.target.value))}
              onPointerDown={() => { if (future) jump(0) }} />
            <div><span>2 亿年前</span><span>1.5 亿</span><span>1 亿</span><span>5000 万</span><span>今天</span></div>
          </div>
        </div>
      </section>
      <footer className={styles.source}>
        <span>{future ? '艺术设想 · 沿用今日地图' : '大陆位置重建 · GPlates / Müller et al. (2022)'}</span>
        <button onClick={() => {setPlaying(false); dialog.current?.showModal()}}>数据说明 ↗</button>
      </footer>
    </div>
    <dialog ref={dialog} className={styles.info} aria-label="数据说明">
      <h2>这颗地球是怎么画的？</h2>
      <p>地图采用悉尼大学 EarthByte 的 <a href="https://gwsdoc.gplates.org/reconstruction/reconstruct-coastlines/" target="_blank" rel="noreferrer">GPlates</a> 和 <a href="https://se.copernicus.org/articles/13/1127/2022/" target="_blank" rel="noreferrer">Müller 等（2022）</a>的板块模型。我们把今天的陆地轮廓随板块移回过去，无法据此判断当时某地是否在水下。</p>
      <p>从两亿年前到今天，每隔 2000 万年取一次样。其间按旋转插值，部分地块按最近的样本切换。轮廓已简化，颜色和纹理为示意。金色轮廓标出今天的海岸线。</p>
      <p>城市标记追踪的是<a href="https://gwsdoc.gplates.org/reconstruction/reconstruct-points/" target="_blank" rel="noreferrer">今天坐标所在的地块</a>，不代表当时存在城市。公元 3000 年的灯光是想象场景。地质故事参考<a href="https://www.usgs.gov/youth-and-education-in-science/mesozoic" target="_blank" rel="noreferrer">美国地质调查局</a>。</p>
      <button onClick={() => dialog.current?.close()}>回到地球</button>
    </dialog>
  </main>
}
