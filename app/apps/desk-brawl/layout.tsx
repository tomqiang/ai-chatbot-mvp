import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '课桌乱斗' }

export default function DeskBrawlLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="desk-brawl">{children}</AppFrame>
}
