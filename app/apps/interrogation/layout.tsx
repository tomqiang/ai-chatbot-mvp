import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '双人审讯室：失落的怀表' }

export default function InterrogationLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="interrogation">{children}</AppFrame>
}
