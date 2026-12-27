import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'
import { SettingsProvider, WorkoutShell } from '@/features/workout/components/WorkoutShell'

export default function WorkoutLayout({ children }: { children: ReactNode }) {
  return (
    <AppFrame appId="workout" menu={[{ href: '/apps/workout/settings', label: '健身设置' }, { href: '/apps/workout/coach', label: '运动教练' }]} hideBarWhenInstalled>
      <SettingsProvider>
        <WorkoutShell>{children}</WorkoutShell>
      </SettingsProvider>
    </AppFrame>
  )
}
