'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { beginPick } from '@/features/workout/components/TodayPick'
import { pageOwner } from '@/shared/lib/accountClient'
import { ask } from '@/shared/ui/ask'
import { Loading, Trouble } from '@/shared/ui/States'
import type { LivePlan } from '../lib/activity'
import { duration, relativeDay, toMinutes, toTime } from '../lib/dates'
import { heroOf } from '../lib/hero'
import type { Overview } from '../lib/load'
import { LOOK } from '../lib/look'
import type { Option } from '../lib/recommendations'
import { KIND_NAME, type FeedbackReason } from '../lib/names'
import type { Checkin } from '../lib/schema'
import { useCoach } from './CoachContext'
import { dateLine, DayBar, Progress, Week } from './Pieces'
import { CheckinSheet, SwapSheet, TimeSheet } from './Sheets'
import { SkipSheet } from './PlanSheets'
import { Dot, Shell } from './Shell'
import s from './coach.module.css'

type Open = 'swap' | 'skip' | 'time' | 'body' | null

export function TodayView() {
  const { data, error, reload } = useCoach()
  if (!data)
    return (
      <Shell>
        {error ? <Trouble onRetry={() => void reload()}>没读出来：{error}</Trouble> : <Loading>正在看你最近的记录…</Loading>}
      </Shell>
    )
  return <Loaded data={data} />
}

