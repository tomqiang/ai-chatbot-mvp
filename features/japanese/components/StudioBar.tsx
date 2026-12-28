'use client'

import { useEffect, useState } from 'react'
import { VOICES, RATES, type Voice } from '../lib/audio'
import { dayKey, today, type Rewards } from '../lib/rewards'
import type { Speech } from './useSpeech'
import styles from './japanese.module.css'

export function StudioBar({
  audio,
  rewards,
  known,
  learned,
  vocab,
  quiet,
}: {
  quiet?: boolean // 今日学习：先看今天做什么，声音和速度收进展开的那一栏
  vocab?: boolean
  audio: Speech
  rewards: Rewards
  known: number
  learned: number
}) {
  const [expanded, setExpanded] = useState(false)
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(timer)
  }, [])
  const r = today(rewards, dayKey(now))
  const tasks = [
    ['答题', r.answers, 10],
    ['跟读', r.shadows, 3],
  ] as const
  const settings = !quiet || expanded
  const badges = [
    ['初次练习', r.xp > 0],
    ['三日连练', r.best >= 3],
    ['掌握 10 个假名', known >= 10],
    ['学会 5 句', learned >= 5],
    ['500 XP', r.xp >= 500],
  ] as const
  return (
    <>
      <div className={styles.studio}>
        <div className={styles.deck}>
          {settings && <label>
            <svg width="16" height="16" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M2 8v4m4-8v12m4-14v16m4-12v8m4-6v4" />
            </svg>
            {vocab ? (
              <span>听词 · 玄野武宏</span>
            ) : (
              <select aria-label="日语声音" value={audio.voice} onChange={(e) => audio.chooseVoice(e.target.value as Voice)}>
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} · {v.name}
                  </option>
                ))}
              </select>
            )}
          </label>}
          {settings && <select aria-label="播放速度" value={audio.rate} onChange={(e) => audio.chooseRate(Number(e.target.value))}>
            {RATES.map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>}
          {!settings && <span>声音和任务</span>}
          <button type="button" className={styles.level} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <b>Lv.{1 + Math.floor(r.xp / 100)}</b> {r.xp} XP <span>{expanded ? '▴' : '▾'}</span>
          </button>
        </div>
        {expanded && (
          <div className={styles.quests}>
            <div className={styles.between}>
              <strong>今日任务</strong>连续 {r.answers + r.shadows ? r.streak : 0} 天 · 距升级 {100 - (r.xp % 100)} XP
            </div>
            {tasks.map(([name, n, max]) => (
              <div key={name} className={styles.task}>
                <span>
                  {name} {Math.min(n, max)} / {max}
                </span>
                <progress value={Math.min(n, max)} max={max} />
                <span>{n >= max ? '✓ 已完成' : '+10 XP'}</span>
              </div>
            ))}
            <div className={styles.badges}>
              {badges.map(([name, ok]) => (
                <span key={name} className={ok ? styles.unlocked : ''}>
                  {ok ? '✓ ' : ''}
                  {name}
                </span>
              ))}
            </div>
            <small>答题 +1，答对或听懂 +3，完成一次跟读 +5。每 100 XP 升一级。</small>
          </div>
        )}
      </div>
      {audio.error && (
        <div className={styles.error} role="alert">
          {audio.error}
          <button type="button" className={styles.errorClose} onClick={audio.stop} aria-label="关闭播放提示">
            ×
          </button>
        </div>
      )}
    </>
  )
}

export function ListenButtons({ replay }: { replay: (rate?: number) => void }) {
  return (
    <div className={styles.cardTools}>
      <button type="button" className={styles.tool} onClick={() => replay()}>
        再听一遍
      </button>
      <button type="button" className={styles.tool} onClick={() => replay(0.65)}>
        慢听 0.65×
      </button>
    </div>
  )
}
export function Credits() {
  return (
    <footer className={styles.credits}>
      合成语音 ·{' '}
      <a href="https://github.com/VOICEVOX/voicevox_vvm" target="_blank" rel="noreferrer">
        音源与使用条款
      </a>
      <div>
        {VOICES.map((v) => (
          <span key={v.id}>VOICEVOX:{v.name}</span>
        ))}
      </div>
    </footer>
  )
}
