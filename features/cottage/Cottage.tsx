'use client'

import { ask } from '@/shared/ui/ask'
import { accountFetch } from '@/shared/lib/accountClient'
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
import { decor } from './model'
import {
  defaults,
  door,
  fits,
  labels,
  mainNames,
  movable,
  names,
  present,
  zones,
  type Zone,
  type Positions,
  type Piece,
} from './placement'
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
// 和点家具去的地方是同一份，给键盘和读屏用
const doors = [door('living', 'shelf'), door('study', 'sofa'), door('bedroom', 'sofa'), door('living', 'sofa')].flatMap((d) => d ?? [])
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
  const [touched, setTouched] = useState<Piece>()
  const lock = useRef(false)
  const [zone, setZone] = useState<Zone>('living')
  const [history, setHistory] = useState<Positions[]>([])
  const [selected, select] = useState<Piece>('sofa')
  const editing = history.length > 0
  const activeEdit = useRef(false)
  const stopEdit = () => {
    activeEdit.current = false
    setHistory([])
    setMessage('')
  }
  const poses = useMemo(() => history.at(-1) ?? home?.positions?.[zone] ?? defaults(zone), [history, home, zone])
  const base = useMemo(() => decor(home ?? { layout: initial }, zone), [zone, home])
  function startEdit() {
    if (busy || !home) return
    setPreview(undefined)
    setPanel(undefined)
    setMessage('')
    activeEdit.current = true
    select('sofa')
    setHistory([poses])
    stage.current?.view(0)
  }
  const current = light === 'auto' ? localLight(now?.getHours() ?? 12) : light
  const doing =
    activity ??
    (zone === 'study'
      ? 'read'
      : zone === 'bedroom'
        ? 'nap'
        : weather === 'rain'
          ? 'tea'
          : !now
            ? 'hello'
            : (['hello', 'tea', 'read', 'hello', 'tea', 'hello', 'nap'] as const)[now.getDate() % 7])
  const layout = useMemo(() => (preview ? { ...base, [slot]: preview } : base), [base, slot, preview])
  const switchTo = useCallback((next?: Panel) => {
    if (activeEdit.current) return
    setPreview(undefined)
    setPanel(next)
  }, [])
  const request = useCallback(async (command: Record<string, unknown>, before?: Snapshot) => {
    if (lock.current || (command.type === 'read' && activeEdit.current)) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const res = await accountFetch('/api/cottage', {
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
      if (command.type === 'arrange') {
        activeEdit.current = false
        setHistory([])
      }
      if (command.type !== 'read') {
        setPreview(undefined)
        setPlace('')
        setCode('')
        setMessage(
          command.type === 'arrange'
            ? '家具摆好了！'
            : command.type === 'equip'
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
  const send = (cmd: Record<string, unknown>) => request(cmd, home)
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
        stage.current = mount(canvas.current, (what) => {
          if (activeEdit.current) return
          if (what !== 'bubu' && what !== 'yier') {
            setMessage('')
            return setTouched(what)
          }
          setTouched(undefined)
          const panda = what === 'yier'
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
  useEffect(() => {
    if (!touched) return
    const timer = setTimeout(() => setTouched(undefined), 8000)
    return () => clearTimeout(timer)
  }, [touched])
  const way = touched && !editing ? door(zone, touched) : undefined
  const postcard = home?.places[0] || ''
  const sceneKey = JSON.stringify({ zone, layout, light: current, weather, activity: doing, place: postcard })
  useEffect(() => {
    if (loaded) stage.current?.update(JSON.parse(sceneKey))
  }, [loaded, sceneKey])
  const blocked = useCallback(() => setMessage('这里挤不下，换个位置试试吧。'), [])
  const commit = useCallback(
    (next: Positions) => {
      if (!fits(zone, layout, next)) {
        blocked()
        return
      }
      setMessage('')
      setHistory((old) => [...old.slice(-39), next])
    },
    [blocked, zone, layout],
  )
  useEffect(() => {
    if (loaded) stage.current?.position(poses, editing && !busy ? { selected, select, commit, blocked } : undefined)
  }, [loaded, sceneKey, poses, editing, selected, commit, blocked, busy])
  const price = preview && !home?.owned.includes(preview) ? goods[preview][1] : 0
  const time = now?.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return (
    <main className={s.page} data-light={current}>
      <header className={s.bar}>
        <Link className={s.circle} href="/" aria-label="返回应用中心">
          <Icon id="back" />
        </Link>
        <h1>布布和一二的小屋</h1>
        <nav aria-label="选择房间" className={s.zones}>
          {zones.map((id) => (
            <button
              key={id}
              disabled={editing || busy}
              aria-pressed={zone === id}
              onClick={() => {
                setZone(id)
                setTouched(undefined)
                setPreview(undefined)
                setActivity(undefined)
                setMessage('')
                stage.current?.view(0)
              }}
            >
              <span aria-hidden>{id === 'living' ? '☕' : id === 'bedroom' ? '☾' : '✎'}</span>
              {names[id]}
            </button>
          ))}
        </nav>
        <button disabled={editing} className={s.coins} onClick={() => switchTo('wallet')} aria-label="我的金币">
          <Sticker id="coin" />
          {home?.balance ?? '…'}
          <Icon id="plus" />
        </button>
        <button disabled={editing} className={s.pair} onClick={() => switchTo('pair')} aria-label="双人合住">
          <Icon id="pair" />
          <span>{home?.paired ? '合住中' : '合住'}</span>
        </button>
      </header>
      <div className={s.body}>
        <section className={s.scene}>
          <button disabled={editing} className={s.time} onClick={() => switchTo('sky')}>
            <Icon id={current === 'night' ? 'moon' : 'sun'} />
            {time} <span>·</span> {skies[weather]}
          </button>
          <div className={s.shadow} />
          <canvas ref={canvas} role="img" aria-label="小屋全景，拖动旋转，点布布或一二互动" className={s.canvas} />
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
                {editing && (
                  <button disabled={busy} onClick={() => void send({ type: 'arrange', zone, positions: poses })}>
                    再存一次
                  </button>
                )}
                <button
                  onClick={() => {
                    setPreview(undefined)
                    stopEdit()
                    void request({ type: 'read' })
                  }}
                >
                  重新载入
                </button>
              </>
            ) : message ? (
              message
            ) : way ? (
              <>
                {way.say}
                <Link href={way.href}>{way.name}</Link>
              </>
            ) : (
              (editing ? '拖动家具，或选好后点地板' : !panel ? '拖动旋转 · 点布布、一二、书柜试试' : '')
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
                        {key === 'sofa' ? mainNames[zone] : sections[key]}
                      </button>
                    ))}
                  </div>
                  <p>选一件试摆，确认后再保存。</p>
                  {choices[slot].map((id) => (
                    <button
                      key={id}
                      className={s.item}
                      aria-pressed={(preview ?? base[slot]) === id}
                      onClick={() => setPreview(id)}
                    >
                      <i style={{ backgroundColor: goods[id][2] }} />
                      {slot === 'sofa' && zone !== 'living'
                        ? goods[id][0].replace(/双人座|贝壳椅|条纹沙发/, '') + mainNames[zone]
                        : goods[id][0]}
                      <small>
                        {id === base[slot] ? (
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
                    disabled={busy || !preview || preview === base[slot] || price > home.balance}
                    onClick={() => preview && send({ type: 'equip', zone, slot, item: preview })}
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
                  <h3>从小屋出发</h3>
                  <div className={s.grid}>
                    {doors.map(({ name, href }) => (
                      <Link key={href} href={href}>
                        {name}
                      </Link>
                    ))}
                  </div>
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
                        onClick={async () => {
                          if (await ask('确定结束合住吗？家具和明信片留在原小屋。', { yes: '结束合住' })) void send({ type: 'leave' })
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
      {editing ? (
        <section className={s.edit} aria-label="移动家具">
          <div>
            {movable
              .filter((id) => present(base, id))
              .map((id) => (
                <button disabled={busy} aria-pressed={selected === id} key={id} onClick={() => select(id)}>
                  {id === 'sofa' ? mainNames[zone] : labels[id]}
                </button>
              ))}
          </div>
          <div>
            <button disabled={busy} onClick={stopEdit}>
              取消
            </button>
            <button
              disabled={busy || history.length < 2}
              onClick={() => {
                setHistory((h) => h.slice(0, -1))
                setMessage('')
              }}
            >
              撤销
            </button>
            <button disabled={busy} onClick={() => commit(defaults(zone))}>
              复原
            </button>
            <button
              disabled={busy}
              onClick={() =>
                commit({ ...poses, [selected]: { ...poses[selected], turn: (poses[selected].turn + 1) % 4 } })
              }
            >
              旋转
            </button>
            <button
              disabled={busy}
              className={s.confirm}
              onClick={() => void send({ type: 'arrange', zone, positions: poses })}
            >
              保存
            </button>
          </div>
        </section>
      ) : (
        <nav className={s.dock} aria-label="小屋功能">
          <button disabled={!home || busy || !loaded} onClick={startEdit}>
            <Sticker id="move" />
            移动家具
          </button>
          {dock.map((id) => (
            <button key={id} aria-pressed={panel === id} onClick={() => switchTo(panel === id ? undefined : id)}>
              <Sticker id={id} />
              {titles[id]}
            </button>
          ))}
        </nav>
      )}
    </main>
  )
}
