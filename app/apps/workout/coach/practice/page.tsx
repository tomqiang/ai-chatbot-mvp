import { PracticeView } from '@/features/sports/components/PracticeView'

export default function PracticePage({ searchParams }: { searchParams: { round?: string; focus?: string; minutes?: string } }) {
  return <PracticeView round={searchParams.round ?? null} focus={searchParams.focus ?? null} minutes={Number(searchParams.minutes) || null} />
}
