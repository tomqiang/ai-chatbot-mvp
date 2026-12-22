const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export const DownIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...line}>
    <path d="M12 4v11M7.5 11 12 15.5 16.5 11M4.5 15.5V19a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3.5" />
  </svg>
)
export const UpIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...line}>
    <path d="M12 15.5V4M7.5 8.5 12 4l4.5 4.5M4.5 15.5V19a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3.5" />
  </svg>
)
export const SearchIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...line}>
    <circle cx="10.5" cy="10.5" r="6" />
    <path d="m15 15 5 5" />
  </svg>
)
export const StarIcon = ({ on }: { on: boolean }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" {...line} fill={on ? 'currentColor' : 'none'}>
    <path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8Z" />
  </svg>
)
export const CloseIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" {...line}>
    <path d="m6 6 12 12M18 6 6 18" />
  </svg>
)
export const BinIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...line}>
    <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.2 10.5v5.5M13.8 10.5v5.5" />
  </svg>
)
export const CubeIcon = () => (
  <svg width="64" height="64" viewBox="0 0 24 24" aria-hidden="true" {...line} strokeWidth={1}>
    <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9ZM4 7.5l8 4.5 8-4.5M12 12v9" />
  </svg>
)
