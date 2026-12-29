// Refresh the offline snapshot after updating the website course table.
// Source and ODbL attribution are documented in public/golf/courses.mjs.
import { COURSES } from '../public/golf/courses.mjs'
import { writeFileSync } from 'node:fs'
const courses = COURSES.map(({ id, name, pars, tees, lat, lon }) => ({
  id, name, pars, tees: (tees ?? []).map(t => t[0]), lat, lon,
}))
writeFileSync(new URL('./Watch/Courses.json', import.meta.url), JSON.stringify(courses, null, 2) + '\n')
