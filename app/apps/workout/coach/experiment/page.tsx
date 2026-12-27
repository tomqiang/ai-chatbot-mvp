import { ExperimentView } from '@/features/sports/components/ExperimentView'

export default function ExperimentPage({ searchParams }: { searchParams: { id?: string; club?: string; goal?: string; change?: string; plan?: string } }) {
  return <ExperimentView start={searchParams} />
}
