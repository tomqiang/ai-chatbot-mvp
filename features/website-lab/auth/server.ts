import { getServerSession } from 'next-auth'
import { authOptions } from './options'
import { storyLoginRequired } from './access'

// For server actions: they are public POST endpoints, so they check the
// session themselves instead of relying only on the middleware.
export async function isStorySignedIn(): Promise<boolean> {
  if (!storyLoginRequired()) return true
  const session = await getServerSession(authOptions)
  return Boolean(session?.user)
}

export const SIGN_IN_REQUIRED_MESSAGE = '请先登录。'
