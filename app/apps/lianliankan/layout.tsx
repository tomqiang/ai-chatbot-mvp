import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '连连看' }
// 两只手一起按的游戏，别被当成双指放大
export const viewport = { maximumScale: 1 }

export default function LianliankanLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="lianliankan">{children}</AppFrame>
}
