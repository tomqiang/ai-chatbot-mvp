import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '双人迷宫' }
// 两只手一起按的游戏，别被当成双指放大
export const viewport = { maximumScale: 1 }

export default function MazeLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="maze">{children}</AppFrame>
}
