import { HistoryPage } from '@/features/workout/components/HistoryPage'

export const metadata = { title: '历史 · 健身记录' }

export default function WorkoutHistoryPage({ searchParams }: { searchParams: { date?: string | string[] } }) {
  const date = typeof searchParams.date === 'string' ? searchParams.date : undefined
  return <HistoryPage key={date} initialDay={date} />
}
