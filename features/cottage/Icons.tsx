const paths = {
  back: 'M15 5 8 12l7 7',
  close: 'M6 6l12 12M6 18 18 6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  pair: 'M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M1.5 20v-2a6.5 5 0 0 1 13 0v2M16 4a3.5 3.5 0 1 1 0 7M17 14q5 0 5 6',
  moon: 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  copy: 'M9 8h11v13H9zM4 15V3h11',
  check: 'm5 12 4 4L19 6',
}
export function Icon({ id }: { id: keyof typeof paths }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[id]} />
    </svg>
  )
}

const art = {
  move: (
    <>
      <path
        d="M24 3 34 13H28V20H35V14L45 24 35 34V28H28V35H34L24 45 14 35H20V28H13V34L3 24 13 14V20H20V13H14Z"
        fill="#d0acf3"
      />
      <circle cx="24" cy="24" r="4" fill="#fff1dc" />
    </>
  ),
  shop: (
    <>
      <path d="M10 28V16Q10 9 17 9H31Q38 9 38 16V28" fill="#ffb28b" />
      <path d="M8 34v5m32-5v5M24 11v14" />
      <path d="M13 23H35V20C35 14 44 14 44 21V31Q44 36 39 36H9Q4 36 4 31V21C4 14 13 14 13 20Z" fill="#ed8467" />
      <path d="M13 23v5h22v-5" fill="#ffd49c" />
    </>
  ),
  together: (
    <>
      <path d="M7 34V17Q7 12 12 12H33V29Q33 37 25 37H14Q7 37 7 34Z" fill="#a3d6bf" />
      <path d="M33 18Q43 16 43 23T33 30M4 39H37" />
      <path d="M20 30C5 22 16 16 20 21C25 15 35 22 20 30Z" fill="#ffefcb" />
      <path d="M16 7l1-3m7 3 1-3" />
    </>
  ),
  trip: (
    <>
      <path d="M17 15V9Q17 6 20 6H28Q31 6 31 9V15" />
      <rect x="5" y="14" width="38" height="25" rx="6" fill="#f5ba59" />
      <path d="M13 15V38M35 15V38" />
      <path d="m24 20 2 4 5 1-4 3 1 5-4-2-4 2 1-5-4-3 5-1Z" fill="#fff3ce" />
    </>
  ),
  sky: (
    <>
      <circle cx="28" cy="18" r="10" fill="#ffcc60" />
      <path d="M28 2v2m0 28v2M12 18h2m28 0h2M39 7l-2 2M17 7l2 2" />
      <path d="M11 39a7 7 0 0 1 0-14 10 10 0 0 1 19 0 7 7 0 1 1 3 14Z" fill="#c4e2fa" />
    </>
  ),
  coin: (
    <>
      <circle cx="24" cy="24" r="20" fill="#ffbf40" />
      <circle cx="24" cy="24" r="15" fill="#ffda65" stroke="#f39c28" />
      <path d="m24 13 3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z" fill="#fff4ad" stroke="#dd9425" />
    </>
  ),
}
export function Sticker({ id }: { id: keyof typeof art }) {
  return (
    <svg
      width={id === 'coin' ? 25 : 36}
      height={id === 'coin' ? 25 : 36}
      viewBox="0 0 48 48"
      fill="none"
      stroke="#70452e"
      strokeWidth="2.5"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden
    >
      {art[id]}
    </svg>
  )
}
