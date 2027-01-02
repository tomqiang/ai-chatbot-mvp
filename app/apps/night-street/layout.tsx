import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '夜里的日本小街' }

export default function NightStreetLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="night-street">{children}</AppFrame>
}
