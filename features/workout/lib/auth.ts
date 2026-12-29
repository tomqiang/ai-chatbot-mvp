import { createHash } from 'crypto'
import { sportsCookie, sportsHandle } from '@/features/watch/web'
import { isAllowedEmail } from '@/features/website-lab/auth/access'
import { cookies, headers } from 'next/headers'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/features/website-lab/auth/options'
import { siteLoginRequired } from '@/features/website-lab/auth/access'

export function ownerKey(user: string) {
  return createHash('sha256').update('workout:' + user).digest('hex').slice(0,32)
}

// Who is asking. The workout data is kept per signed-in Google account.
// Returns null when nobody is signed in. Local development without Google
// keys uses one shared "local" user.
export async function getWorkoutUser(allowSports = true): Promise<string | null> {
  if (!siteLoginRequired()) return 'local'
  const session = await getServerSession(authOptions)
  let email = session?.user?.email
  if (!email && allowSports && headers().get('x-bubu-sports') === '1') {
    const handle = await sportsHandle(cookies().get(sportsCookie)?.value)
    if (handle) {
      const { redis } = await import('./storage')
      email = await (await redis()).get('watch:web:' + createHash('sha256').update(handle).digest('hex'))
      if (!isAllowedEmail(email)) return null
    }
  }
  if (!email) return null
  const user = email.trim().toLowerCase()
  // A tab can outlive its session. This hint can only reject a request,
  // never select a different account.
  const expected = headers().get('x-page-owner')
  if (expected && expected !== ownerKey(user)) return null
  return user
}
