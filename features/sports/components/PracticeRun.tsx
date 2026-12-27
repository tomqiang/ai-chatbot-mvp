'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Sheet } from '@/features/workout/components/Tools'
import { accountKey } from '@/shared/lib/accountClient'
import { Loading, Trouble } from '@/shared/ui/States'
import type { LivePlan } from '../lib/activity'
import { relativeDay } from '../lib/dates'
import type { GolfDesk } from '../lib/golfDesk'
import { LOOK } from '../lib/look'
import { ballsDone, resultLine, totalMinutes } from '../lib/practice'
import type { Practice, PracticeBlock } from '../lib/schema'
import { useCoach } from './CoachContext'
import { Shell } from './Shell'
import { useDesk } from './useDesk'
import s from './coach.module.css'

const LOOKS = LOOK.golf_practice

/** 练的时候用的那一页：一步一步来，边打边记几球做到，练完存进健身记录。 */
export function PracticeRun({ id }: { id: string }) {
  const { desk, error, reload } = useDesk()
  if (!desk) return <Shell look={LOOKS}>{error ? <Trouble onRetry={() => void reload()}>没读出来：{error}</Trouble> : <Loading />}</Shell>
  const plan = desk.plans.find((p) => p.id === id)
  if (!plan?.practice)
    return (
      <Shell look={LOOKS}>
        <p className={s.hint}>
          这次练习已经不在了。<Link href="/apps/workout/coach/practice">再安排一次</Link>
        </p>
      </Shell>
    )
  return <Run plan={plan} desk={desk} reload={reload} />
}

