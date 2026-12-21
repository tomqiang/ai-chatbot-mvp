import { createHash } from 'crypto'
import { headers } from 'next/headers'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/features/website-lab/auth/options'
import { siteLoginRequired } from '@/features/website-lab/auth/access'

export function ownerKey(user: string) {
  return createHash('sha256').update('workout:' + user).digest('hex').slice(0,32)
}

// Who is asking. The workout data is kept per signed-in Google account.
// Returns null when nobody is signed in. Local development without Google
// keys uses one shared "local" user.
export async function getWorkoutUser(): Promise<string | null> {
  if (!siteLoginRequired()) return 'local'
  const session = await getServerSession(authOptions)
  const email = session?.user?.email
  if (!email) return null
  const user = email.trim().toLowerCase()
  // A tab can outlive its session. This hint can only reject a request,
  // never select a different account.
  const expected = headers().get('x-page-owner')
  if (expected && expected !== ownerKey(user)) return null
  return user
}
