import { COURSES } from '@/public/golf/courses.mjs'

export interface Course {
  id: string
  name: string
  lat: number
  lon: number
}

export function findCourse(id: string | null): Course | null {
  return (COURSES as Course[]).find((c) => c.id === id) ?? null
}