function Run({ plan, desk, reload }: { plan: LivePlan; desk: GolfDesk; reload: () => Promise<void> }) {
  const router = useRouter()
  const { send, busy, say } = useCoach()
  const key = accountKey(`practice:${plan.id}`)
  const ended = plan.status === 'completed' && !plan.auto
  // 练习场信号常常不好：每点一下先存在这台设备上，练完才发出去
  const began = useRef(Date.now())
  const [p, setP] = useState<Practice>(() => {
    if (ended) return plan.practice!
    try {
      const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as { began?: number; practice: Practice } | null
      if (kept?.practice?.blocks?.length === plan.practice!.blocks.length) {
        // 接着上次的时间算；隔了半天以上就当重新开始
        if (kept.began && Date.now() - kept.began < 12 * 3_600_000) began.current = kept.began
        return kept.practice
      }
    } catch {
      /* 读不懂就从头来 */
    }
    return plan.practice!
  })
  const [at, setAt] = useState(() => Math.max(0, p.blocks.findIndex((b) => !b.done)))
  const [ending, setEnding] = useState(false)
  const change = useCallback(
    (next: Practice) => {
      setP(next)
      try {
        localStorage.setItem(key, JSON.stringify({ began: began.current, practice: next }))
      } catch {
        say('这台设备存不下了，先别关这个页面。', true)
      }
    },
    [key, say]
  )
  // 从首页的计划直接点进来的，也算开始了
  useEffect(() => {
    if (plan.status === 'planned') void send({ action: 'patch', id: plan.id, patch: { status: 'in_progress' } })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const set = (patch: Partial<PracticeBlock>) => change({ ...p, blocks: p.blocks.map((b, i) => (i === at ? { ...b, ...patch } : b)) })
  const b = p.blocks[at]
  // 数过球的就算做了，提前结束也不丢
  const kept: Practice = { ...p, blocks: p.blocks.map((x) => (x.of ? { ...x, done: true } : x)) }
  const done = kept.blocks.filter((x) => x.done).length
  const spent = Math.round((Date.now() - began.current) / 300_000) * 5
  const planned = kept.blocks.filter((x) => x.done).reduce((n, x) => n + x.minutes, 0)
  const swings = desk.links.filter((l) => l.plan === plan.id || (l.to && (l.to === plan.matched?.key || plan.matched?.aliases.includes(l.to))))

  if (ended)
    return (
      <Shell look={LOOKS}>
        <p className={s.date}>{relativeDay(plan.date, desk.today)}练完了</p>
        <h1 className={s.h1}>{plan.title}</h1>
        {resultLine(p) && <p className={s.sub}>{resultLine(p)}</p>}
        <ol className={s.steps}>
          {p.blocks.map((x) => (
            <li key={x.id}>
              <div>
                <b>{x.title}</b>
                <small>{x.done ? (x.of ? `${x.hit ?? 0}/${x.of}` : '做了') : '没做'}</small>
              </div>
              {x.baseline && <p className={s.dim}>之前：{x.baseline.replace(/。$/, '')}。</p>}
              {x.note && <p>{x.note}</p>}
            </li>
          ))}
        </ol>
        {p.keep && <p className={s.reasons}>管用的：{p.keep}</p>}
        {p.drop && <p className={s.reasons}>不管用的：{p.drop}</p>}
        {p.feel && <p className={s.hint}>感觉比上次{{ better: '好', same: '差不多', worse: '差' }[p.feel]}。</p>}
        <div className={s.actions}>
          {plan.matched && (
            <Link className={s.small} href={plan.matched.href}>
              看健身记录里那条
            </Link>
          )}
          <Link className={s.small} href="/apps/swing">
            {swings.length ? `关联了 ${swings.length} 组挥杆` : '关联挥杆'}
          </Link>
          <Link className={s.small} href={`/apps/workout/coach/practice?focus=${p.focus}`}>
            再练一次
          </Link>
        </div>
        <p className={s.hint}>下次打完球记了记分卡，「进步」里会拿练之前和之后比。</p>
      </Shell>
    )

  return (
    <Shell look={LOOKS}>
      <p className={s.date}>
        {plan.title} · 第 {at + 1} 步，一共 {p.blocks.length} 步
      </p>
      <h1 className={s.h1}>{b.title}</h1>
      <p className={s.sub}>
        {b.minutes} 分钟{b.balls ? `，约 ${b.balls} 球` : ''}
      </p>
      <p className={s.reasons}>{b.target}。</p>
      {b.finish && b.measure && (
        <p className={s.hint}>
          {b.measure}。做到算完成：{b.finish}。{b.baseline ? `之前：${b.baseline.replace(/。$/, '')}。` : ''}
        </p>
      )}
      {b.measure && (
        <>
          <div className={s.tally} aria-live="polite">
            <b>
              {b.hit ?? 0}
              <span>/{b.of ?? 0}</span>
            </b>
            <small>{b.of ? `做到 ${Math.round(((b.hit ?? 0) / b.of) * 100)}%` : '每打一球点一下'}</small>
          </div>
          <div className={s.hitRow}>
            <button type="button" className={s.hit} disabled={(b.of ?? 0) >= 300} onClick={() => set({ hit: (b.hit ?? 0) + 1, of: (b.of ?? 0) + 1 })}>
              做到了
            </button>
            <button type="button" className={s.miss} disabled={(b.of ?? 0) >= 300} onClick={() => set({ hit: b.hit ?? 0, of: (b.of ?? 0) + 1 })}>
              没做到
            </button>
          </div>
          <div className={s.undoRow}>
            <button type="button" className={s.link} disabled={!b.hit} onClick={() => set({ hit: b.hit! - 1, of: b.of! - 1 })}>
              少一个做到
            </button>
            <button type="button" className={s.link} disabled={!b.of || (b.hit ?? 0) >= b.of} onClick={() => set({ of: b.of! - 1 })}>
              少一个没做到
            </button>
          </div>
        </>
      )}
      <input type="text" className={s.jot} maxLength={300} placeholder="这一步记一句（可以不写）" aria-label="这一步记一句" value={b.note} onChange={(e) => set({ note: e.target.value })} />
      {b.swing && (
        <p className={s.hint}>
          想看动作有没有变，可以<Link href="/apps/swing">录一段挥杆</Link>，存好以后点「关联练习记录」。
        </p>
      )}
      <div className={s.actions}>
        <button
          type="button"
          className={s.primary}
          disabled={busy}
          onClick={() => {
            change({ ...p, blocks: p.blocks.map((x, i) => (i === at ? { ...x, done: true } : x)) })
            if (at === p.blocks.length - 1) setEnding(true)
            else setAt(at + 1)
            window.scrollTo(0, 0)
          }}
        >
          {at === p.blocks.length - 1 ? '练完了' : `下一步：${p.blocks[at + 1].title}`}
        </button>
        {at > 0 && (
          <button type="button" className={s.ghost} onClick={() => setAt(at - 1)}>
            上一步
          </button>
        )}
      </div>
      <button type="button" className={s.link} onClick={() => setEnding(true)}>
        提前结束
      </button>
      <ol className={s.dots} aria-label="所有步骤">
        {p.blocks.map((x, i) => (
          <li key={x.id}>
            <button type="button" aria-current={i === at ? 'step' : undefined} onClick={() => setAt(i)}>
              {x.done ? '✓ ' : ''}
              {x.title}
            </button>
          </li>
        ))}
      </ol>
      {ending && (
        <Finish
          practice={kept}
          desk={desk}
          plan={plan}
          done={done}
          minutes={spent >= 5 && spent <= totalMinutes(p) * 2 ? spent : planned || totalMinutes(p)}
          busy={busy}
          close={() => setEnding(false)}
          save={async (next, minutes, record, place) => {
            change(next)
            if (!(await send({ action: 'finish', id: plan.id, minutes, practice: next, record, place }, '记下了，健身记录里也有了。'))) return
            try {
              localStorage.removeItem(key)
            } catch {
              /* 没关系 */
            }
            setEnding(false)
            await reload()
            router.refresh()
          }}
        />
      )}
    </Shell>
  )
}

function Finish({ practice, desk, plan, done, minutes, busy, close, save }: { practice: Practice; desk: GolfDesk; plan: LivePlan; done: number; minutes: number; busy: boolean; close: () => void; save: (p: Practice, minutes: number, record: string | null, place: string) => Promise<void> }) {
  const [p, setP] = useState(practice)
  const [len, setLen] = useState(String(minutes))
  const [place, setPlace] = useState(desk.place)
  // 今天已经自己记过的练习（比如传过测距仪截图），问一句是不是同一次，免得算两遍
  const same = desk.practices.filter((a) => a.date === plan.date && (!a.plan || a.plan === plan.id))
  const [record, setRecord] = useState<string | null>(same[0]?.key ?? null)
  const n = Math.round(Number(len))
  return (
    <Sheet plain title="练得怎么样" close={close}>
      <div className={s.sheet}>
        <p className={s.sum}>
          做了 {done} 步{ballsDone(p) ? `，大约 ${ballsDone(p)} 球` : ''}
          {resultLine(p) ? `。${resultLine(p)}` : ''}。
        </p>
        <section>
          <h3>感觉比上次</h3>
          <div className={s.chips}>
            {(['better', 'same', 'worse'] as const).map((f) => (
              <button key={f} type="button" aria-pressed={p.feel === f} onClick={() => setP({ ...p, feel: p.feel === f ? null : f })}>
                {{ better: '好一点', same: '差不多', worse: '差一点' }[f]}
              </button>
            ))}
          </div>
        </section>
        <section className={s.fields}>
          <label>
            管用的
            <input type="text" maxLength={300} value={p.keep} placeholder="下次接着用" onChange={(e) => setP({ ...p, keep: e.target.value })} />
          </label>
          <label>
            不管用的
            <input type="text" maxLength={300} value={p.drop} placeholder="可以不填" onChange={(e) => setP({ ...p, drop: e.target.value })} />
          </label>
          <label>
            练了多少分钟
            <input type="number" inputMode="numeric" min={1} max={720} value={len} onChange={(e) => setLen(e.target.value)} />
          </label>
          <label>
            在哪练的
            <input type="text" maxLength={80} value={place} placeholder="可以不填" onChange={(e) => setPlace(e.target.value)} />
          </label>
        </section>
        {same.length > 0 && (
          <section>
            <h3>今天健身记录里已经有高尔夫练习，是这次吗</h3>
            <div className={s.chips}>
              {same.map((a) => (
                <button key={a.key} type="button" aria-pressed={record === a.key} onClick={() => setRecord(a.key)}>
                  就是「{a.detail || a.title}」
                </button>
              ))}
              <button type="button" aria-pressed={record === null} onClick={() => setRecord(null)}>
                不是，另外记一条
              </button>
            </div>
          </section>
        )}
        <div className={s.sheetActions}>
          <button type="button" className={s.primary} disabled={busy || !(n >= 1 && n <= 720)} onClick={() => void save(p, n, record, place.trim())}>
            {busy ? '正在存…' : '存进健身记录'}
          </button>
        </div>
      </div>
    </Sheet>
  )
}
