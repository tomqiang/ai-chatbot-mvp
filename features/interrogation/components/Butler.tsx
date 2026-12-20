import { EMOTION_NAME, type Emotion } from '../lib/engine'

// 管家老陈的立绘：原创的圆眼镜、白胡子、领结老管家。表情跟着情绪变。
const FACE: Record<Emotion, { brow: number; browIn: number; mouth: string; sweat: boolean; flush: number; eyeY: number }> = {
  calm: { brow: -20, browIn: -12, mouth: 'M-12 56 Q0 60 12 56', sweat: false, flush: 0, eyeY: 9 },
  nervous: { brow: -26, browIn: -16, mouth: 'M-12 57 Q0 52 12 57', sweat: true, flush: 0, eyeY: 9 },
  angry: { brow: -12, browIn: -4, mouth: 'M-13 58 Q0 50 13 58', sweat: false, flush: 0.35, eyeY: 9 },
  broken: { brow: -22, browIn: -10, mouth: 'M-12 58 Q-6 54 0 57 Q6 60 12 56', sweat: true, flush: 0.12, eyeY: 13 },
}

export function Butler({ emotion, className }: { emotion: Emotion; className?: string }) {
  const f = FACE[emotion]
  return (
    <svg className={className} viewBox="-130 -90 260 300" role="img" aria-label={`管家老陈，看上去${EMOTION_NAME[emotion]}`}>
      <path d="M-120 210 Q-110 95 0 85 Q110 95 120 210 Z" fill="#262b36" />
      <path d="M-34 92 L0 160 L34 92 Z" fill="#d9d2c3" />
      <path d="M-26 108 L0 120 L-26 132 Z M26 108 L0 120 L26 132 Z" fill="#7d2b2b" />
      <circle cx="0" cy="120" r="6" fill="#7d2b2b" />
      <rect x="-18" y="62" width="36" height="34" rx="8" fill="#d4ad88" />
      <ellipse cx="0" cy="10" rx="58" ry="68" fill="#e6c29e" />
      <ellipse cx="-34" cy="34" rx="12" ry="7" fill="#d9534f" opacity={f.flush} />
      <ellipse cx="34" cy="34" rx="12" ry="7" fill="#d9534f" opacity={f.flush} />
      <path d="M-60 -6 Q-62 -70 0 -74 Q62 -70 60 -6 Q52 -40 0 -46 Q-52 -40 -60 -6 Z" fill="#b9b3a8" />
      <path d="M-60 -6 Q-66 22 -56 40 L-52 4 Z M60 -6 Q66 22 56 40 L52 4 Z" fill="#b9b3a8" />
      <circle cx="-22" cy="8" r="15" fill="none" stroke="#2b2b2b" strokeWidth="4" />
      <circle cx="22" cy="8" r="15" fill="none" stroke="#2b2b2b" strokeWidth="4" />
      <path d="M-7 8 L7 8" stroke="#2b2b2b" strokeWidth="4" />
      <circle cx="-22" cy={f.eyeY} r="3.5" fill="#222" />
      <circle cx="22" cy={f.eyeY} r="3.5" fill="#222" />
      <path
        d={`M-34 -14 Q-22 ${f.brow} -10 ${f.browIn} M34 -14 Q22 ${f.brow} 10 ${f.browIn}`}
        stroke="#9d978c"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M-26 40 Q-12 30 0 38 Q12 30 26 40 Q12 46 0 42 Q-12 46 -26 40 Z" fill="#c9c3b8" />
      <path d={f.mouth} stroke="#7a4a3a" strokeWidth="3" fill="none" strokeLinecap="round" />
      {f.sweat && <path d="M50 -8 q7 9 2 18" stroke="#8fd3ff" strokeWidth="4" fill="none" strokeLinecap="round" />}
    </svg>
  )
}
