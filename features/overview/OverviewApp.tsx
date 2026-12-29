'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { AppGlyph } from '@/shared/ui/AppGlyph'
import {
  WINDOWS,
  formatCost,
  formatLastUsed,
  formatTokens,
  isStale,
  sortRows,
  type OverviewRow,
  type SortKey,
  type WindowKey,
} from './lib'
import type { Notice } from '@/features/backup/status'
import { DataPanel } from './DataPanel'
import { ResourcePanel } from './ResourcePanel'
import styles from './overview.module.css'

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'recent', label: '最近使用' },
  { key: 'opens', label: '打开最多' },
  { key: 'cost', label: 'AI 成本' },
  { key: 'updated', label: '最近更新' },
  { key: 'name', label: '名称' },
]

export function OverviewApp({
  rows,
  usageError,
  now,
  backup = null,
}: {
  rows: OverviewRow[]
  usageError: boolean
  now: number
  backup?: Notice | null
}) {
  const [windowKey, setWindowKey] = useState<WindowKey>('last30')
  const [sort, setSort] = useState<SortKey>('recent')
  const sorted = useMemo(() => sortRows(rows, sort, windowKey), [rows, sort, windowKey])

  const totals = useMemo(() => {
    const sum = (key: WindowKey) =>
      rows.reduce(
        (acc, row) => {
          const stat = row.usage?.[key]
          if (!stat) return acc
          acc.opens += stat.opens
          acc.aiCalls += stat.aiCalls
          acc.tokens += stat.tokensIn + stat.tokensOut
          acc.cost += stat.costUsd
          acc.unknown += stat.unknownCostCalls
          return acc
        },
        { opens: 0, aiCalls: 0, tokens: 0, cost: 0, unknown: 0 },
      )
    return { today: sum('today'), last7: sum('last7'), last30: sum('last30') }
  }, [rows])

  const mostUsed = useMemo(
    () =>
      [...rows]
        .filter((row) => (row.usage?.last30.opens ?? 0) > 0)
        .sort((a, b) => (b.usage?.last30.opens ?? 0) - (a.usage?.last30.opens ?? 0))[0],
    [rows],
  )
  // 读不到用量时不能把所有 app 都说成「久未打开」，那是编的。
  const stale = usageError ? [] : rows.filter((row) => isStale(row.usage?.lastUsedAt ?? null, now))

  return (
    <div className={styles.wrap}>
      {backup?.bad && (
        <p className={styles.warn} role="alert">
          {backup.text}
        </p>
      )}

      <ResourcePanel />

      <h2 className={styles.heading}>每个应用</h2>
      <p className={styles.intro}>
        共 {rows.length + 1} 个应用，这里汇总其余 {rows.length} 个。打开和 AI 用量从
        2026-12-22 开始记录，只看你自己账号的；没有记录就写「尚无记录」，不编数字。
      </p>

      {usageError && (
        <p className={styles.warn} role="status">
          用量记录暂时读不到（数据库连不上），下面只显示每个应用的最近更新。
        </p>
      )}

      <section className={styles.totals} aria-label="汇总">
        {WINDOWS.map(({ key, label }) => (
          <div key={key} className={styles.totalCard}>
            <div className={styles.totalLabel}>{label} AI</div>
            {usageError ? (
              <div className={styles.totalCost}>读不到</div>
            ) : (
              <>
                <div className={styles.totalCost}>{formatCost(totals[key].cost)}</div>
                <div className={styles.totalMeta}>
                  {totals[key].aiCalls} 次调用 · {formatTokens(totals[key].tokens)} token
                  {totals[key].unknown > 0 && ` · ${totals[key].unknown} 次价格未知`}
                </div>
                <div className={styles.totalMeta}>打开应用 {totals[key].opens} 次</div>
              </>
            )}
          </div>
        ))}
      </section>

      <p className={styles.highlights}>
        {usageError
          ? '用量读不到时，这里不猜哪个最常用。'
          : mostUsed
            ? `近 30 天最常用：${mostUsed.name}（打开 ${mostUsed.usage?.last30.opens} 次）。`
            : '还没有打开记录，打开几个应用再回来看看。'}
        {stale.length > 0 && ` 久未打开（超过 14 天或无记录）：${stale.map((r) => r.shortName).join('、')}。`}
      </p>

      <div className={styles.controls}>
        <div className={styles.segmented} role="group" aria-label="统计范围">
          {WINDOWS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={key === windowKey ? styles.segActive : styles.seg}
              onClick={() => setWindowKey(key)}
              aria-pressed={key === windowKey}
            >
              {label}
            </button>
          ))}
        </div>
        <label className={styles.sortLabel}>
          排序
          <select
            className={styles.select}
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
          >
            {SORTS.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ul className={styles.list}>
        {sorted.map((row) => {
          const stat = row.usage?.[windowKey]
          return (
            <li key={row.id}>
              <Link href={row.href} className={styles.row}>
                <span className={styles.icon} style={{ background: row.gradient }}>
                  <AppGlyph id={row.id} size={20} />
                </span>
                <span className={styles.what}>
                  <b>{row.name}</b>
                  <small>
                    {usageError ? '最后使用读不到' : row.usage?.lastUsedAt ? `${formatLastUsed(row.usage.lastUsedAt, now)} 用过` : '尚无记录'}
                    {row.latestUpdate && ` · ${row.latestUpdate.date} 更新：${row.latestUpdate.title}`}
                  </small>
                </span>
                <span className={styles.count}>
                  <b>{usageError ? '读不到' : `${stat?.opens ?? 0} 次`}</b>
                  {!usageError && stat && stat.aiCalls > 0 && (
                    <small>
                      AI {stat.aiCalls} 次 · {formatCost(stat.costUsd)}
                      {stat.unknownCostCalls > 0 && `（${stat.unknownCostCalls} 次价格未知）`}
                    </small>
                  )}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>

      <DataPanel backup={backup && !backup.bad ? backup.text : ''} />

      <p className={styles.footnote}>
        AI 成本按 OpenAI 公开价格估算（价格表在 shared/lib/aiUsage.ts），实际账单以 OpenAI
        为准；表里没有的模型记为「价格未知」，不估算。打开次数按每次进入应用计，
        同一次浏览里在应用内切换页面只算一次。
      </p>
    </div>
  )
}
