import type { ReactNode } from 'react'
import styles from './SaveNote.module.css'

// 全站说「存了没有」用同样的几句话。
export const SAVE_WORDS = {
  saved: '已保存',
  saving: '正在保存…',
  waiting: '等待同步',
  local: '离线，已保存在本机',
  failed: '同步失败，点击重试',
  elsewhere: '检测到其他设备的更新',
  draft: '草稿已恢复',
} as const
export type SaveState = keyof typeof SAVE_WORDS

const LOOK: Record<SaveState, string> = { saved: 'good', saving: '', waiting: 'care', local: 'care', failed: 'bad', elsewhere: 'care', draft: 'good' }

// onPress：failed 用来重试，elsewhere 用来看最新的。children 补一句具体的，比如「3 条」。
export function SaveNote({ state, onPress, children, className = '' }: { state: SaveState; onPress?: () => void; children?: ReactNode; className?: string }) {
  const inside = (
    <>
      <i aria-hidden="true" />
      <span>
        {SAVE_WORDS[state]}
        {children && <small> · {children}</small>}
      </span>
    </>
  )
  const look = `${styles.note} ${styles[LOOK[state]] ?? ''} ${className}`
  return (
    <div role={state === 'failed' ? 'alert' : 'status'} className={styles.wrap}>
      {onPress ? (
        <button type="button" className={look} onClick={onPress}>
          {inside}
        </button>
      ) : (
        <p className={look}>{inside}</p>
      )}
    </div>
  )
}
