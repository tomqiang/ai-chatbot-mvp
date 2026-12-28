'use client'

import Image from 'next/image'
import { useEffect, useState } from 'react'
import { accountKey } from '@/shared/lib/accountClient'
import { keep, kept } from '@/shared/lib/localKeep'
import styles from './Playground.module.css'

const treats = ['🍓', '🍪', '🍮', '🍩', '🍑', '🍰']

function shuffle() {
  const deck = [...treats, ...treats]
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

export default function PlaygroundApp() {
  const [cards, setCards] = useState<string[]>([])
  const [open, setOpen] = useState<number[]>([])
  const [pairs, setPairs] = useState<string[]>([])
  const [moves, setMoves] = useState(0)
  const won = pairs.length === treats.length
  const [best, setBest] = useState<number>() // 最少几次翻完，留在这台设备上
  const [record, setRecord] = useState(false)
  useEffect(() => {
    const old = kept<number>(accountKey('playground-best'))
    if (typeof old === 'number' && old >= treats.length) setBest(old)
  }, [])
  useEffect(() => {
    if (!won) return
    const old = kept<number>(accountKey('playground-best'))
    if (typeof old === 'number' && old <= moves) return
    keep(accountKey('playground-best'), moves)
    setBest(moves)
    setRecord(typeof old === 'number')
    // 只在翻完那一刻看
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won])

  function reset() {
    setCards(shuffle())
    setPairs([])
    setOpen([])
    setMoves(0)
    setRecord(false)
  }

  useEffect(() => {
    if (open.length !== 2) return
    const timer = window.setTimeout(() => setOpen([]), 950)
    return () => window.clearTimeout(timer)
  }, [open])

  function flip(index: number) {
    if (open.includes(index) || pairs.includes(cards[index]) || open.length === 2) return
    if (!open.length) return setOpen([index])
    setMoves(moves + 1)
    if (cards[open[0]] === cards[index]) {
      setPairs([...pairs, cards[index]])
      setOpen([])
    } else setOpen([...open, index])
  }

  return (
    <main className={styles.wrap}>
      <h1>点心翻翻乐</h1>
      <p>每次翻两张，找出 6 对相同的点心。{best ? `最好成绩 ${best} 次。` : ''}</p>
      <section className={styles.game} aria-label="点心配对">
        <div className={styles.row}>
          <strong role="status">{won ? (record ? '全找到了，新纪录！' : '全找到了！') : `已配对 ${pairs.length} / 6`} · {moves} 次</strong>
          <button onClick={reset}>{!cards.length ? '开始游戏' : won ? '再玩一局' : '重新洗牌'}</button>
        </div>
        <div className={styles.grid}>
          {(cards.length ? cards : [...treats, ...treats]).map((card, i) => {
            const matched = pairs.includes(card)
            const shown = !cards.length || matched || open.includes(i)
            return (
              <button key={i} onClick={() => flip(i)} disabled={!cards.length || matched}
                aria-label={`第 ${i + 1} 张，${shown ? card : '未翻开'}${matched ? '，已配对' : ''}`}
                className={matched ? styles.matched : shown ? styles.shown : styles.back}>
                {shown ? card : '✦'}
              </button>
            )
          })}
        </div>
      </section>
      <details>
        <summary>一二的自我介绍</summary>
        <Image src="/yier-resume.jpeg" alt="一二的简历" width={600} height={800} />
      </details>
    </main>
  )
}
