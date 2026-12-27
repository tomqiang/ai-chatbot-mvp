import { ProgressView } from '@/features/sports/components/ProgressView'

export default function CoachProgressPage({ searchParams }: { searchParams: { part?: string } }) {
  return <ProgressView part={searchParams.part} />
}
