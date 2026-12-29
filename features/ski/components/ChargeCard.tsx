'use client'

import { appleNav, backPlan, CHARGERS, CONGESTION_FEE, googleNav, LEG_NAME, PRICES_READ_ON, priceText } from '../lib/charging'
import styles from './Ski.module.css'

const shortDate = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`

/** 方案 B：按去程、山上、回程排的充电站，每个都能导航。 */
export function ChargeCard({ until, isToday }: { until: string; isToday: boolean }) {
  const back = backPlan(until)
  return (
    <div className={styles.card}>
      <h2 className={styles.h2}>⚡ 路上充电</h2>
      <ol className={styles.legs}>
        {CHARGERS.map((c) => (
          <li key={c.id} className={`${styles.leg} ${styles[`leg_${c.leg}`]}`}>
            <small className={styles.legName}>
              {LEG_NAME[c.leg]}
              {c.leg === 'back' && back ? ` · ${isToday ? '今天' : '这天'} ${back.leave} 关门` : ''}
            </small>
            <b>{c.name}</b>
            <span className={styles.legMeta}>
              {c.fast ? `${c.kw} kW 超充 · ${c.stalls} 个桩 · ${priceText(c)}` : `${c.where}，慢充，滑雪时能补一些电。价格官网没写，以现场为准`}
            </span>
            {c.fast && <span className={styles.legMeta}>{c.where}</span>}
            {c.leg === 'back' && back && (
              <p className={back.cheap ? styles.legTipGood : styles.legTip}>
                {back.cheap
                  ? `${back.leave} 关门，${back.arrive} 左右到，正好 $${back.price.toFixed(2)}/度，晚上人也少。`
                  : `${back.leave} 关门，${back.arrive} 左右到，那时 $${back.price.toFixed(2)}/度${back.cheapFrom ? `，${back.cheapFrom} 以后才便宜一半多` : ''}。电够的话可以回家再充。`}
              </p>
            )}
            <span className={styles.navRow}>
              <a className={styles.navBtn} href={googleNav(c)} target="_blank" rel="noreferrer">
                导航
              </a>
              <a className={styles.navAlt} href={appleNav(c)} target="_blank" rel="noreferrer">
                Apple 地图
              </a>
            </span>
          </li>
        ))}
      </ol>
      <p className={styles.small}>
        在车上导航到超充站，电池会先预热，充得更快。冷天加一路爬坡比平时耗电，出门前电多留一些。
      </p>
      <p className={styles.small}>
        Tesla 官网给车主的价，{shortDate(PRICES_READ_ON)} 读取；站里排满时可能收占位费，最多 ${CONGESTION_FEE.toFixed(2)}/分钟。回程到站时间按开 30 分钟估。
      </p>
    </div>
  )
}
