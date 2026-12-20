import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '连连看' }

export default function LianliankanLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="lianliankan">{children}</AppFrame>
}
