import { getServerSession } from 'next-auth'
import { authOptions } from '@/features/website-lab/auth/options'
import { storyLoginRequired } from '@/features/website-lab/auth/access'

// Who is asking. The workout data is kept per signed-in Google account.
// Returns null when nobody is signed in. Local development without Google
// keys uses one shared "local" user.
export async function getWorkoutUser(): Promise<string | null> {
  if (!storyLoginRequired()) return 'local'
  const session = await getServerSession(authOptions)
  const email = session?.user?.email
  if (!email) return null
  return email.trim().toLowerCase()
}
