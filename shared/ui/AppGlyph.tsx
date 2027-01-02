import type { AppId } from '@/shared/apps'

// Line icons drawn for each app, so they look the same on every device
// (emoji differ between Windows, iPhone and Android).
const PATHS: Record<AppId, JSX.Element> = {
  'night-street': (
    <>
      <path d="M9 4.5h6M9 17.5h6M12 2v2.5M12 17.5V22" />
      <path d="M9 4.5C5.6 7 5.6 15 9 17.5M15 4.5c3.4 2.5 3.4 10.5 0 13" />
      <path d="M6.7 8.6h10.6M6.7 13.4h10.6" strokeOpacity="0.7" />
    </>
  ),
  earth: (
    <>
      <circle cx="12" cy="12" r="9.3" />
      <path d="M4 8l4.5 1 2-2-.7-2.8M3 12l4 .6 2 2.4v3l2 2.8M18.8 6l-4.5 1.4-1.6 3.2 2.2 2.3 2.4.1.6 3.7 2.7-2.4" />
    </>
  ),
  blender: (
    <>
      <path d="m12 3 7.8 4.5v9L12 21l-7.8-4.5v-9Z" />
      <path d="M4.2 7.5 12 12l7.8-4.5M12 12v9" strokeOpacity="0.85" />
    </>
  ),
  climb: (
    <>
      <path d="M4 21 8 4l12-1.5L16.5 21Z" strokeOpacity="0.6" />
      <path d="M9 17.5 12.5 13 10.5 9l4.5-3.5" strokeDasharray="0.1 2.6" />
      <circle cx="9" cy="17.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12.6" cy="13" r="2" />
      <circle cx="10.5" cy="9" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="5.6" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  golf: (
    <>
      <path d="M10 19.5V3.5l8.5 3.6L10 10.8" />
      <path d="M4 19.5c0-1.7 3.6-3 8-3s8 1.3 8 3" strokeOpacity="0.7" />
      <circle cx="15.5" cy="20.3" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  swing: (
    <>
      <circle cx="13" cy="6.2" r="2.2" />
      <path d="M12.6 9.6 11.4 15l-2.9 6M11.4 15l3.6 2.4.6 3.6" />
      <path d="M12.5 10.2 7.4 7.6 14.6 2.4" strokeOpacity="0.85" />
      <circle cx="19.5" cy="20.5" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  ski: (
    <>
      <path d="M2.5 19 9 8.5l3.2 5 2.3-3.3L21.5 19Z" />
      <path d="M7.4 11.1 9 12.2l1.4-1.1" strokeOpacity="0.7" />
      <path d="M18 2.5v5M15.5 5h5M16.2 3.2l3.6 3.6M19.8 3.2l-3.6 3.6" strokeOpacity="0.85" />
      <path d="M3 21.5h18" />
    </>
  ),
  cottage: (
    <>
      <path d="M2 11 12 2.8 22 11M5 9v11.5h14V9M16 6V3.5h2.5V8" />
      <path d="M12 17c-6-3.8-2.2-7 0-4.4 2.2-2.6 6 .6 0 4.4Z" fill="currentColor" />
    </>
  ),
  'website-lab': (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M3 9h18" />
      <circle cx="6" cy="7" r="0.6" fill="currentColor" stroke="none" />
      <circle cx="8.2" cy="7" r="0.6" fill="currentColor" stroke="none" />
      <path d="M12 11.5v5M9.5 14h5M10.2 12.2l3.6 3.6M13.8 12.2l-3.6 3.6" />
    </>
  ),
  story: (
    <>
      <path d="M12 6.5C10.2 5.2 7.6 4.8 4 5v12.5c3.6-.2 6.2.2 8 1.5 1.8-1.3 4.4-1.7 8-1.5V5c-3.6-.2-6.2.2-8 1.5Z" />
      <path d="M12 6.5V19" />
      <path d="M16.5 2.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6Z" fill="currentColor" stroke="none" />
    </>
  ),
  decider: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 5v16M4 13h16M6.4 7.4l11.2 11.2M17.6 7.4 6.4 18.6" strokeOpacity="0.55" />
      <circle cx="12" cy="13" r="2" fill="currentColor" />
      <path d="M10.3 2.5h3.4L12 5.2Z" fill="currentColor" stroke="none" />
    </>
  ),
  workout: (
    <>
      <path d="M6.5 8v8M17.5 8v8" />
      <path d="M4 10v4M20 10v4" />
      <path d="M6.5 12h11" />
      <path d="M13.5 4.5l1.2 1.2 2.3-2.3" strokeOpacity="0.8" />
    </>
  ),
  adventure: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m16.5 7.5-2.8 6.2-6.2 2.8 2.8-6.2Z" />
      <path d="M12 3v2m0 14v2M3 12h2m14 0h2" />
    </>
  ),
  ashlight: (
    <>
      <path d="M12 2.5v2" />
      <path d="M9 4.5h6" />
      <path d="M8 7h8l-.6 9.5a1.5 1.5 0 0 1-1.5 1.4h-3.8a1.5 1.5 0 0 1-1.5-1.4Z" />
      <path d="M9.5 20.5h5" />
      <path d="M12 9.5c1.3 1.3 1.6 2.6 1 3.8-.4.8-1.2 1.2-2 1-.9-.3-1.3-1.2-1-2.1.2-.6.7-1 .9-1.6.1.6.5.9 1.1 1-.2-.8 0-1.5 0-2.1Z" fill="currentColor" stroke="none" />
    </>
  ),
  'animal-bomb-party': (
    <>
      <circle cx="10.5" cy="14" r="6.5" />
      <path d="M15 9.5l2-2" />
      <path d="M17.5 4.5v1.6M20.6 7.6H19M19.7 5.3l-1 1" strokeOpacity="0.85" />
      <path d="M7.5 12.5a3 3 0 0 1 2.5-2" strokeOpacity="0.7" />
    </>
  ),
  'animal-gold-miners': (
    <>
      <path d="M12 3v6" />
      <path d="M9.5 11.5 12 9l2.5 2.5" />
      <path d="M10 11.5c-.6 1.2-.4 2.2.5 2.6M14 11.5c.6 1.2.4 2.2-.5 2.6" strokeOpacity="0.85" />
      <path d="M6 20.5l1.6-3.6 3.4-.9 2.6 1.3 3.2-.4 1.2 3.6Z" />
    </>
  ),
  japanese: (
    <>
      <path d="M5 5.5h11a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-2.5 2.5H10l-3.5 3v-3H5A2.5 2.5 0 0 1 2.5 13V8A2.5 2.5 0 0 1 5 5.5Z" />
      <path d="M7 9.2h5.5M9.6 8v4.6c0 .5-.4.8-.9.6-.8-.3-1.3-.9-1.3-1.6 0-1.1 1.1-1.9 2.6-1.9 1.4 0 2.3.7 2.3 1.6 0 .8-.5 1.4-1.4 1.6" />
      <path d="M20.5 8.5c.8.9.8 3.1 0 4M22 7c1.4 1.6 1.4 5.4 0 7" strokeOpacity="0.8" />
    </>
  ),
  toyshop: (
    <>
      <circle cx="7" cy="6" r="2.2" />
      <circle cx="17" cy="6" r="2.2" />
      <circle cx="12" cy="11.5" r="7" />
      <circle cx="9.6" cy="10" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="14.4" cy="10" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="12" cy="13" r="1.4" fill="currentColor" stroke="none" />
      <path d="M12 14.2v2.6M10.9 16.8h2.2" />
    </>
  ),
  maze: (
    <>
      <path d="M12 3v6M12 15v6" />
      <path d="M3.5 5.5h4M16.5 18.5h4" strokeOpacity="0.55" />
      <rect x="10" y="10" width="4" height="4" rx="1" strokeDasharray="1.6 1.4" />
      <circle cx="6" cy="12" r="2.6" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="2.6" fill="currentColor" stroke="none" fillOpacity="0.6" />
    </>
  ),
  zeroday: (
    <>
      <path d="M4 7.5h6l2-3" />
      <path d="M10 7.5 20 4v7l-10-3.5" strokeOpacity="0.55" />
      <path d="M4 20h4v-4h4v-4" />
      <circle cx="16.5" cy="17.5" r="2.5" fill="currentColor" stroke="none" />
    </>
  ),
  interrogation: (
    <>
      <path d="M12 2.5v3" />
      <path d="M7.5 9.5 9 5.5h6l1.5 4Z" />
      <path d="M8.5 13.5 5 21.5h14l-3.5-8" strokeOpacity="0.55" />
      <circle cx="12" cy="17" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  'eraser-flick': (
    <>
      <rect x="3" y="11.5" width="12" height="7.5" rx="2" transform="rotate(-18 9 15)" />
      <path d="m9.5 10.8 2.4 7.2" />
      <path d="M16.5 8.5 20.5 5M18 11.5l3.5-1M14 6.5l1.2-3.5" strokeOpacity="0.55" />
    </>
  ),
  'desk-brawl': (
    <>
      <path d="M2.5 17.5h19M5 17.5V21M19 17.5V21" strokeOpacity="0.55" />
      <rect x="4" y="8.5" width="6" height="6.5" rx="1.8" />
      <path d="M10 11h3" />
      <path d="M17.5 6.5c2 2.3 3 3.7 3 5.2a3 3 0 0 1-6 0c0-1.5 1-2.9 3-5.2Z" />
    </>
  ),
  lianliankan: (
    <>
      <rect x="2.5" y="12" width="7" height="8" rx="1.2" />
      <rect x="14.5" y="12" width="7" height="8" rx="1.2" />
      <path d="M6 12V6.5h12V12" strokeOpacity="0.85" />
      <circle cx="6" cy="16" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="18" cy="16" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
  playground: (
    <>
      <path d="M4 10.5 12 4l8 6.5" />
      <path d="M5.5 10.5h13" />
      <path d="M8 10.5V19M16 10.5V19M12 10.5V16" />
      <circle cx="12" cy="17.5" r="1.6" />
      <path d="M4 20h16" />
    </>
  ),
  overview: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="2" />
      <rect x="13" y="3" width="8" height="8" rx="2" />
      <path d="M5.5 20.5v-4M10 20.5v-7M14.5 20.5v-2.5M19 20.5v-5.5" strokeOpacity="0.85" />
    </>
  ),
}

export function AppGlyph({ id, size = 26 }: { id: AppId; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[id]}
    </svg>
  )
}
