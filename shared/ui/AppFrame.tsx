import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { getApp, type AppId } from '@/shared/apps'
import { AppGlyph } from './AppGlyph'
import { AppMenu, type MenuLink } from './AppMenu'
import styles from './AppFrame.module.css'

// 每个 app 的同一套外框：左边返回，中间图标和名字，右边「更多」。顶上和主按钮用这个 app 图标的颜色。
//
// 新 app 怎么用：在 shared/apps.ts 登记（gradient 是图标的渐变，tint 是按钮用的亮色），
// 在 app/apps/{id}/layout.tsx 里包一层 <AppFrame appId="{id}">。页面里的样式直接用：
//   var(--app)      主按钮、选中、进度条的颜色，上面放深色字 var(--on-app)
//   var(--app-bar)  顶栏的高度（含刘海），算整屏高度用：calc(100dvh - var(--app-bar))
// 确认用 ask()，读取和出错用 <Loading />、<Trouble />，都在 shared/ui。说明见 docs/app-frame.md。
export function AppFrame({
  appId,
  menu,
  title,
  hideBarWhenInstalled = false,
  children,
}: {
  appId: AppId
  menu?: MenuLink[] // 「更多」里这个 app 自己的几项
  title?: string // 同一个 app 里单独的一块（运动教练），名字和 app 不一样时用
  hideBarWhenInstalled?: boolean // 能单独装到主屏幕的 app，从那里打开时不要顶栏
  children: ReactNode
}) {
  const app = getApp(appId)
  return (
    <div
      className={`${styles.frame} ${hideBarWhenInstalled ? styles.installable : ''}`}
      data-app={app.id}
      style={{ '--app': app.tint, '--app-gradient': app.gradient } as CSSProperties}
    >
      <div className={styles.wash} aria-hidden="true" />
      <header className={styles.bar}>
        <Link href="/" className={styles.round} aria-label="返回应用中心">
          <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 4 6 10l6 6" />
          </svg>
        </Link>
        <div className={styles.title}>
          <span className={styles.icon} style={{ background: app.gradient }}>
            <AppGlyph id={app.id} size={18} />
          </span>
          <span className={styles.name}>{title ?? app.name}</span>
        </div>
        <AppMenu links={menu} />
      </header>
      <div className={styles.body}>{children}</div>
    </div>
  )
}
