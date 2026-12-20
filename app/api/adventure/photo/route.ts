import { getWorkoutUser } from '@/features/workout/lib/auth'
import { getPhoto } from '@/features/adventure/store'
import { jpegPrefix } from '@/features/adventure/photo'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const user = await getWorkoutUser()
  if (!user) return new Response(null, { status: 401 })
  const id = new URL(request.url).searchParams.get('id') ?? ''
  const photo = /^[a-f0-9]{64}$/.test(id) ? await getPhoto(user, id) : null
  if (!photo) return new Response(null, { status: 404 })
  return new Response(Buffer.from(photo.slice(jpegPrefix.length), 'base64'), {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  })
}
