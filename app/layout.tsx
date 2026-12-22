import type { Metadata, Viewport } from 'next'
import './globals.css'
import { IosStandaloneGuard } from '@/shared/ui/IosStandaloneGuard'
import { RecentAppsTracker } from '@/shared/ui/RecentAppsTracker'
import { SignOutSync } from '@/features/website-lab/auth/AuthButtons'
import { getWorkoutUser, ownerKey } from '@/features/workout/lib/auth'

export const metadata: Metadata = {
  title: {
    default: '应用中心',
    template: '%s · 应用中心',
  },
  description: '挥杆分析、滑雪、故事书、健身记录、日记、游戏和动漫日语等 17 个应用',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: '应用中心',
  },
  icons: {
    icon: [{ url: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/icon-apple.png', sizes: '180x180', type: 'image/png' }],
  },
}

export const viewport: Viewport = {
  themeColor: '#07080c',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getWorkoutUser()
  return (
    <html lang="zh-CN" data-account={user ? ownerKey(user) : undefined}>
      <body>
        <IosStandaloneGuard />
        <SignOutSync />
        <RecentAppsTracker />
        {children}
      </body>
    </html>
  )
}
