import type { WeightUnit } from './schema'

// Body measurements typed into the log box ("晚上测了体重71.5kg",
// "体重 158 磅 体脂 18%", "腰围 80cm"), read in code. Returns null when the
// text is about something else, so it goes on to the workout reader.

export interface MeasureText {
  dayOffset: number // 0 today, -1 yesterday
  kg: number | null
  fat: number | null
  waist: number | null
  chest: number | null
  arm: number | null
}

const NUM = '(\\d+(?:\\.\\d+)?)'
const SEP = '\\s*(?:是|为|有|:|：|=)?\\s*'
const WEIGHT = new RegExp(`(?:体重|称重|weight)${SEP}${NUM}\\s*(kg|公斤|千克|lbs?|磅|斤)?`, 'i')
const FAT = new RegExp(`(?:体脂率|体脂|body\\s*fat)${SEP}${NUM}\\s*%?`, 'i')
const CM = (word: string) => new RegExp(`(?:${word})${SEP}${NUM}\\s*(?:cm|厘米|公分)?`, 'i')
const WAIST = CM('腰围|waist')
const CHEST = CM('胸围|chest')
const ARM = CM('臂围|上臂围|arm')

export function readMeasureText(text: string, unit: WeightUnit): MeasureText | null {
  let rest = text.trim()
  if (!rest || rest.length > 120) return null
  const take = (re: RegExp) => {
    const m = rest.match(re)
    if (!m) return null
    rest = rest.replace(m[0], ' ')
    return m
  }
  const w = take(WEIGHT)
  const f = take(FAT)
  const wa = take(WAIST)
  const ch = take(CHEST)
  const ar = take(ARM)
  if (!w && !f && !wa && !ch && !ar) return null
  // anything else with a number in it is probably a workout: leave it alone
  if (/\d/.test(rest)) return null

  let kg: number | null = null
  if (w) {
    const n = Number(w[1])
    const u = (w[2] ?? '').toLowerCase()
    kg = u === '斤' ? n / 2 : u.startsWith('lb') || u === '磅' ? n * 0.45359237 : u ? n : unit === 'lb' ? n * 0.45359237 : n
    kg = Math.round(kg * 100) / 100
    if (kg < 20 || kg > 400) return null
  }
  const fat = f ? Number(f[1]) : null
  if (fat !== null && (fat <= 0 || fat >= 70)) return null
  const cm = (m: RegExpMatchArray | null) => (m ? Number(m[1]) : null)
  const dayOffset = /前天/.test(rest) ? -2 : /昨天|昨晚/.test(rest) ? -1 : 0
  return { dayOffset, kg, fat, waist: cm(wa), chest: cm(ch), arm: cm(ar) }
}
