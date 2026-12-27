import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'
import { CoachProvider } from '@/features/sports/components/CoachContext'

export const metadata: Metadata = { title: '运动教练' }

const MENU = [
  { href: '/apps/workout/coach/setup', label: '教练设置' },
  { href: '/apps/workout', label: '健身记录' },
  { href: '/apps/golf', label: '球场日记' },
  { href: '/apps/swing', label: '挥杆分析' },
  { href: '/apps/ski', label: '滑雪' },
]

export default function CoachLayout({ children }: { children: ReactNode }) {
  return (
    <AppFrame appId="workout" title="运动教练" menu={MENU}>
      <CoachProvider>{children}</CoachProvider>
    </AppFrame>
  )
}
