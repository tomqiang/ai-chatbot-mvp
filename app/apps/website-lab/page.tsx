import { redirect } from 'next/navigation'
import { isSiteSignedIn } from '@/features/website-lab/auth/server'
import WebsiteLab from '@/features/website-lab/components/WebsiteLab'
import { AppFrame } from '@/shared/ui/AppFrame'

export const metadata = {
  title: '网站实验室',
  description: 'Experiment with words, colors, and layouts in your own website playground.',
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
