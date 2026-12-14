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

// Height and curve: feet when distances are in yards, metres when in metres.
const M_PER_FT = 0.3048
export function toSmallUnit(value: number, from: 'ft' | 'yd' | 'm', to: DistanceUnit): number {
  const metres = from === 'm' ? value : from === 'yd' ? value / YD_PER_M : value * M_PER_FT
  return to === 'm' ? metres : metres / M_PER_FT
}
// A height or curve (feet with yards, metres with metres) as a distance.
export function smallToDistance(value: number, entryUnit: DistanceUnit, to: DistanceUnit): number {
  return convertDistance(entryUnit === 'yd' ? value / 3 : value, entryUnit, to)
}
export const SMALL_LABEL: Record<DistanceUnit, string> = { yd: 'ft', m: 'm' }

export function round(value: number, digits = 1): number {
  const f = 10 ** digits
  return Math.round(value * f) / f
}

export const WEIGHT_LABEL: Record<WeightUnit, string> = { lb: 'lb', kg: 'kg' }
export const DISTANCE_LABEL: Record<DistanceUnit, string> = { yd: 'yd', m: 'm' }
