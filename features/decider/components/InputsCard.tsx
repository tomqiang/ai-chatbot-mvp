'use client'

import s from './decider.module.css'
import OutcomeSymbol from './OutcomeSymbol'
import { calculateProbabilities } from '../lib/outcomes'

interface InputsCardProps {
  disabled?: boolean
  title: string
  yierPlan: string
  bubuPlan: string
  bias: number
  bestOf3: boolean
  allowDiscuss: boolean
  onTitleChange: (value: string) => void
  onYierPlanChange: (value: string) => void
  onBubuPlanChange: (value: string) => void
  onBiasChange: (value: number) => void
  onBestOf3Change: (value: boolean) => void
  onAllowDiscussChange: (value: boolean) => void
}

export default function InputsCard({
  disabled = false,
  title,
  yierPlan,
  bubuPlan,
  bias,
  bestOf3,
  allowDiscuss,
  onTitleChange,
  onYierPlanChange,
  onBubuPlanChange,
  onBiasChange,
  onBestOf3Change,
  onAllowDiscussChange,
}: InputsCardProps) {
  const probabilities = calculateProbabilities(bias, allowDiscuss)
  const percentage = (id: 'yier' | 'bubu') =>
    Number(((probabilities.find(p => p.outcomeId === id)?.probability ?? 0) * 100).toFixed(1))
  const yierPercent = percentage('yier')
  const bubuPercent = percentage('bubu')

  return (
    <fieldset className={s.options} disabled={disabled} aria-label="决策设置">
      <h1>今天听谁的<span>？</span></h1>
      <input id="dispute-title" aria-label="分歧标题（可选）" className={s.topic}
        placeholder="今天要决定什么？（可选）" value={title} onChange={e => onTitleChange(e.target.value)} />
      <label className={s.proposal}>
        <OutcomeSymbol id="yier" size={48} />
        <span>一二的方案 <b>{yierPercent}%</b></span>
        <textarea id="yier-plan" rows={1} placeholder="一二想要…" value={yierPlan} onChange={e => onYierPlanChange(e.target.value)} />
      </label>
      <label className={s.proposal}>
        <OutcomeSymbol id="bubu" size={48} />
        <span>布布的方案 <b>{bubuPercent}%</b></span>
        <textarea id="bubu-plan" rows={1} placeholder="布布想要…" value={bubuPlan} onChange={e => onBubuPlanChange(e.target.value)} />
      </label>
      <details className={s.rules}>
        <summary>
          更多玩法
          <small>{bestOf3 ? '三局两胜' : '一局定胜负'}{allowDiscuss && ' · 再聊 10 分钟 10%'}</small>
        </summary>
        <div>
          <label htmlFor="bias-slider">偏向调节</label>
          <button type="button" onClick={() => onBiasChange(50)}>恢复均分</button>
        </div>
        <div>
          一二
          <input id="bias-slider" type="range" min="0" max="100" value={bias} dir="ltr"
            aria-valuetext={`一二 ${yierPercent}%，布布 ${bubuPercent}%`}
            onChange={e => onBiasChange(Number(e.target.value))} />
          布布
        </div>
        <label>三局两胜<input type="checkbox" checked={bestOf3} onChange={e => onBestOf3Change(e.target.checked)} /></label>
        {bestOf3 && <small>三次结果都不同，就听最后一次的。</small>}
        <label>允许「再聊 10 分钟」<input type="checkbox" checked={allowDiscuss} onChange={e => onAllowDiscussChange(e.target.checked)} /></label>
      </details>
    </fieldset>
  )
}
