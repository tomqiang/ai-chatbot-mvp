import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '决策转盘' }

export default function DeciderLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="decider">{children}</AppFrame>
}
