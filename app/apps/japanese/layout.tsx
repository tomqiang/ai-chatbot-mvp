import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

// 在 iPad 上「添加到主屏幕」以后，这一页单独打开，叫「动漫日语」，有自己的图标，全屏没有地址栏。
export const metadata: Metadata = {
  title: '动漫日语',
  manifest: '/japanese.webmanifest',
  icons: {
    icon: [{ url: '/japanese-icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/japanese-icon-apple.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: '动漫日语',
  },
}

export default function JapaneseLayout({ children }: { children: ReactNode }) {
  return (
    <AppFrame appId="japanese" hideBarWhenInstalled>
      {children}
    </AppFrame>
  )
}
