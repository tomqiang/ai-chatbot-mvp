'use client'

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Loading, Trouble } from '@/shared/ui/States'
import { formatCost } from './lib'
import {
  FREE,
  VERCEL_LIMITS,
  addDays,
  formatBytes,
  formatCount,
  formatDay,
  formatPercent,
  monthTrend,
  stockTrend,
  type Report,
  type Trend,
} from './resources'
import { TrendChart } from './TrendChart'
import styles from './resources.module.css'

type Tab = 'db' | 'site' | 'files' | 'ai'
const TABS: { key: Tab; label: string }[] = [
  { key: 'db', label: '数据库' },
  { key: 'site', label: '网站' },
  { key: 'files', label: '文件' },
  { key: 'ai', label: 'AI' },
]
const NEAR = 0.8
const VERCEL = 'https://vercel.com/dashboard'

export function ResourcePanel() {
  const [tab, setTab] = useState<Tab>('db')
  const [report, setReport] = useState<Report | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const response = await fetch('/api/overview/resources', { cache: 'no-store' })
      if (!response.ok) throw new Error(String(response.status))
      setReport((await response.json()) as Report)
    } catch {
      setFailed(true)
    }
  }, [])
  useEffect(() => void load(), [load])

  return (
    <section className={styles.panel} aria-labelledby="resources">
      <h2 id="resources" className={styles.heading}>
        全站资源
      </h2>
      <div className={styles.tabs} role="group" aria-label="看哪一样">
        {TABS.map(({ key, label }) => (
          <button key={key} type="button" className={key === tab ? styles.on : undefined} aria-pressed={key === tab} onClick={() => setTab(key)}>
            {label}
            {report && nearLimit(key, report) && <span className={styles.mark}>▲ 快满</span>}
          </button>
        ))}
      </div>
      {tab === 'site' ? (
        <Site />
      ) : failed ? (
        <Trouble onRetry={load}>资源用量没读出来。</Trouble>
      ) : !report ? (
        <Loading>正在读取用量…</Loading>
      ) : (
        <ResourceView tab={tab} report={report} onRetry={load} />
      )}
    </section>
  )
}

// 拆出来是为了测试能直接给数据。
export function ResourceView({ tab, report, onRetry }: { tab: Exclude<Tab, 'site'>; report: Report; onRetry?: () => void }) {
  const { today } = report

  if (tab === 'db') {
    if (!report.db) return <Trouble onRetry={onRetry}>数据库次数读不到，这里不猜。</Trouble>
    const trend = monthTrend(report.db, today, FREE.dbCommands)
    const partial = report.db.since > today.slice(0, 8) + '01'
    return (
      <>
        <Card label="数据库读写次数 · 本月" used={`约 ${formatCount(trend.used)}`} limit={formatCount(FREE.dbCommands)}>
          <Outlook trend={trend} today={today} format={formatCount} limit={FREE.dbCommands} partial={partial ? report.db.since : null} />
          <TrendChart
            trend={trend}
            today={today}
            limit={FREE.dbCommands}
            limitLabel={`免费上限 ${formatCount(FREE.dbCommands)}`}
            title="数据库读写次数"
            format={formatCount}
            flow
          />
        </Card>
        <div className={styles.card}>
          <Meter name="读写次数" used={trend.used} limit={FREE.dbCommands} format={formatCount} />
          <Row name="占用空间">
            读不到，上限 {formatBytes(FREE.dbBytes)}，<Vercel>去 Vercel 看</Vercel>
          </Row>
          <p className={styles.note}>
            次数是网站自己抽样数的，会有一点出入。{partial && `从 ${formatDay(report.db.since)} 开始数，之前用掉的没算进来。`}
          </p>
        </div>
      </>
    )
  }

  if (tab === 'files') {
    if (!report.files) return <Trouble onRetry={onRetry}>文件用量读不到，这里不猜。</Trouble>
    const { bytes, ops, days } = report.files
    const trend = stockTrend(days, bytes, today, FREE.fileBytes)
    return (
      <>
        <Card label="照片和素材占的空间" used={formatBytes(bytes)} limit={formatBytes(FREE.fileBytes)}>
          <Outlook trend={trend} today={today} format={formatBytes} limit={FREE.fileBytes} stock />
          <TrendChart
            trend={trend}
            today={today}
            limit={FREE.fileBytes}
            limitLabel={`免费上限 ${formatBytes(FREE.fileBytes)}`}
            title="文件空间"
            format={formatBytes}
            flow={false}
          />
        </Card>
        <div className={styles.card}>
          <Meter name="空间" used={bytes} limit={FREE.fileBytes} format={formatBytes} />
          <Meter name="上传次数，近 31 天" used={ops} limit={FREE.fileOps} format={(n) => n.toLocaleString('en-US')} />
          <p className={styles.note}>
            照片的大小一天重新数一次。读取和下载也有上限，网站没有全记下来，<Vercel>去 Vercel 看</Vercel>。
          </p>
        </div>
      </>
    )
  }

  if (!report.ai) return <Trouble onRetry={onRetry}>AI 花费读不到，这里不猜。</Trouble>
  const trend = monthTrend(report.ai, today, null)
  const partial = report.ai.since > today.slice(0, 8) + '01'
  return (
    <Card label="AI 花费 · 本月，所有人加起来" used={formatCost(trend.used)}>
      {trend.used > 0 ? (
        <>
          <Outlook trend={trend} today={today} format={formatCost} limit={null} />
          <TrendChart trend={trend} today={today} limit={null} limitLabel="" title="AI 花费" format={formatCost} flow />
        </>
      ) : (
        <p className={styles.say}>这个月还没有记到 AI 花费。</p>
      )}
      <p className={styles.note}>
        共 {report.ai.calls} 次调用。OpenAI 按量付费，没有免费上限；这里按公开价格估算，以账单为准。
        {report.ai.unknown > 0 && `另有 ${report.ai.unknown} 次不知道价格，没算进来。`}
        {partial && `从 ${formatDay(report.ai.since)} 开始记。`}
      </p>
    </Card>
  )
}

