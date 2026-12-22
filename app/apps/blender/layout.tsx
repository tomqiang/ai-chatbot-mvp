import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: 'Blender 素材库' }

export default function BlenderLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="blender">{children}</AppFrame>
}
