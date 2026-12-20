import { AuthButton } from '@/features/website-lab/auth/AuthButtons'
import { LoginPanel } from '../login/LoginPanel'

export const metadata = { title: '需要邀请', robots: { index: false, follow: false } }

export default function AccessDeniedPage() {
  return (
    <LoginPanel title="此账号尚未受邀">
      <p>请换用受邀的 Google 账号，或联系网站管理员将你的邮箱加入邀请名单。</p>
      <AuthButton label="换一个 Google 账号" />
    </LoginPanel>
  )
}
