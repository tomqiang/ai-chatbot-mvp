import { getServerSession } from 'next-auth'
import { authOptions } from './options'
import { siteLoginRequired } from './access'

// For server actions: they are public POST endpoints, so they check the
// session themselves instead of relying only on the middleware.
export async function isSiteSignedIn(): Promise<boolean> {
  if (!siteLoginRequired()) return true
  const session = await getServerSession(authOptions)
  return Boolean(session?.user)
}

export const SIGN_IN_REQUIRED_MESSAGE = '请先登录。'