function Loaded({ data }: { data: Overview }) {
  const { send, busy, say, error, reload } = useCoach()
  const router = useRouter()
  const [picked, setPicked] = useState(0)
  const [sheet, setSheet] = useState<Open>(null)
  const [editing, setEditing] = useState<LivePlan | null>(null)
  const ids = useRef(new Map<string, string>()) // 没存上时再点一次，用同一个编号，不会多出一项
  const hero = heroOf(data, picked)
  const { plan, option } = hero
  const look = LOOK[hero.kind]
  const today = data.today.date

  async function add(o: Option, time?: { date: string; start: string | null; minutes: number | null }) {
    const key = `${today}:${o.id}`
    const id = ids.current.get(key) ?? crypto.randomUUID()
    ids.current.set(key, id)
    const day = time?.date ?? today
    const ok = await send(
      {
        action: 'plan',
        coach: true,
        plan: {
          id,
          date: day,
          start: time ? time.start : o.start,
          minutes: time ? time.minutes : o.minutes,
          kind: o.kind,
          title: o.title,
          focus: o.focus,
          note: '',
          course: o.course,
          holes: o.holes,
          area: o.area,
          skills: [],
          practice: null,
          locked: false,
          status: 'planned',
        },
      },
      day === today ? '加进今天的计划了。' : `排到${relativeDay(day, today)}了。`
    )
    if (ok) {
      ids.current.delete(key)
      setPicked(0)
      setSheet(null)
    }
  }

  async function begin(p: LivePlan) {
    if (p.kind === 'gym' && data.gym?.moves.length) {
      try {
        if (!(await beginPick(data.gym, pageOwner()))) return
      } catch {
        say('请允许本机存储后再试。', true)
        return
      }
    }
    if (p.status !== 'in_progress' && !(await send({ action: 'patch', id: p.id, patch: { status: 'in_progress' }, rev: p.rev }))) return
    const to = whereToStart(p, today)
    if (to) router.push(to.href)
  }

  async function skip(p: LivePlan, reason: string) {
    if (await send({ action: 'patch', id: p.id, patch: { status: 'skipped', reason }, rev: p.rev }, '跳过了。')) setSheet(null)
  }

  const dismiss = async (o: Option, reason: FeedbackReason) => {
    if (await send({ action: 'feedback', feedback: { date: today, kind: o.kind, action: 'dismiss', reason, note: '' } }, '记住了，换了一个。')) {
      setPicked(0)
      setSheet(null)
    }
  }

  const body = (patch: Partial<Checkin>, done?: string) => {
    const old = data.body.checkin
    return send({ action: 'checkin', checkin: { overall: null, legs: null, arms: null, sleep: null, minutes: null, pain: false, ...old, ...patch, date: today } }, done)
  }
  const legs = data.body.checkin?.legs ?? null
  const reasons = option && hero.mode === 'suggest' ? option.reasons : []
  const start = plan ? whereToStart(plan, today) : null

  return (
    <Shell look={look} tall>
      <div className={s.cols}>
        <section className={s.hero} aria-label="今天的建议">
          <p className={s.date}>
            {dateLine(today)}
            {hero.note && ` · ${hero.note}`}
          </p>
          <h1 className={s.title}>{hero.title}</h1>
          {hero.sub && <p className={s.sub}>{hero.sub}</p>}
          {hero.mode === 'suggest' && option?.window && <DayBar {...option.window} now={data.now} />}
          {plan?.start && <DayBar from={plan.start} until={toTime(Math.min(24 * 60 - 1, toMinutes(plan.start) + (plan.minutes ?? 60)))} label={`${plan.start} 开始`} now={data.now} />}

          {reasons.length > 0 && (
            <ul className={s.reasons}>
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          {plan?.focus && <p className={s.reasons}>这次留意：{plan.focus}</p>}
          {((option?.kind === 'gym' && hero.mode === 'suggest') || plan?.kind === 'gym') && data.gym && data.gym.moves.length > 0 && (
            <details className={s.moves}>
              <summary>{data.gym.moves.length} 个动作</summary>
              <ul>
                {data.gym.moves.map((m) => (
                  <li key={m.name}>
                    <span>{m.name}</span>
                    <small>
                      {m.chooseWeight ? '自选重量' : m.weight ? `${m.weight} ${data.gym!.unit}` : '自重'} × {m.reps ?? '?'} 次 × {m.sets} 组
                    </small>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {hero.mode === 'suggest' && option && (
            <div className={s.actions}>
              <button type="button" className={s.primary} disabled={busy} onClick={() => void add(option)}>
                加入计划
              </button>
              <button type="button" className={s.ghost} disabled={busy} onClick={() => setSheet('swap')}>
                换一个
              </button>
              {option.kind !== 'rest' && (
                <button type="button" className={s.ghost} disabled={busy} onClick={() => setSheet('time')}>
                  改时间
                </button>
              )}
            </div>
          )}
          {plan && (
            <>
              <div className={s.actions}>
                {start ? (
                  <button type="button" className={s.primary} disabled={busy} onClick={() => void begin(plan)}>
                    {start.label}
                  </button>
                ) : (
                  <button type="button" className={s.primary} disabled={busy} onClick={() => void send({ action: 'patch', id: plan.id, patch: { status: 'completed' }, rev: plan.rev }, '记下了。')}>
                    {plan.kind === 'rest' ? '休息过了' : '做完了'}
                  </button>
                )}
                {plan.kind !== 'rest' && (
                  <button type="button" className={s.ghost} disabled={busy} onClick={() => setEditing(plan)}>
                    改时间
                  </button>
                )}
                <button type="button" className={s.ghost} disabled={busy} onClick={() => setSheet('skip')}>
                  跳过
                </button>
              </div>
              {start && (
                <p className={s.hint}>
                  {start.hint}{' '}
                  <button type="button" className={s.link} disabled={busy} onClick={() => void send({ action: 'patch', id: plan.id, patch: { status: 'completed' }, rev: plan.rev }, '标成完成了。')}>
                    直接标成完成
                  </button>
                </p>
              )}
            </>
          )}
          {hero.mode === 'done' && (
            <ul className={s.done}>
              {hero.done.map((a) => (
                <li key={a.key}>
                  <Link href={a.href}>
                    {a.title}
                    {a.detail && <small>{a.detail}</small>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {hero.mode === 'done' && option && (
            <button type="button" className={s.ghost} onClick={() => setSheet('swap')}>
              还想动一动
            </button>
          )}
          {hero.mode === 'suggest' && option && option.unknown.length > 0 && <p className={s.hint}>{option.unknown.join('')}</p>}
          {data.missing.length > 0 && <p className={s.hint}>{data.missing.join('、')}这次没读出来，上面没算进去。</p>}
          {error && (
            <p className={s.hint} role="alert">
              没更新成：{error}{' '}
              <button type="button" className={s.link} onClick={() => void reload()}>
                再试一次
              </button>
            </p>
          )}
        </section>

        <div className={s.side}>
          {data.setup === 'new' && <SetupNudge />}
          {data.body.ask && (
            <section className={s.body} aria-label="腿累不累">
              <button type="button" className={s.bodyName} onClick={() => setSheet('body')}>
                <b>腿累不累</b>
                <small>{legs ? '点这里记别的' : '点一下就记好'}</small>
              </button>
              <div className={s.scale}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" aria-pressed={legs === n} aria-label={`${n}，${['不累', '有一点', '一般', '累', '很累'][n - 1]}`} disabled={busy} onClick={() => void body({ legs: legs === n ? null : n }, legs === n ? '清掉了。' : n >= 4 ? '记下了，建议跟着改了。' : '记下了。')}>
                    {n}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className={s.block}>
            <header>
              <h2>这周</h2>
              <small>{data.activeDays ? `练了 ${data.activeDays} 天` : '还没开始'}</small>
            </header>
            <Week week={data.week} today={today} />
            <p className={s.hint}>
              <Link href="/apps/workout/coach/plan">排这几天</Link>，<Link href="/apps/workout/coach/compare">周末滑雪还是打球</Link>
            </p>
          </section>

          {data.next.length > 0 && (
            <section className={s.block}>
              <header>
                <h2>接下来</h2>
              </header>
              <ul className={s.rows}>
                {data.next.map((p) => (
                  <li key={p.id}>
                    <button type="button" className={s.row} onClick={() => setEditing(p)}>
                      <Dot kind={p.kind} hollow size={28} />
                      <span className={s.rowMain}>
                        <b>{p.title}</b> <small>{relativeDay(p.date, today)}</small>
                      </span>
                      <span className={s.rowEnd}>
                        <small>{p.start ?? (p.minutes ? duration(p.minutes) : '')}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.swingMatches.map(({ swing, practice }) => (
            <section key={swing.key} className={s.askRow}>
              <p>
                {relativeDay(swing.date, today)}的挥杆（{swing.detail}）是在那次{KIND_NAME[practice.sport]}里录的吗？
              </p>
              <div>
                <button type="button" className={s.small} disabled={busy} onClick={() => void send({ action: 'link', link: { swing: swing.sourceId, to: practice.key, objective: '' } }, '连上了，不会再单独算一次。')}>
                  是
                </button>
                <button type="button" className={s.small} disabled={busy} onClick={() => void send({ action: 'link', link: { swing: swing.sourceId, to: null, objective: '' } }, '好，分开算。')}>
                  不是
                </button>
              </div>
            </section>
          ))}

          {data.progress.length > 0 && (
            <section className={s.block}>
              <header>
                <h2>最近进步</h2>
              </header>
              <Progress rows={data.progress} />
            </section>
          )}
          {data.empty && (
            <p className={s.hint}>
              还没有运动记录。在<Link href="/apps/workout">健身记录</Link>、<Link href="/apps/golf">球场日记</Link>、<Link href="/apps/ski">滑雪</Link>里记一次，这里的建议就会跟着你的记录走。
            </p>
          )}
        </div>
      </div>

      {sheet === 'skip' && plan && <SkipSheet title={plan.title} busy={busy} close={() => setSheet(null)} skip={(reason) => void skip(plan, reason)} />}
      {sheet === 'swap' && (
        <SwapSheet
          current={hero.mode === 'suggest' ? option : null}
          options={data.today.options}
          out={data.today.out}
          busy={busy}
          close={() => setSheet(null)}
          pick={(o) => {
            setPicked(data.today.options.indexOf(o))
            setSheet(null)
            if (hero.mode === 'done') void add(o)
          }}
          dismiss={dismiss}
          undo={(kind) => void send({ action: 'feedback', feedback: { date: today, kind, action: 'accept', reason: null, note: '' } }, '好，又放回来了。')}
        />
      )}
      {sheet === 'time' && option && <TimeSheet title={option.title} today={today} start={option.start} minutes={option.minutes} date={today} until={option.window?.until ?? null} busy={busy} close={() => setSheet(null)} save={(t) => void add(option, t)} />}
      {editing && (
        <TimeSheet
          title={editing.title}
          today={today}
          date={editing.date}
          start={editing.start}
          minutes={editing.minutes}
          until={null}
          busy={busy}
          close={() => setEditing(null)}
          save={async (t) => {
            if (await send({ action: 'patch', id: editing.id, patch: { ...t, status: 'planned' }, rev: editing.rev }, '改好了。')) setEditing(null)
          }}
          remove={async () => {
            if ((await ask(`不要「${editing.title}」这项计划了？`, { yes: '去掉', danger: true })) && (await send({ action: 'patch', id: editing.id, patch: { status: 'cancelled' }, rev: editing.rev }, '去掉了。'))) setEditing(null)
          }}
        />
      )}
      {sheet === 'body' && (
        <CheckinSheet
          value={data.body.checkin}
          busy={busy}
          close={() => setSheet(null)}
          save={async (c) => {
            if (await body(c, '记下了。')) setSheet(null)
          }}
        />
      )}
    </Shell>
  )
}

/** 从计划去哪里开始。记录还是记在各自的 app 里，记完这里自动算完成。 */
export function whereToStart(p: Pick<LivePlan, 'id' | 'kind' | 'course' | 'date' | 'practice' | 'minutes'>, today: string): { href: string; label: string; hint: string } | null {
  if (p.kind === 'gym') return { href: '/apps/workout/live', label: '开始训练', hint: '训练保存以后，这项自动算完成。' }
  if (p.kind === 'golf_round') return { href: `/apps/golf#play${p.course ? `/${p.course}` : ''}`, label: '开始下场', hint: '一洞一洞记，打完存进球场日记，这项自动算完成。' }
  if (p.kind === 'golf_practice') return { href: p.practice ? `/apps/workout/coach/practice/${p.id}` : `/apps/workout/coach/practice${p.minutes ? `?minutes=${p.minutes}` : ''}`, label: p.practice ? '开始练' : '安排怎么练', hint: '练完存进健身记录，这项自动算完成。' }
  if (p.kind === 'climbing') return { href: '/apps/workout', label: '去记抱石', hint: '记完以后，这项自动算完成。' }
  if (p.kind === 'ski') return { href: `/apps/ski?day=${today}`, label: '看雪况和路况', hint: '滑完在滑雪里记一笔，这项自动算完成。' }
  if (p.kind === 'swing_analysis') return { href: '/apps/swing', label: '去录挥杆', hint: '数据存好以后，这项自动算完成。' }
  return null
}

function SetupNudge() {
  const { send, busy } = useCoach()
  return (
    <section className={s.nudge}>
      <p>
        <b>说一下你看重什么</b>
        <small>三个问题，都可以不填。建议会按这个排先后。</small>
      </p>
      <div>
        <Link href="/apps/workout/coach/setup" className={s.small}>
          去填
        </Link>
        <button type="button" className={s.link} disabled={busy} onClick={() => void send({ action: 'skip-setup' }, '好，按你的记录来。以后可以在右上角「更多」里填。')}>
          不用了
        </button>
      </div>
    </section>
  )
}
