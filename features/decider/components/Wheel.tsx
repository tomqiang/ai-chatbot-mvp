'use client'

import { buildWheelSegments } from '../lib/outcomes'
import OutcomeSymbol from './OutcomeSymbol'
import s from './decider.module.css'

interface WheelProps {
  bias: number
  allowDiscuss: boolean
  rotation: number
  isSpinning: boolean
  spinDuration: number
}

export default function Wheel({ bias, allowDiscuss, rotation, isSpinning, spinDuration }: WheelProps) {
  const segments = buildWheelSegments(bias, allowDiscuss).filter(segment => segment.probability > 0)
  // Conic gradients and spinMath both measure clockwise from twelve o'clock.
  const stops = segments.map(({ outcome, startAngle, endAngle }) =>
    `var(--${outcome.id}) ${startAngle}deg ${endAngle}deg`)
  const transition = isSpinning ? `transform ${spinDuration}ms cubic-bezier(.15,.65,.12,1)` : 'none'

  return (
    <div className={s.wheel} aria-hidden="true">
      <div className={s.disc} style={{
        background: `conic-gradient(${stops.join(',')})`,
        transform: `rotate(${rotation}deg)`,
        transition,
      }}>
        {segments.map(({ outcome, startAngle, endAngle, probability }) => {
          const angle = ((startAngle + endAngle) / 2) * Math.PI / 180
          const compact = probability < .22
          const radius = compact ? 36 : 30
          return (
            <div key={outcome.id}>
              {segments.length > 1 && <i className={s.divider} style={{ transform: `rotate(${startAngle}deg)` }} />}
              {probability >= .075 && (
                <div className={s.pin} style={{
                  left: (50 + Math.sin(angle) * radius) + '%',
                  top: (50 - Math.cos(angle) * radius) + '%',
                }}>
                  <div className={compact ? s.small : s.portrait} style={{ transform: `rotate(${-rotation}deg)`, transition }}>
                    <OutcomeSymbol id={outcome.id} size={outcome.image ? 80 : 24} />
                    {!compact && <b>{outcome.label}</b>}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
      <svg className={s.pointer} viewBox="0 0 36 42">
        <path d="M15 38Q18 43 21 38L34 11Q38 2 27 2H9Q-2 2 2 11Z" fill="#ff779d" stroke="#fff" strokeWidth="2" />
        <circle cx="18" cy="13" r="4" fill="white" />
      </svg>
      <div className={s.hub}>♥</div>
    </div>
  )
}
