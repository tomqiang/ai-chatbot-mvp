'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  choices,
  goods,
  initial,
  perDay,
  sections,
  settings,
  welcome,
  type Item,
  type Slot,
  type Snapshot,
} from './model'
import { Icon, Sticker } from './Icons'
import type { Activity, mount } from './scene'
import type { Weather, Light } from './art'
import s from './cottage.module.css'

const titles = {
  shop: '布置小屋',
  together: '一起玩',
  trip: '旅行纪念',
  sky: '窗外风景',
  pair: '双人合住',
  wallet: '我的金币',
}
const dock = ['shop', 'together', 'trip', 'sky'] as const
const activities = { tea: '喝热可可', read: '一起读书', nap: '打个盹', hello: '打招呼' }
const lights = { auto: '随时间', day: '白天', dusk: '傍晚', night: '夜晚' }
const skies = { clear: '晴天', rain: '小雨', snow: '飘雪' }
const lines = [
  ['今天也辛苦啦，给你留了热可可！', '我把最软的靠垫留给你了。', '再坐一会儿吧。'],
  ['欢迎回家！', '我找了一本新故事，一起看吗？', '今天想在窗边种点花。'],
]
type Panel = keyof typeof titles
type View = ReturnType<typeof mount>
function localLight(hour: number): Light {
  return hour < 6 || hour >= 19 ? 'night' : hour >= 16 ? 'dusk' : 'day'
}

