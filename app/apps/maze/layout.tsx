import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '双人迷宫' }

export default function MazeLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="maze">{children}</AppFrame>
}
