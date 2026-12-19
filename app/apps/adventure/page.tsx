import { AppFrame } from '@/shared/ui/AppFrame'
import Journal from '@/features/adventure/Journal'

export const metadata = { title: '布布和一二的冒险日记' }

export default function AdventurePage() {
  return (
    <AppFrame appId="adventure">
      <Journal />
    </AppFrame>
  )
}
