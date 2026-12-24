import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '弹橡皮' }

export default function EraserFlickLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="eraser-flick">{children}</AppFrame>
}
