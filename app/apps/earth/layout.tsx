import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '地球时间轴 · Earth Slider' }

export default function EarthLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="earth">{children}</AppFrame>
}
