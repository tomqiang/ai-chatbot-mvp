import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '暗网潜行：Zero-Day Duo' }
// 两只手一起按的游戏，别被当成双指放大
export const viewport = { maximumScale: 1 }

export default function ZeroDayLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="zeroday">{children}</AppFrame>
}