export default function Cottage() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<View>()
  const [loaded, setLoaded] = useState(false)
  const [graphicsError, setGraphicsError] = useState(false)
  const [now, setNow] = useState<Date>()
  const [light, setLight] = useState<keyof typeof lights>('auto')
  const [weather, setWeather] = useState<Weather>('clear')
  const [activity, setActivity] = useState<Activity>()
  const [home, setHome] = useState<Snapshot>()
  const [panel, setPanel] = useState<Panel>()
  const [slot, setSlot] = useState<Slot>('sofa')
  const [preview, setPreview] = useState<Item>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [code, setCode] = useState('')
  const [place, setPlace] = useState('')
  const lock = useRef(false)
  const current = light === 'auto' ? localLight(now?.getHours() ?? 12) : light
  const doing =
    activity ??
    (weather === 'rain'
      ? 'tea'
      : !now
        ? 'hello'
        : (['hello', 'tea', 'read', 'hello', 'tea', 'hello', 'nap'] as const)[now.getDate() % 7])
  const layout = useMemo(
    () => (preview ? { ...(home?.layout || initial), [slot]: preview } : home?.layout || initial),
    [home, slot, preview],
  )
  const switchTo = useCallback((next?: Panel) => {
    setPreview(undefined)
    setPanel(next)
  }, [])
  const request = useCallback(async (command: Record<string, string>, before?: Snapshot) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/cottage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          owner: before?.owner,
          revision: before?.revision,
          visiting: before?.visiting,
          command,
        }),
      })
      if (res.status === 401) {
        location.assign('/login?callbackUrl=/apps/cottage')
        return
      }
      const value = await res.json()
      if (!res.ok) throw new Error(value.error || '操作失败。')
      setHome(value)
      if (command.type !== 'read') {
        setPreview(undefined)
        setPlace('')
        setCode('')
        setMessage(
          command.type === 'equip'
            ? '布置好啦！'
            : command.type === 'place'
              ? '明信片挂到壁炉上了。'
              : '合住信息已更新',
        )
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法保存，请稍后重试。')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [])
  const send = (cmd: Record<string, string>) => request(cmd, home)
  useEffect(() => {
    const clock = () => setNow(new Date())
    const read = () => {
      clock()
      if (!document.hidden) void request({ type: 'read' })
    }
    read()
    const timer = setInterval(clock, 15000)
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') switchTo()
    }
    document.addEventListener('visibilitychange', read)
    document.addEventListener('keydown', escape)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', read)
      document.removeEventListener('keydown', escape)
    }
  }, [request, switchTo])
  useEffect(() => {
    if (!home?.paired && !home?.code) return
    const sync = setInterval(() => {
      if (!document.hidden && !preview) void request({ type: 'read' })
    }, 15000)
    return () => clearInterval(sync)
  }, [home?.paired, home?.code, preview, request])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 3300)
    return () => clearTimeout(timer)
  }, [message])
  useEffect(() => {
    let live = true
    import('./scene')
      .then(({ mount }) => {
        if (!live || !canvas.current) return
        stage.current = mount(canvas.current, (panda) => {
          const options = lines[Number(panda)]
          setMessage((panda ? '一二 · ' : '布布 · ') + options[Math.floor(Math.random() * options.length)])
        })
        setLoaded(true)
      })
      .catch(() => {
        if (live) setGraphicsError(true)
      })
    return () => {
      live = false
      stage.current?.destroy()
    }
  }, [])
  const postcard = home?.places[0] || ''
  const sceneKey = JSON.stringify({ layout, light: current, weather, activity: doing, place: postcard })
  useEffect(() => {
    if (loaded) stage.current?.update(JSON.parse(sceneKey))
  }, [loaded, sceneKey])
  const price = preview && !home?.owned.includes(preview) ? goods[preview][1] : 0
  const time = now?.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return (
    <main className={s.page} data-light={current}>
      <header className={s.bar}>
        <Link className={s.circle} href="/" aria-label="返回应用中心">
          <Icon id="back" />
        </Link>
        <h1>布布和一二的小屋</h1>
        <button className={s.coins} onClick={() => switchTo('wallet')} aria-label="我的金币">
          <Sticker id="coin" />
          {home?.balance ?? '…'}
          <Icon id="plus" />
        </button>
        <button className={s.pair} onClick={() => switchTo('pair')} aria-label="双人合住">
          <Icon id="pair" />
          <span>{home?.paired ? '合住中' : '合住'}</span>
        </button>
      </header>
      <div className={s.body}>
        <section className={s.scene}>
          <button className={s.time} onClick={() => switchTo('sky')}>
            <Icon id={current === 'night' ? 'moon' : 'sun'} />
            {time} <span>·</span> {skies[weather]}
          </button>
          <div className={s.shadow} />
          <canvas ref={canvas} aria-label="小屋全景，拖动旋转，点布布或一二互动" className={s.canvas} />
          {!loaded && (
            <div className={s.loading}>
              {graphicsError ? '无法打开 3D 场景，请启用 WebGL 2 后刷新。' : '正在点亮小屋…'}
            </div>
          )}
          <div className={s.view}>
            {(
              [
                ['plus', '放大', 0.16],
                ['minus', '缩小', -0.16],
                ['reset', '复位', 0],
              ] as const
            ).map(([id, name, delta]) => (
              <button key={id} aria-label={name} onClick={() => stage.current?.view(delta)}>
                <Icon id={id} />
              </button>
            ))}
          </div>
          <div className={s.notice} role="status">
            {error ? (
              <>
                {error}
                <button
                  onClick={() => {
                    setPreview(undefined)
                    void request({ type: 'read' })
                  }}
                >
                  重新载入
                </button>
              </>
            ) : (
              message || (!panel ? '拖动旋转 · 轻点布布和一二' : '')
            )}
          </div>
        </section>
        {panel && (
          <aside className={s.drawer} aria-label={titles[panel]}>
            <header>
              <h2>{titles[panel]}</h2>
              <button onClick={() => switchTo()} aria-label="关闭">
                <Icon id="close" />
              </button>
            </header>
            <div className={s.scroll}>
              {panel === 'shop' && home && (
                <>
                  <div className={s.grid}>
                    {settings.map((key) => (
                      <button
                        key={key}
                        aria-pressed={slot === key}
                        onClick={() => {
                          setSlot(key)
                          setPreview(undefined)
                        }}
                      >
                        {sections[key]}
                      </button>
                    ))}
                  </div>
                  <p>选一件试摆，确认后再保存。</p>
                  {choices[slot].map((id) => (
                    <button
                      key={id}
                      className={s.item}
                      aria-pressed={(preview ?? home.layout[slot]) === id}
                      onClick={() => setPreview(id)}
                    >
                      <i style={{ backgroundColor: goods[id][2] }} />
                      {goods[id][0]}
                      <small>
                        {id === home.layout[slot] ? (
                          '使用中'
                        ) : home.owned.includes(id) ? (
                          '已拥有'
                        ) : (
                          <>
                            <Sticker id="coin" />
                            {goods[id][1]}
                          </>
                        )}
                      </small>
                    </button>
                  ))}
                  <button
                    className={s.primary}
                    disabled={busy || !preview || preview === home.layout[slot] || price > home.balance}
                    onClick={() => preview && send({ type: 'equip', slot, item: preview })}
                  >
                    {price > home.balance
                      ? '还差 ' + (price - home.balance) + ' 金币'
                      : price
                        ? '花 ' + price + ' 金币买下并摆放'
                        : '确认摆放'}
                  </button>
                  {home.visiting && <p>你购买的家具会永久留在对方的小屋。</p>}
                </>
              )}
              {panel === 'sky' && (
                <>
                  <h3>光线</h3>
                  <div className={s.grid}>
                    {(Object.keys(lights) as (keyof typeof lights)[]).map((id) => (
                      <button aria-pressed={light === id} key={id} onClick={() => setLight(id)}>
                        {lights[id]}
                      </button>
                    ))}
                  </div>
                  <h3>天气</h3>
                  <div className={s.grid}>
                    {(Object.keys(skies) as Weather[]).map((id) => (
                      <button
                        aria-pressed={weather === id}
                        key={id}
                        onClick={() => {
                          setWeather(id)
                          if (id === 'rain') setActivity('tea')
                        }}
                      >
                        {skies[id]}
                      </button>
                    ))}
                  </div>
                  <p>小屋默认跟随设备时间。天气和手动光线只在这次停留时生效。</p>
                </>
              )}
              {panel === 'together' && (
                <>
                  <p>今天想和布布、一二做些什么？</p>
                  {(Object.keys(activities) as Activity[]).map((id) => (
                    <button
                      className={s.item}
                      key={id}
                      aria-pressed={doing === id}
                      onClick={() => {
                        setActivity(id)
                        if (id === 'hello') stage.current?.wave(1)
                      }}
                    >
                      {activities[id]}
                      {doing === id && <Icon id="check" />}
                    </button>
                  ))}
                </>
              )}
              {panel === 'wallet' && home && (
                <>
                  <h3>可用金币　{home.balance}</h3>
                  <p>
                    搬家礼物　+{welcome}
                    <br />
                    训练 {home.days} 天　+{home.days * perDay}
                  </p>
                  <p>
                    每个有记录的训练日值 {perDay}{' '}
                    金币，健身、抱石、高尔夫都算。每天计一次，删除记录会重新计算余额，家具会保留。
                  </p>
                  <Link className={s.primary} href="/apps/workout">
                    去记训练
                  </Link>
                </>
              )}
              {panel === 'trip' && home && (
                <>
                  <p>写下去过的地方，把旅行明信片挂在壁炉上。小屋会留下最近 30 个地点，合住的人也能看到。</p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      void send({ type: 'place', name: place })
                    }}
                  >
                    <input
                      placeholder="旅行目的地"
                      aria-label="旅行目的地"
                      maxLength={16}
                      value={place}
                      onChange={(e) => setPlace(e.target.value)}
                    />
                    <button disabled={busy || !place.trim()} className={s.primary}>
                      制作明信片
                    </button>
                  </form>
                  {home.places.map((p, i) => (
                    <button
                      key={p}
                      className={s.item}
                      disabled={busy}
                      aria-pressed={!i}
                      onClick={() => send({ type: 'place', name: p })}
                    >
                      {p}
                      {!i && <Icon id="check" />}
                    </button>
                  ))}
                </>
              )}
              {panel === 'pair' && home && (
                <>
                  <p>
                    双方都能布置家具和更换旅行明信片。各自使用自己的金币，训练记录仅自己可见。购买的家具留在这间小屋。
                  </p>
                  {home.paired ? (
                    <>
                      <h3>{home.visiting ? '正在朋友的小屋' : '你们正在合住'}</h3>
                      <p>改动约 15 秒同步一次。结束合住后，双方各自回到自己的小屋。</p>
                      <button
                        disabled={busy}
                        className={s.primary}
                        onClick={() => {
                          if (confirm('确定结束合住吗？家具和明信片留在原小屋。')) void send({ type: 'leave' })
                        }}
                      >
                        结束合住
                      </button>
                    </>
                  ) : (
                    <>
                      <h3>邀请一位朋友</h3>
                      {home.code && (
                        <>
                          <button
                            className={s.item}
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(home.code!)
                                setMessage('邀请码已复制')
                              } catch {
                                setMessage('请手动复制邀请码')
                              }
                            }}
                          >
                            {home.code}
                            <Icon id="copy" />
                          </button>
                          <p>仅发给信任的已登录用户，10 分钟内有效，限用一次。</p>
                        </>
                      )}
                      <button
                        className={s.primary}
                        disabled={busy}
                        onClick={() => send({ type: home.code ? 'cancel' : 'invite' })}
                      >
                        {home.code ? '撤销邀请' : '生成邀请码'}
                      </button>
                      <h3>搬进朋友的小屋</h3>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault()
                          void send({ type: 'join', code })
                        }}
                      >
                        <input
                          placeholder="12 位邀请码"
                          aria-label="邀请码"
                          maxLength={12}
                          value={code}
                          onChange={(e) => setCode(e.target.value.toUpperCase().trim())}
                        />
                        <button disabled={busy || !/^[A-F0-9]{12}$/.test(code)} className={s.primary}>
                          保留自己的小屋并加入
                        </button>
                      </form>
                    </>
                  )}
                </>
              )}
              {!home && panel !== 'sky' && panel !== 'together' && (
                <p>{busy ? '正在读取小屋…' : '暂无存档连接，请重新载入。'}</p>
              )}
            </div>
          </aside>
        )}
      </div>
      <nav className={s.dock} aria-label="小屋功能">
        {dock.map((id) => (
          <button key={id} aria-pressed={panel === id} onClick={() => switchTo(panel === id ? undefined : id)}>
            <Sticker id={id} />
            {titles[id]}
          </button>
        ))}
      </nav>
    </main>
  )
}
