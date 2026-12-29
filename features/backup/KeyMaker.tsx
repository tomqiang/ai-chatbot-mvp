'use client'

import { useState } from 'react'
import styles from '@/features/overview/overview.module.css'
import { privateText, publicText } from './key'

type Pair = { open: string; lock: string }

// 在自己的浏览器里做一对钥匙。不发请求、不存下来，离开这一页就没了。
async function make(): Promise<Pair> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair
  const [open, lock] = await Promise.all([crypto.subtle.exportKey('pkcs8', pair.privateKey), crypto.subtle.exportKey('raw', pair.publicKey)])
  return { open: privateText(new Uint8Array(open).slice(-32)), lock: publicText(new Uint8Array(lock)) }
}

export function KeyMaker() {
  const [pair, setPair] = useState<Pair>()
  const [note, setNote] = useState('')

  const start = async () => {
    setNote('')
    try {
      setPair(await make())
    } catch {
      setNote('这个浏览器做不了钥匙。把系统或浏览器更新到最新，或者换一台设备再打开这一页。')
    }
  }
  const copy = async (text: string, name: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setNote(`${name}复制好了。`)
    } catch {
      setNote('没复制成，长按上面那一行自己选中复制。')
    }
  }

  return (
    <div className={styles.wrap}>
      <h2 className={styles.heading}>备份钥匙</h2>
      <p className={styles.intro}>每晚的备份用一对钥匙：上锁的那把给网站，开锁的那把只有你有。都是在这台设备上做的，网站不会收到开锁的那把。</p>
      {!pair ? (
        <div className={styles.dataRow}>
          <button type="button" onClick={() => void start()}>
            做一对钥匙
          </button>
        </div>
      ) : (
        <>
          <p className={styles.warn}>先把开锁的钥匙存进密码管理器，再离开这一页。丢了它，备份谁也打不开，也没法找回。</p>
          <Key title="1. 开锁的钥匙，存进密码管理器" text={pair.open} onCopy={() => void copy(pair.open, '开锁的钥匙')} />
          <Key title="2. 上锁的钥匙，填到 Vercel 的 BACKUP_PUBLIC_KEY" text={pair.lock} onCopy={() => void copy(pair.lock, '上锁的钥匙')} />
        </>
      )}
      {note && (
        <p className={styles.dataNote} role="status">
          {note}
        </p>
      )}
    </div>
  )
}

function Key({ title, text, onCopy }: { title: string; text: string; onCopy: () => void }) {
  return (
    <section className={styles.data}>
      <h3 className={styles.heading}>{title}</h3>
      <p className={styles.intro} style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>
        {text}
      </p>
      <div className={styles.dataRow}>
        <button type="button" onClick={onCopy}>
          复制
        </button>
      </div>
    </section>
  )
}
