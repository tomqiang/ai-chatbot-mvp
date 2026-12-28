'use client'

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import s from './decider.module.css'
import InputsCard from './InputsCard'
import Wheel from './Wheel'
import ResultCard from './ResultCard'
import {
  pickOutcome,
  buildWheelSegments,
  determineBestOf3Winner,
  OUTCOMES,
  type OutcomeId,
} from '../lib/outcomes'
import { generateSpinAngle, getSpinDuration } from '../lib/spinMath'
import { useDraft } from '@/shared/lib/useDraft'
import { accountKey } from '@/shared/lib/accountClient'
import { keep, kept } from '@/shared/lib/localKeep'
import { say } from '@/shared/ui/say'
import { parsePast, parsePlan, type Past, type Plan } from '../lib/memory'

type AppState = 'idle' | 'spinning' | 'result'

export default function DeciderApp() {
  // Input state
  const [title, setTitle] = useState('')
  const [yierPlan, setYierPlan] = useState('')
  const [bubuPlan, setBubuPlan] = useState('')
  const [bias, setBias] = useState(50)
  const [bestOf3, setBestOf3] = useState(false)
  const [allowDiscuss, setAllowDiscuss] = useState(true)

  // Spin state
  const [appState, setAppState] = useState<AppState>('idle')
  const [rotation, setRotation] = useState(18)
  const [spinDuration, setSpinDuration] = useState(0)
  const [result, setResult] = useState<OutcomeId | null>(null)
  const [bo3Results, setBo3Results] = useState<OutcomeId[]>([])

  // 刷新、切走都还在；转过的留最近几次，都只在这台设备上
  const plan = useMemo<Plan>(() => ({ title, yierPlan, bubuPlan, bias, bestOf3, allowDiscuss }), [title, yierPlan, bubuPlan, bias, bestOf3, allowDiscuss])
  const fill = (p: Plan) => {
    setTitle(p.title)
    setYierPlan(p.yierPlan)
    setBubuPlan(p.bubuPlan)
    setBias(p.bias)
    setBestOf3(p.bestOf3)
    setAllowDiscuss(p.allowDiscuss)
  }
  useDraft<Plan>('decider-plan', title || yierPlan || bubuPlan ? plan : undefined, (old) => {
    const p = parsePlan(old)
    if (p) fill(p)
  })
  const [past, setPast] = useState<Past[]>([])
  useEffect(() => setPast(parsePast(kept(accountKey('decider-past')))), [])
  const remember = (outcome: OutcomeId) => {
    const next = [{ at: Date.now(), title: title.trim(), outcome, plan: outcome === 'yier' ? yierPlan.trim() : outcome === 'bubu' ? bubuPlan.trim() : '' }, ...past].slice(0, 8)
    setPast(next)
    keep(accountKey('decider-past'), next)
  }

  const stage = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (appState === 'result') controls.current?.scrollIntoView({ block: 'nearest' })
    if (appState === 'spinning') stage.current?.scrollIntoView({ block: 'nearest' })
  }, [appState])

  const canSpin = yierPlan.trim().length > 0 && bubuPlan.trim().length > 0

  const performSingleSpin = useCallback((): Promise<OutcomeId> => {
    return new Promise((resolve) => {
      const outcome = pickOutcome(bias, allowDiscuss)
      const segments = buildWheelSegments(bias, allowDiscuss)
      const targetSegment = segments.find((s) => s.outcome.id === outcome)

      if (!targetSegment) {
        resolve(outcome)
        return
      }

      const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : getSpinDuration()

      setRotation((prev) => generateSpinAngle(targetSegment, 3, 5, prev))
      setSpinDuration(duration)

      setTimeout(() => {
        resolve(outcome)
      }, duration)
    })
  }, [bias, allowDiscuss])

  const rememberRef = useRef(remember)
  rememberRef.current = remember
  const handleSpin = useCallback(async () => {
    if (!canSpin || appState === 'spinning') return

    setAppState('spinning')
    setResult(null)
    setBo3Results([])

    if (bestOf3) {
      // Best of 3 mode
      const results: OutcomeId[] = []

      for (let i = 0; i < 3; i++) {
        const outcome = await performSingleSpin()
        results.push(outcome)
        setBo3Results([...results])

        if (i < 2) {
          // Pause between spins
          await new Promise((resolve) => setTimeout(resolve, 600))
        }
      }

      const winner = determineBestOf3Winner(results)
      setResult(winner)
      setAppState('result')
      rememberRef.current(winner)
    } else {
      // Single spin mode
      const outcome = await performSingleSpin()
      setResult(outcome)
      setAppState('result')
      rememberRef.current(outcome)
    }
  }, [canSpin, appState, bestOf3, performSingleSpin])

  function resetResult() {
    if (appState === 'spinning') return
    setAppState('idle')
    setRotation(allowDiscuss ? 18 : 0)
    setResult(null)
    setBo3Results([])
  }

  function handleClear() {
    const old = plan
    say('清空了', { undo: () => fill(old) })
    setTitle('')
    setYierPlan('')
    setBubuPlan('')
    setBias(50)
    setBestOf3(false)
    setAllowDiscuss(true)
    resetResult()
    document.getElementById('yier-plan')?.focus()
  }

  const spinning = appState === 'spinning'
  return (
    <main className={s.main}>
      <div onChange={resetResult}>
        <InputsCard
          disabled={spinning}
          title={title}
          yierPlan={yierPlan}
          bubuPlan={bubuPlan}
          bias={bias}
          bestOf3={bestOf3}
          allowDiscuss={allowDiscuss}
          onTitleChange={setTitle}
          onYierPlanChange={setYierPlan}
          onBubuPlanChange={setBubuPlan}
          onBiasChange={value => { resetResult(); setBias(value) }}
          onBestOf3Change={setBestOf3}
          onAllowDiscussChange={setAllowDiscuss}
        />
      </div>
      <div className={s.stage} ref={stage}>
        <Wheel bias={bias} allowDiscuss={allowDiscuss} rotation={rotation}
          isSpinning={spinning} spinDuration={spinDuration} />
        <div ref={controls} className={s.controls} aria-live="polite">
          {result ? (
            <ResultCard outcomeId={result} yierPlan={yierPlan} bubuPlan={bubuPlan}
              bestOf3Results={bo3Results} onSpinAgain={handleSpin} onClear={handleClear} />
          ) : (
            <button className={s.spin} disabled={!canSpin || spinning} onClick={handleSpin}>
              {spinning ? bestOf3 ? `第 ${Math.min(3, bo3Results.length + 1)} / 3 局 · 转动中…` : '转动中…'
                : !canSpin ? '填好两个方案就能开转' : bestOf3 ? '开转！三局两胜' : '开转！'}
            </button>
          )}
        </div>
        {past.length > 0 && (
          <details className={s.past}>
            <summary>最近转过 {past.length} 次</summary>
            <ol>
              {past.map((p) => (
                <li key={p.at}>
                  <span>
                    {p.title && <b>{p.title}：</b>}
                    {OUTCOMES[p.outcome].label}
                    {p.plan && `，${p.plan}`}
                  </span>
                  <time>{new Date(p.at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}</time>
                </li>
              ))}
            </ol>
            <button
              type="button"
              onClick={() => {
                const old = past
                const put = (list: Past[]) => {
                  setPast(list)
                  keep(accountKey('decider-past'), list.length ? list : undefined)
                }
                put([])
                say('记录清空了', { undo: () => put(old) })
              }}
            >
              清空记录
            </button>
          </details>
        )}
      </div>
    </main>
  )
}
