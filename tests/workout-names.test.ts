import test from 'node:test'
import assert from 'node:assert/strict'
import { guessKg, readMeasureText } from '../features/workout/lib/measureText'
import { DEFAULT_MUSCLE_MAP, musclesFor } from '../features/workout/lib/muscles'
import { DEFAULT_SETTINGS } from '../features/workout/lib/storage'

test('a weight without a unit is read as the unit that fits', () => {
  assert.equal(readMeasureText('体重 71.5', 'lb')?.kg, 71.5)
  assert.equal(readMeasureText('体重 158', 'lb')?.kg, 71.67)
  assert.equal(readMeasureText('体重 71.5', 'kg')?.kg, 71.5)
  assert.equal(readMeasureText('体重 71.5', 'lb')?.bare, 71.5)
  // the last weight decides when both could be true
  assert.equal(guessKg(120, 'lb', 118), 120)
  assert.equal(guessKg(120, 'kg', 54), 54.43)
  // a typed unit is never second-guessed
  const typed = readMeasureText('体重 71.5 磅', 'kg')
  assert.deepEqual([typed?.kg, typed?.bare], [32.43, null])
  assert.equal(readMeasureText('体重143斤', 'lb')?.kg, 71.5)
})

test('English exercise names light up the right muscles', () => {
  const main = (name: string) => musclesFor(name, DEFAULT_SETTINGS)?.primary[0]
  const cases: Record<string, string> = {
    'Bench Press': 'chest', 'Close Grip Bench Press': 'chest', 'Chest Press Machine': 'chest', 'Incline Dumbbell Press': 'chest', 'Push Up': 'chest',
    'Leg Press': 'quads', 'Shoulder Press': 'frontDelt', 'Overhead Press': 'frontDelt', 'Seated Bench Shoulder Press': 'frontDelt', 'Machine Press': 'frontDelt',
    'Barbell Row': 'lats', 'Chin-up': 'lats', 'Lat Pulldown': 'lats', 'Leg Curl': 'hamstrings', 'Hammer Curl': 'biceps', 'Wrist Curl': 'forearms',
    'Leg Press Calf Raise': 'calves', 'Tricep Press': 'triceps',
  }
  for (const [name, muscle] of Object.entries(cases)) assert.equal(main(name), muscle, name)
  assert.equal(main('Medicine Ball Throw'), undefined)
  for (const [name, own] of Object.entries(DEFAULT_MUSCLE_MAP)) assert.deepEqual(musclesFor(name, DEFAULT_SETTINGS), own)
})
