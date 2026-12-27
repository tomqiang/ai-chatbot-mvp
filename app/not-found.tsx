import Link from 'next/link'
import { Plain } from '@/shared/ui/Plain'

export const metadata = { title: '没有这个页面' }

export default function NotFound() {
  return (
    <Plain title="没有这个页面" action={<Link href="/">回应用中心</Link>}>
      网址可能写错了，或者这里已经搬走。你的记录都还在各个 app 里。
    </Plain>
  )
}
