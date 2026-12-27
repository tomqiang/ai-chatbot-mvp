'use client'

import { SeasonApp } from '@/features/ski/components/SeasonApp'
import { useSkiSide } from '@/features/sports/components/SkiPlan'

export default function SkiSeasonPage() {
  const { side } = useSkiSide()
  return <SeasonApp goal={side?.goal ?? null} />
}
