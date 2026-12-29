'use client'

import { Loading, Trouble } from '@/shared/ui/States'
import { useCallback, useEffect, useState } from 'react'
import { ENOUGH_FALLS, plan, stepName, summary, weakness } from '../lib/plan'
import { DRILLS, SOURCES } from '../lib/drills'
import { whyName } from '../lib/plan'
import type { LineView } from '../lib/schema'
import dynamic from 'next/dynamic'
import { LineScreen } from './LineScreen'

// 编辑器（标岩点、传照片）新建/修改时才加载，列表首屏不背。
const Editor = dynamic(() => import('./Editor').then((m) => m.Editor))
import { useClimb } from './useClimb'
import { WatchReports } from '@/features/watch/components/WatchReports'
import s from './climb.module.css'

function Card({ line, open }: { line: LineView; open: () => void }) {
  const sum = summary(line)
  const status = sum.sent
    ? `完成 · 用了 ${sum.total} 次`
    : sum.total === 0
      ? '还没开始'
      : `${sum.total} 次 · 最高到${sum.best ? stepName(sum.best, sum.top) : '中间'}`
  return (
    <button className={s.line} onClick={open}>
      <span className={s.thumb}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {line.photo && <img src={line.photo} alt="" loading="lazy" />}
      </span>
      <span className={s.lineText}>
        <b>{line.name}</b>
        <small>{status}</small>
        {!sum.sent && sum.total > 0 && !line.gone && <em>{plan(line).now?.text}</em>}
      </span>
    </button>
  )
}

export function ClimbApp() {
  const climb = useClimb()
  const { lines } = climb
  const [route, setRoute] = useState('')

  // 用网址的 # 记住打开了哪条线，浏览器的返回键能用
  useEffect(() => {
    const read = () => setRoute(window.location.hash.slice(1))
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  const go = useCallback((to: string, replace = false) => {
    if (replace || !to) {
      history.replaceState(null, '', to ? '#' + to : window.location.pathname)
      setRoute(to)
    } else window.location.hash = to
    window.scrollTo(0, 0)
  }, [])

  const editing = route === 'new' || route.startsWith('edit-')
  const line = lines.find((l) => l.id === route.replace(/^edit-/, '')) ?? null

  const status = (
    <>
      {climb.pending > 0 && (
        <p role="status" className={s.toast}>
          {climb.volatile ? '本机存储不可用，记录还没同步，请先别关闭页面。' : `离线，已保存在本机 · ${climb.pending} 次，连上会自动补`}
        </p>
      )}
      {climb.old && !climb.pending && (
        <p role="status" className={s.toast}>
          现在没有网，看的是上次的样子。照样能记，连上会自动补。
        </p>
      )}
      {climb.notice && (
        <p role="status" className={s.toast}>
          {climb.notice}
          <button onClick={() => climb.setNotice('')}>知道了</button>
        </p>
      )}
    </>
  )

  if (!climb.ready) {
    return (
      <div className={s.page}>
        {climb.error ? (
          <Trouble onRetry={() => void climb.load()}>{climb.error}</Trouble>
        ) : (
          <Loading>正在读取你的线…</Loading>
        )}
      </div>
    )
  }

  if (editing && (route === 'new' || line)) {
    return (
      <>
        {status}
        <Editor
          key={route}
          line={line}
          gyms={climb.gyms}
          known={climb.known}
          onCancel={() => go(line?.id ?? '', true)}
          onSave={async (id, input, photo) => {
            await climb.change({ action: line ? 'edit' : 'create', id, line: input, photo })
            go(id, true)
          }}
        />
      </>
    )
  }

  if (line) {
    return (
      <>
        {status}
        <LineScreen
          key={line.id}
          line={line}
          lines={lines}
          gyms={climb.gyms}
          onTry={(item) => climb.log({ action: 'try', id: line.id, item })}
          onUndo={(item) => climb.log({ action: 'untry', id: line.id, item })}
          onEdit={() => go('edit-' + line.id, true)}
          onGone={async (gone) => {
            await climb.change({ action: 'gone', id: line.id, gone })
          }}
          onRemove={async () => {
            await climb.change({ action: 'remove', id: line.id })
            go('')
          }}
          onBack={() => go('')}
        />
      </>
    )
  }

  const sent = (l: LineView) => summary(l).sent !== null
  const groups = [
    { name: '在磕', list: lines.filter((l) => !l.gone && !sent(l)) },
    { name: '完成了', list: lines.filter(sent) },
    { name: '已拆线', list: lines.filter((l) => l.gone && !sent(l)) },
  ]
  const weak = weakness(lines)
  const worst = weak.whys[0]

  return (
    <div className={s.page}>
      {status}
      <div className={s.row}>
        <h1 className={s.h1}>我的线</h1>
        <button className={s.add} onClick={() => go('new')}>
          ＋ 新的线
        </button>
      </div>
      {lines.length === 0 && (
        <section className={s.card}>
          <h2 className={s.h2}>挑一条你总差一点的线</h2>
          <ol className={s.how}>
            <li>拍下墙，从起步到顶按顺序点一遍手点。</li>
            <li>每次掉下来，点一下掉在哪个点，再选原因。</li>
            <li>同一步掉满 3 次，就告诉你先单独练哪几步。</li>
          </ol>
          <p className={s.dim}>每次尝试都会自动存进健身记录，不用再记一遍。</p>
        </section>
      )}
      {groups.map(
        (g) =>
          g.list.length > 0 && (
            <section key={g.name}>
              <h2 className={s.small}>
                {g.name} · {g.list.length}
              </h2>
              <div className={s.lines}>
                {g.list.map((l) => (
                  <Card key={l.id} line={l} open={() => go(l.id)} />
                ))}
              </div>
            </section>
          )
      )}
      {weak.total > 0 && (
        <section className={s.card}>
          <h2 className={s.h2}>{weak.enough && worst ? `${weak.steep ? '仰角上' : ''}你最常因为${whyName(worst.why)}` : '你最常因为什么掉'}</h2>
          {weak.whys.map((w, i) => (
            <div key={w.why} className={s.bar}>
              <span>{whyName(w.why)}</span>
              <i>
                <b style={{ width: `${(w.count / worst.count) * 100}%` }} className={i ? '' : s.barTop} />
              </i>
              <strong>{w.count}</strong>
            </div>
          ))}
          {weak.enough && worst ? (
            <p className={s.drill}>
              <b>热身后练 10 分钟：</b>
              {DRILLS[worst.why].text}{' '}
              <a href={DRILLS[worst.why].source.url} target="_blank" rel="noreferrer">
                出处：{DRILLS[worst.why].source.name}
              </a>
            </p>
          ) : (
            <p className={s.dim}>再记 {ENOUGH_FALLS - weak.total} 次掉落，就能看出该练什么。</p>
          )}
        </section>
      )}
      <details className={s.more}>
        <summary>别伤到手指和肩膀，以及这些建议从哪来</summary>
        <p>先热身再磕。力量明显下降就收，难线不要连着两天磕，一周最好不超过两次。手指或肩膀疼就停下，几天不好去看医生。</p>
        <p>爬得越难，劳损风险越高；以前伤过的地方也更容易再伤。</p>
        <p>“同一步掉 3 次就拆开练”和“练 10 分钟”是这个 app 定的。其余来自这些教练文章和研究：</p>
        <ul>
          {SOURCES.map((x) => (
            <li key={x.url}>
              <a href={x.url} target="_blank" rel="noreferrer">
                {x.name}
              </a>
            </li>
          ))}
        </ul>
      </details>
      <WatchReports sport="climb" />
    </div>
  )
}
