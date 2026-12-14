import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '游乐场' }

export default function PlaygroundLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="playground">{children}</AppFrame>
}
