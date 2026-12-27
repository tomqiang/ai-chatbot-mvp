import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '滑雪日历' }

export default function SkiLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="ski" menu={[{ href: '/apps/workout/coach', label: '运动教练' }]}>{children}</AppFrame>
}
