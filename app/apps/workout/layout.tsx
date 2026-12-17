import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { AppFrame } from '@/shared/ui/AppFrame'
import { SettingsProvider, WorkoutShell } from '@/features/workout/components/WorkoutShell'

// Added to a phone's home screen, this page opens on its own as 健身记录,
// with its own icon, instead of as the app center.
export const metadata: Metadata = {
  title: '健身记录',
  manifest: '/workout.webmanifest',
  icons: {
    icon: [{ url: '/workout-icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/workout-icon-apple.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: '健身记录',
  },
}

export default function WorkoutLayout({ children }: { children: ReactNode }) {
  return (
    <AppFrame appId="workout" hideBarWhenInstalled>
      <SettingsProvider>
        <WorkoutShell>{children}</WorkoutShell>
      </SettingsProvider>
    </AppFrame>
  )
}
