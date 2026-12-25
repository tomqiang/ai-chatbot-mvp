import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '打烊以后' }

export default function ToyshopLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="toyshop">{children}</AppFrame>
}
