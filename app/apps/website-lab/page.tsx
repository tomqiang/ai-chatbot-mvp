import { redirect } from 'next/navigation'
import { isSiteSignedIn } from '@/features/website-lab/auth/server'
import WebsiteLab from '@/features/website-lab/components/WebsiteLab'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = {
  title: '网站实验室',
  description: '改字、换颜色、动排版，做你的第一个网页。',
}

export const dynamic = 'force-dynamic'

export default async function WebsiteLabPage() {
  if (!(await isSiteSignedIn())) redirect('/login?callbackUrl=/apps/website-lab')
  return (
    <AppFrame appId="website-lab">
      <WebsiteLab />
    </AppFrame>
  )
}
