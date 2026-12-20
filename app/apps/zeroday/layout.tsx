import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '暗网潜行：Zero-Day Duo' }

export default function ZeroDayLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="zeroday">{children}</AppFrame>
}
