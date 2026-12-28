import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = { title: '应用总览' }

export default function OverviewLayout({ children }: { children: ReactNode }) {
  return <AppFrame appId="overview" menu={[{ href: '/apps/overview#data', label: '下载我的数据' }]}>{children}</AppFrame>
}
