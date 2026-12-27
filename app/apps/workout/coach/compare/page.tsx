import { CompareView } from '@/features/sports/components/CompareView'

export default function ComparePage({ searchParams }: { searchParams: { day?: string } }) {
  return <CompareView day={searchParams.day ?? null} />
}
