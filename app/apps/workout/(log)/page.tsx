import { TodayStrip } from '@/features/sports/components/TodayStrip'
import { LogPage } from '@/features/workout/components/LogPage'

export default function WorkoutPage() {
  return <LogPage top={<TodayStrip />} />
}
