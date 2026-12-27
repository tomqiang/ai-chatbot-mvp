'use client'

import { usePathname } from 'next/navigation'
import type { CSSProperties } from 'react'
import { appAtPath } from '@/shared/lib/recentApps'
import { AppGlyph } from '@/shared/ui/AppGlyph'
import { Loading } from '@/shared/ui/States'
import frame from '@/shared/ui/AppFrame.module.css'
import styles from './loading.module.css'

// 点了图标马上换成那个 app 的顶栏，不用对着没反应的首页等服务器。
// 顶栏和 AppFrame 一样高、一样颜色，真页面到了不会跳。
export default function AppLoading() {
  const app = appAtPath(usePathname() ?? '')
  // 小屋是整屏的场景，没有这条顶栏
  if (!app || app.id === 'cottage') return <div className={styles.blank} />
  return (
    <div className={frame.frame} style={{ '--app': app.tint, '--app-gradient': app.gradient } as CSSProperties}>
      <div className={frame.wash} aria-hidden="true" />
      <div className={frame.bar}>
        <span />
        <div className={frame.title}>
          <span className={frame.icon} style={{ background: app.gradient }}>
            <AppGlyph id={app.id} size={18} />
          </span>
          <span className={frame.name}>{app.name}</span>
        </div>
      </div>
      <div className={`${frame.body} ${styles.late}`}>
        <Loading>正在打开…</Loading>
      </div>
    </div>
  )
}
