import type { ReactNode } from 'react'

export const metadata = { title: '故事书' }

export default function StoryLayout({ children }: { children: ReactNode }) {
  return <>{children}</>
}
