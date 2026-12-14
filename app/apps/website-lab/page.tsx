import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/features/website-lab/auth/options'
import { isAuthConfigured } from '@/features/website-lab/auth/access'
import { AuthButton } from '@/features/website-lab/auth/AuthButtons'
import WebsiteLab from '@/features/website-lab/components/WebsiteLab'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = {
  title: '网站实验室',
  description: 'Experiment with words, colors, and layouts in your own website playground.',
}

export const dynamic = 'force-dynamic'

export default async function WebsiteLabPage() {
  if (!isAuthConfigured()) redirect('/login')
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/login')
  return (
    <AppFrame appId="website-lab" right={<AuthButton logout compact />}>
      <WebsiteLab />
    </AppFrame>
  )
}
