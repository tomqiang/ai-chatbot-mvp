import { z } from 'zod'
import { getOpenAI } from '@/features/story/llm/client'
import { GRADES, HOLD_COLORS, gradeValue } from './constants'
import { WORKOUT_MODEL } from './parse'
import type { ClimbGym } from './constants'
import { recordAiUsage } from '@/shared/lib/aiUsage'

// Reads a climbing gym's grade chart (a photo or screenshot of its colour
// circuits) into a colour table. The user checks it before it is saved.

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'circuits'],
  properties: {
    name: { type: ['string', 'null'], description: 'the gym name if the picture shows it, else null' },
    circuits: {
      type: 'array',
      description: 'one item per colour, easiest first; empty if the picture is not a colour grade chart',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['color', 'min', 'max'],
        properties: {
          color: { type: 'string', enum: [...HOLD_COLORS] },
          min: { type: 'string', enum: [...GRADES], description: 'easiest V grade the colour covers' },
          max: { type: 'string', enum: [...GRADES], description: 'hardest V grade the colour covers' },
        },
      },
    },
  },
}

const Result = z.object({
  name: z.string().nullable(),
  circuits: z.array(z.object({ color: z.enum(HOLD_COLORS), min: z.enum(GRADES), max: z.enum(GRADES) })).max(20),
})

const INSTRUCTIONS = [
  'The picture is a bouldering gym\'s grade chart: each hold or tag colour covers a range of V grades.',
  `Name each colour with one of: ${HOLD_COLORS.join(' ')} (pink/magenta = 粉, purple = 紫, orange = 橙, black = 黑, white = 白).`,
  'Read the range of each colour from the chart (VB for grades below V0; for "V10+" use V10). Only use what the chart shows; do not guess colours that are not on it.',
  'If the picture is not a colour grade chart, return an empty circuits list.',
].join('\n')

export async function readGymChart(image: string): Promise<{ name: string | null; circuits: ClimbGym['circuits'] }> {
  const response = await getOpenAI().responses.create({
    model: WORKOUT_MODEL,
    instructions: INSTRUCTIONS,
    input: [{ role: 'user', content: [{ type: 'input_image', image_url: image, detail: 'auto' }] }],
    reasoning: { effort: 'low' },
    max_output_tokens: 1500,
    store: false,
    text: { format: { type: 'json_schema', name: 'gym_chart', strict: true, schema: SCHEMA as Record<string, unknown> } },
  })
  await recordAiUsage(WORKOUT_MODEL, response.usage)
  const raw = response.output_text
  if (!raw) throw new Error('AI 没有读出来')
  const result = Result.parse(JSON.parse(raw))
  const firstOfEach = result.circuits.filter((c, i) => result.circuits.findIndex((x) => x.color === c.color) === i)
  const circuits = firstOfEach
    .map((c) => (gradeValue(c.min) <= gradeValue(c.max) ? c : { ...c, min: c.max, max: c.min }))
    .sort((a, b) => gradeValue(a.min) - gradeValue(b.min) || gradeValue(a.max) - gradeValue(b.max))
  return { name: result.name?.trim().slice(0, 60) || null, circuits }
}
