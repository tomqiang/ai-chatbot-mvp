import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata: Metadata = {
  title: '动漫日语',
}

export default function JapaneseLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="japanese">{children}</AppFrame>
}
