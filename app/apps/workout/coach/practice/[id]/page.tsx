import { PracticeRun } from '@/features/sports/components/PracticeRun'

export default function PracticeRunPage({ params }: { params: { id: string } }) {
  return <PracticeRun id={params.id} />
}
