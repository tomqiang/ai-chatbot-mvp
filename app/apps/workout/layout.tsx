import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'
import { SettingsProvider, WorkoutShell } from '@/features/workout/components/WorkoutShell'

export const metadata = { title: '健身记录' }

export default function WorkoutLayout({ children }: { children: ReactNode }) {
  return (
    <AppFrame appId="workout">
      <SettingsProvider>
        <WorkoutShell>{children}</WorkoutShell>
      </SettingsProvider>
    </AppFrame>
  )
}
