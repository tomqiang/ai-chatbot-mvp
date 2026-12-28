'use client'

import { Fragment, useState, type CSSProperties } from 'react'
import { groupApps } from '@/shared/apps'
import { GAME_FILTERS, gamesWith, type GameFilter } from '@/shared/gameInfo'
import { AppIcon } from './AppIcon'
import styles from './home.module.css'

const GROUPS = groupApps()
const FILTERS = GAME_FILTERS.filter((f) => ['solo', 'coop', 'versus', 'online'].includes(f.id))

// 手机上是四个文件夹，点开就在原地展开；宽屏上四组全摊开。同一份内容，只换样子。
export function Library({ style }: { style: CSSProperties }) {
  const [open, setOpen] = useState('')
  const [filter, setFilter] = useState<GameFilter | null>(null)

  return (
    <section className={`${styles.section} ${styles.all}`} style={style} aria-labelledby="all-apps">
      <div className={styles.head}>
        <h2 id="all-apps">全部应用</h2>
      </div>
      <div className={styles.library}>
        {GROUPS.map((group, i) => {
          const games = group.name === '游戏'
          const ids = games && filter ? gamesWith(filter) : null
          const on = open === group.name
          return (
            <Fragment key={group.name}>
              <button type="button" className={styles.folder} aria-expanded={on} aria-controls={'group-' + i} onClick={() => setOpen(on ? '' : group.name)}>
                <span aria-hidden="true">
                  {group.apps.slice(0, 4).map((app) => (
                    <i key={app.id} style={{ background: app.gradient }} />
                  ))}
                </span>
                {group.name}
              </button>
              <div id={'group-' + i} role="group" aria-label={group.name} className={styles.panel} data-open={on || undefined} data-games={games || undefined}>
                <h3>{group.name}</h3>
                {games && (
                  <div className={styles.chips} role="group" aria-label="挑游戏">
                    <button type="button" aria-pressed={!filter} onClick={() => setFilter(null)}>
                      全部
                    </button>
                    {FILTERS.map((f) => (
                      <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(filter === f.id ? null : f.id)}>
                        {f.id === 'online' ? '两台设备' : f.name}
                      </button>
                    ))}
                  </div>
                )}
                <div className={styles.icons}>
                  {group.apps
                    .filter((app) => !ids || ids.includes(app.id))
                    .map((app) => (
                      <AppIcon key={app.id} app={app} />
                    ))}
                </div>
              </div>
            </Fragment>
          )
        })}
      </div>
    </section>
  )
}
