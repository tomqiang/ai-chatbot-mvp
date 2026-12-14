import type { DistanceUnit, WeightUnit } from './schema'

const LB_PER_KG = 2.20462
const YD_PER_M = 1.09361

export function convertWeight(value: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) return value
  return from === 'kg' ? value * LB_PER_KG : value / LB_PER_KG
}

export function convertDistance(value: number, from: DistanceUnit, to: DistanceUnit): number {
  if (from === to) return value
  return from === 'm' ? value * YD_PER_M : value / YD_PER_M
}

export function round(value: number, digits = 1): number {
  const f = 10 ** digits
  return Math.round(value * f) / f
}

export const WEIGHT_LABEL: Record<WeightUnit, string> = { lb: 'lb', kg: 'kg' }
export const DISTANCE_LABEL: Record<DistanceUnit, string> = { yd: 'yd', m: 'm' }
