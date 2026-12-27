import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'
import '@/features/story/story.css'

export const metadata = { title: '故事书' }

export default function StoryLayout({ children }: { children: ReactNode }) {
  return (
    <AppFrame appId="story" menu={[{ href: '/apps/story', label: '故事库' }]}>
      {children}
    </AppFrame>
  )
}
