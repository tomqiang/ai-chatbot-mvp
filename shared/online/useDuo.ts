'use client'

import { useEffect, useRef, useState } from 'react'
import { Lobby, type LobbyOptions } from './lobby'
import { OnlineLink, type LinkState, type Msg } from './link'

export interface Duo {
  link: OnlineLink
  lobby: Lobby
}

export interface DuoOptions extends Pick<LobbyOptions, 'title' | 'roles' | 'hint' | 'accent' | 'pill'> {
  game: string
  onStart(role: 0 | 1, fresh: boolean, duo: Duo): void
  onMessage?(m: Msg, duo: Duo): void // 不给就自己用 link.take()
  onLeave?(): void
}

// React 应用接联机用这个：页面开着就有一条连接和一个进房界面，离开页面自动收拾。
// 回调每次渲染都换新的，所以里面能直接用最新的 state。
export function useDuo(options: DuoOptions): { duo: Duo | null; state: LinkState } {
  const latest = useRef(options)
  latest.current = options
  const [duo, setDuo] = useState<Duo | null>(null)
  const [state, setState] = useState<LinkState>('off')
  useEffect(() => {
    const o = latest.current
    const link = new OnlineLink({ game: o.game, name: o.title })
    const lobby: Lobby = new Lobby({
      link,
      title: o.title,
      roles: o.roles,
      hint: o.hint,
      accent: o.accent,
      pill: o.pill,
      onStart: (role, fresh) => latest.current.onStart(role, fresh, made),
      onLeave: () => latest.current.onLeave?.(),
    })
    const made: Duo = { link, lobby }
    if (o.onMessage) link.onMessage = (m) => latest.current.onMessage?.(m, made)
    const off = link.watch(() => setState(link.state))
    setDuo(made)
    return () => {
      off()
      lobby.destroy()
      link.dispose()
    }
  }, [])
  return { duo, state }
}
