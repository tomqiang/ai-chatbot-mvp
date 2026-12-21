'use client'

import s from './decider.module.css'
import OutcomeSymbol from './OutcomeSymbol'
import { OUTCOMES, type OutcomeId } from '../lib/outcomes'

interface ResultCardProps {
  outcomeId: OutcomeId
  yierPlan: string
  bubuPlan: string
  bestOf3Results?: OutcomeId[]
  onSpinAgain: () => void
  onClear: () => void
}

export default function ResultCard({
  outcomeId,
  yierPlan,
  bubuPlan,
  bestOf3Results,
  onSpinAgain,
  onClear,
}: ResultCardProps) {
  const outcome = OUTCOMES[outcomeId]

  const plan = outcomeId === 'yier' ? yierPlan : outcomeId === 'bubu' ? bubuPlan : null

  return (
    <section className={s.result}>
      <h2><OutcomeSymbol id={outcomeId} size={36} />{outcome.resultTitle}</h2>
      {plan && <strong>{plan}</strong>}
      <p>{outcome.instruction}</p>
      {bestOf3Results?.length === 3 && (
        <ol aria-label="三局结果">
          {bestOf3Results.map((id, index) => <li key={index}>{index + 1}. {OUTCOMES[id].label}</li>)}
        </ol>
      )}
      <div>
        <button className={s.spin} onClick={onSpinAgain}>再转一次</button>
        <button className={s.clear} onClick={onClear}>清空</button>
      </div>
    </section>
  )
}
