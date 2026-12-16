const common = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

export function CameraIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" strokeWidth="1.7" {...common} aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3v11H4Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  )
}

export function SendIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" strokeWidth="2.2" {...common} aria-hidden="true">
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  )
}

export function LogIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" strokeWidth="1.7" {...common} aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function HistoryIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" strokeWidth="1.7" {...common} aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </svg>
  )
}

export function ProgressIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" strokeWidth="1.7" {...common} aria-hidden="true">
      <path d="M4 19h16" />
      <path d="M5 15l4-4 3 3 7-7" />
    </svg>
  )
}

export function TimerIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" strokeWidth="1.7" {...common} aria-hidden="true">
      <circle cx="12" cy="13" r="7" />
      <path d="M12 9v4l2.5 2M10 3h4" />
    </svg>
  )
}

export function ReviewIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" strokeWidth="1.7" {...common} aria-hidden="true">
      <path d="M6 4h9l3 3v13H6Z" />
      <path d="M9 11h6M9 15h4" />
    </svg>
  )
}

export function GearIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" strokeWidth="1.7" {...common} aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7" />
    </svg>
  )
}
