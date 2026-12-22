import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '磕线' }

export default function ClimbLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="climb">{children}</AppFrame>
}
