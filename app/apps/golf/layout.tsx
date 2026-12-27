import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '球场日记' }

export default function GolfLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="golf" menu={[{ href: '/apps/workout/coach', label: '运动教练' }]}>{children}</AppFrame>
}
