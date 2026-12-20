import { EMOTION_NAME, type Emotion } from '../lib/engine'
import styles from './Interrogation.module.css'

const FACE = {
  calm:    { brow: 'M9 -12 Q23 -23 41 -12', mouth: 'M-12 52 Q0 57 12 52', gaze: 0, tilt: 0 },
  nervous: { brow: 'M8 -22 Q20 -13 42 -12', mouth: 'M-10 55 Q-1 50 10 56', gaze: -6, tilt: -4 },
  angry:   { brow: 'M7 -4 Q18 -4 42 -21', mouth: 'M-13 56 Q0 48 13 56', gaze: 0, tilt: 1 },
  broken:  { brow: 'M8 -18 Q15 -7 42 -9', mouth: 'M-10 55 Q1 48 10 55 Q2 60 -10 55', gaze: 3, tilt: 8 },
}

export function Butler({ emotion, className }: { emotion: Emotion; className?: string }) {
  const f = FACE[emotion]
  const nervous = emotion === 'nervous' || emotion === 'broken'
  return (
    <svg className={className} viewBox="-145 -93 290 295" role="img" aria-label={`管家老陈，看上去${EMOTION_NAME[emotion]}`}>
      <defs>
        <radialGradient id="chen-skin" cx=".37" cy=".26" r=".76">
          <stop stopColor="#ffe1ac" /><stop offset=".63" stopColor={emotion === 'angry' ? '#df8058' : '#d69968'} />
          <stop offset="1" stopColor="#764039" />
        </radialGradient>
        <linearGradient id="chen-silver" x2=".27" y2="1">
          <stop stopColor="#fff3ce" /><stop offset=".42" stopColor="#c8b9a0" /><stop offset="1" stopColor="#736559" />
        </linearGradient>
        <linearGradient id="chen-suit" x2=".25" y2="1">
          <stop stopColor="#967452" /><stop offset=".18" stopColor="#3d3d43" /><stop offset="1" stopColor="#0b101b" />
        </linearGradient>
        <linearGradient id="chen-lens" x2=".4" y2="1">
          <stop stopColor="#241818" stopOpacity=".47" /><stop offset=".65" stopColor="#f7ce96" stopOpacity=".12" />
          <stop offset="1" stopColor="#fff8dc" stopOpacity=".4" />
        </linearGradient>
      </defs>
      <path d="M-142 205 L-130 145 Q-126 122 -102 114 L-38 89 L0 83 L38 89 L102 114 Q126 122 130 145 L142 205" fill="url(#chen-suit)" stroke="#c19b68" strokeWidth="1.4" />
      <path d="M-37 90 L0 194 L37 90Z" fill="url(#chen-silver)" />
      <path d="M-21 56H21V98L0 112L-21 98Z" fill="#633931" />
      {[-1, 1].map(side => (
        <g key={side} transform={`scale(${side} 1)`}>
          <path d="M25 80L48 94L76 125L56 129L72 140L10 204H0L36 101Z" fill="#292d38" stroke="#554d4a" />
          <path d="M22 80L36 95L25 124L0 110L20 97Z" fill="url(#chen-silver)" />
          <path d="M1 111 Q32 92 33 104 L30 128 Q29 135 1 117Z" fill="#691e24" stroke="#441823" strokeWidth="2" />
          <path d="M6 112L30 104L17 115L27 126Z" fill="#a54035" />
          <path d="M106 149L93 202H102Z" fill="#0d121c" />
        </g>
      ))}
      <rect x="-8" y="106" width="16" height="16" rx="5" fill="#822925" stroke="#491722" strokeWidth="2" />
      <path d="M73 158L89 143L96 155L103 151L101 160Z" fill="#b4a88e" />
      <path d="M70 160H107" stroke="#0b101b" strokeWidth="5" />
      <circle cy="142" r="3" fill="#443937"/>
      <g transform={`rotate(${f.tilt} 0 70) translate(0 ${emotion === 'broken' ? 10 : 0})`}>
        <path d="M-59 -9 C-96 -26 -72 45 -49 32 H49 C72 45 96 -26 59 -9" fill="#b16b4b" stroke="#753c2f" strokeWidth="3" />
        <path d="M-61 -18 Q-58 -67 0 -69 Q58 -67 61 -18 L55 32 Q43 79 0 81 Q-43 79 -55 32Z" fill="url(#chen-skin)" />
        <path d="M-57 -13Q-44 -51 -18 -43Q18 -35 46 -60Q64 -52 58 -2Q78 -40 55 -60Q62 -65 61 -72Q43 -69 27 -80Q-4 -94 -32 -72L-29 -81Q-65 -67 -66 -37L-70 -42L-64 -9Z" fill="url(#chen-silver)" />
        <path d="M-56 -40Q-31 -71 10 -69T54 -71Q30 -44 -11 -49Q-38 -52 -56 -40" fill="#fff0cd" opacity=".52" />
        <path d="M-22 -32Q0 -29 22 -36M-13 -25Q0 -23 12 -26" fill="none" stroke="#a66849" strokeWidth="1.4" opacity=".55" />
        {[-1,1].map(side => (
          <g key={side} transform={`scale(${side} 1)`}>
            <path d="M46 -56Q70 -40 61 -5L57 23L51 11L54 -18Z" fill="url(#chen-silver)" />
            <path d="M6 8H-1M46 4L61 -5" stroke="#352420" strokeWidth="4"/>
            <path d="M10 11Q26 -5 41 9Q25 21 10 11Z" fill="#f7e2c1" />
            <g className={styles.blink}>
              <circle cx={24 + side * f.gaze} cy={emotion === 'broken' ? 14 : 9} r="6.2" fill="#30221c"/>
              <circle cx={24 + side * (f.gaze - 2)} cy={emotion === 'broken' ? 11 : 6} r="1.8" fill="#fff5dc"/>
            </g>
            <path d="M12 20Q25 28 37 20M32 34Q40 40 39 48" fill="none" stroke="#864738" strokeWidth="1.6"/>
            <circle cx="26" cy="8" r="20" fill="url(#chen-lens)" stroke="#2f2422" strokeWidth="4.5" />
            <path d="M10 -1Q19 -13 33 -8" stroke="#fff4d4" strokeWidth="2.2" fill="none"/>
            <path d={f.brow} stroke="#625149" strokeWidth="7" fill="none" strokeLinecap="round"/>
            <path d={f.brow} transform="translate(0 -2)" stroke="#cfc0a1" strokeWidth="3" fill="none" strokeLinecap="round"/>
          </g>
        ))}
        <path d={f.mouth} stroke="#582720" strokeWidth="3.5" fill="#481f1f" strokeLinecap="round"/>
        <path d="M0 32Q-10 27 -24 38Q-33 44 -40 39Q-29 57 -5 47L0 42L5 47Q29 57 40 39Q33 44 24 38Q10 27 0 32" fill="url(#chen-silver)" stroke="#856b54" />
        <path d="M-3 11L-10 29Q-5 38 7 33L11 29L5 16" fill="#bb704c"/>
        <path d="M-4 13L-8 27L4 26" fill="#f7bc82"/>
        {nervous && <path d="M50 -12Q38 9 50 10Q60 8 50 -12Z" fill="#b4edff" stroke="#577f8e" />}
      </g>
    </svg>
  )
}
