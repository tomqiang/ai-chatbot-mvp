import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '挥杆分析' }

export default function SwingLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="swing" menu={[{ href: '/apps/workout/coach', label: '运动教练' }]}>{children}</AppFrame>
}
