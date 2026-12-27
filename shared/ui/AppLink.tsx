'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, type AnchorHTMLAttributes } from 'react'

// 首页一屏有二十几个 app。Next 默认会把看得见的链接全部预取一遍，等于每看一次首页
// 就多叫二十几次服务器。这里改成手指按下或鼠标移上去才预取那一个。
export function AppLink({ href, whole = false, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; whole?: boolean }) {
  const router = useRouter()
  const done = useRef(false)
  // 静态游戏不在站内路由里，直接整页打开
  if (whole) return <a href={href} {...rest} />
  const warm = () => {
    if (done.current) return
    done.current = true
    router.prefetch(href)
  }
  return <Link href={href} prefetch={false} onPointerEnter={warm} onPointerDown={warm} onFocus={warm} {...rest} />
}
