import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/features/website-lab/auth/options'
import { isAuthConfigured, safeCallbackPath } from '@/features/website-lab/auth/access'
import { AuthButton } from '@/features/website-lab/auth/AuthButtons'
import { LoginPanel } from './LoginPanel'

export const dynamic = 'force-dynamic'
export const metadata = { title: '登录', robots: { index: false, follow: false } }

export default async function LoginPage({ searchParams }: { searchParams: { error?: string; callbackUrl?: string } }) {
  const configured = isAuthConfigured()
  const callbackUrl = safeCallbackPath(searchParams.callbackUrl)
  const session = configured ? await getServerSession(authOptions) : null
  if (session?.user) redirect(callbackUrl)

  return (
    <LoginPanel title="登录应用中心">
      <p>使用受邀的 Google 账号登录，即可访问所有应用。</p>
      {searchParams.error && (
        <p role="alert">
          {searchParams.error === 'AccessDenied' ? '请使用受邀的 Google 账号。' : '登录未完成，请重试。'}
        </p>
      )}
      {configured ? (
        <AuthButton callbackUrl={callbackUrl} />
      ) : (
        <p role="status">网站暂未配置登录，请联系管理员。</p>
      )}
    </LoginPanel>
  )
}
