import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { SportsShellProvider } from '@/shared/ui/SportsShell'
import type { Metadata, Viewport } from 'next'
import './globals.css'
import { AppSwitcherHost } from '@/shared/ui/AppSwitcherHost'
import { IosStandaloneGuard } from '@/shared/ui/IosStandaloneGuard'
import { RecentAppsTracker } from '@/shared/ui/RecentAppsTracker'
import { SiteWorker } from '@/shared/ui/SiteWorker'
import { SignOutSync } from '@/features/website-lab/auth/AuthButtons'
import { getWorkoutUser, ownerKey } from '@/features/workout/lib/auth'

export const metadata: Metadata = {
  title: {
    default: '应用中心',
    template: '%s · 应用中心',
  },
  description: '运动、日记、故事书、小屋、日语和两个人一起玩的游戏，都在这里',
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
  viewportFit: 'cover',
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getWorkoutUser()
  const sports = headers().get('x-bubu-sports') === '1'
  const nativeBar = sports && headers().get('user-agent')?.includes('BubuSportsNative/2')
  if (sports && !user) redirect('/login')
  return (
    <html lang="zh-CN" data-native-sports={nativeBar || undefined} data-account={user ? ownerKey(user) : undefined}>
      <body>
        {!sports && <>
          <IosStandaloneGuard />
          <SignOutSync />
          <SiteWorker />
          <RecentAppsTracker />
          <AppSwitcherHost />
        </>}
        <SportsShellProvider active={sports}>{children}</SportsShellProvider>
      </body>
    </html>
  )
}
