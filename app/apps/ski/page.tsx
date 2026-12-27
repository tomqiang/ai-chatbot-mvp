'use client'

import { SkiApp } from '@/features/ski/components/SkiApp'
import { SkiPlan, useSkiSide } from '@/features/sports/components/SkiPlan'

export default function SkiPage() {
  const side = useSkiSide()
  return <SkiApp planSlot={(day) => <SkiPlan key={day.date} day={day} {...side} />} />
}
