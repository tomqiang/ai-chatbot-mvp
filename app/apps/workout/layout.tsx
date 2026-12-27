import type { Metadata } from 'next'
import type { ReactNode } from 'react'

// Added to a phone's home screen, this page opens on its own as 健身记录,
// with its own icon, instead of as the app center.
// Dark launch screens for iPhones, so opening from the home screen doesn't
// flash white. iOS picks the one whose size matches the phone.
const SPLASH: [number, number, number][] = [
  [440, 956, 3], [430, 932, 3], [420, 912, 3], [402, 874, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3],
  [375, 812, 3], [414, 896, 3], [414, 896, 2], [414, 736, 3], [375, 667, 2], [320, 568, 2],
]
const startupImage = SPLASH.map(([w, h, r]) => ({
  url: `/workout-splash/${w * r}x${h * r}.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
}))

export const metadata: Metadata = {
  title: '健身记录',
  manifest: '/workout.webmanifest',
  icons: {
    icon: [{ url: '/workout-icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/workout-icon-apple.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: '健身记录',
    startupImage,
  },
}

// 主屏幕图标的设置给整个 /apps/workout 用。外框分两种：(log) 是健身记录自己的，coach 是运动教练的。
export default function Layout({ children }: { children: ReactNode }) {
  return children
}