// 没点开的那几样快满了，也要在按钮上看得到。
export function nearLimit(tab: Tab, { today, db, files }: Report): boolean {
  if (tab === 'db' && db) return outlook({ trend: monthTrend(db, today, FREE.dbCommands), today, format: String, limit: FREE.dbCommands }).warn
  if (tab === 'files' && files) {
    const trend = stockTrend(files.days, files.bytes, today, FREE.fileBytes)
    return files.ops >= FREE.fileOps * NEAR || trend.used >= FREE.fileBytes * NEAR || (trend.hit !== null && trend.hit <= addDays(today, 30))
  }
  return false
}

function Site() {
  return (
    <div className={styles.card}>
      <div className={styles.label}>网站 · Vercel</div>
      <p className={styles.big}>这里读不到</p>
      <p className={styles.say}>
        网站自己看不到在 Vercel 用了多少，所以别的几页说够用，也不包括它。下面是免费上限，打开 Vercel 点左边的 Usage 就能对着看。
      </p>
      <dl className={styles.limits}>
        {VERCEL_LIMITS.map(({ name, limit, note }) => (
          <div key={name}>
            <dt>
              {name}
              {note && <small>{note}</small>}
            </dt>
            <dd>{limit}</dd>
          </div>
        ))}
      </dl>
      <a className={styles.go} href={VERCEL} target="_blank" rel="noreferrer">
        去 Vercel 看用量
      </a>
    </div>
  )
}

function Card({ label, used, limit, children }: { label: string; used: string; limit?: string; children: ReactNode }) {
  return (
    <div className={styles.card}>
      <div className={styles.label}>{label}</div>
      <p className={styles.big}>
        {used}
        {limit && <span> / {limit}</span>}
      </p>
      {children}
    </div>
  )
}

// 一句话：照这个速度会怎样。没记够天数就说还差几天，不估。
export function outlook(o: {
  trend: Trend
  today: string
  format: (n: number) => string
  limit: number | null
  partial?: string | null
  stock?: boolean
}): { text: string; warn: boolean } {
  const { trend, today, format, limit } = o
  if (limit !== null && trend.used >= limit) return { text: '已经到免费上限了。', warn: true }
  if (trend.guess === null) return { text: `再记 ${trend.wait} 个整天，就能估${o.stock || limit === null ? '后面会到多少' : '哪天用完'}。`, warn: limit !== null && trend.used >= limit * NEAR }
  if (trend.hit) return { text: `照这个速度，大约 ${formatDay(trend.hit)}到上限。`, warn: true }
  if (o.stock) return { text: trend.guess > trend.used ? '照这个速度，一年内用不完。' : '最近没有变大。', warn: limit !== null && trend.used >= limit * NEAR }
  if (trend.end === today) return { text: '今天是这个月最后一天，明天重新算。', warn: false }
  const guess = `照这个速度，月底约 ${format(trend.guess)}`
  if (limit === null) return { text: `${guess}。`, warn: false }
  // 月中才开始数的那个月，前面用掉多少不知道，不能说用不完。
  if (o.partial) return { text: `${guess}，这是从 ${formatDay(o.partial)} 算起的。`, warn: false }
  return { text: `${guess}，用不完。`, warn: trend.used >= limit * NEAR }
}

function Outlook(props: Parameters<typeof outlook>[0]) {
  const { text, warn } = outlook(props)
  return <p className={warn ? styles.warn : styles.say}>{warn ? `▲ ${text}` : text}</p>
}

function Meter({ name, used, limit, format }: { name: string; used: number; limit: number; format: (n: number) => string }) {
  const near = used >= limit * NEAR
  return (
    <div className={near ? styles.meterNear : styles.meter}>
      <div>
        <b>{name}</b>
        <span>
          {format(used)} / {format(limit)}
          <strong>{formatPercent(used, limit)}</strong>
        </span>
      </div>
      <i aria-hidden="true">
        <i style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
      </i>
    </div>
  )
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <b>{name}</b>
      <span>{children}</span>
    </div>
  )
}

function Vercel({ children }: { children: ReactNode }) {
  return (
    <a href={VERCEL} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}
