'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import s from './decider.module.css'
import InputsCard from './InputsCard'
import Wheel from './Wheel'
import ResultCard from './ResultCard'
import {
  pickOutcome,
  buildWheelSegments,
  determineBestOf3Winner,
  type OutcomeId,
} from '../lib/outcomes'
import { generateSpinAngle, getSpinDuration } from '../lib/spinMath'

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
  const [rotation, setRotation] = useState(0)
  const [spinDuration, setSpinDuration] = useState(0)
  const [result, setResult] = useState<OutcomeId | null>(null)
  const [bo3Results, setBo3Results] = useState<OutcomeId[]>([])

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
    } else {
      // Single spin mode
      const outcome = await performSingleSpin()
      setResult(outcome)
      setAppState('result')
    }
  }, [canSpin, appState, bestOf3, performSingleSpin])

  function resetResult() {
    if (appState === 'spinning') return
    setAppState('idle')
    setRotation(0)
    setResult(null)
    setBo3Results([])
  }

  function handleClear() {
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
        <Wheel bias={bias} allowDiscuss={allowDiscuss} rotation={rotation || (allowDiscuss ? 18 : 0)}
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
      </div>
    </main>
  )
}
