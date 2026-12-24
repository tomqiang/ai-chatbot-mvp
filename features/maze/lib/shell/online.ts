// 把全站共用的联机层接到双人迷宫上。四个小游戏共用一间房，谁选了哪一关，另一台就跟过去。

import { OnlineLink } from '@/shared/online/link'
import { Lobby } from '@/shared/online/lobby'
import type { Link } from '../link'
import type { Mounted } from './mount'

export function goOnline(game: Mounted): () => void {
  const net = new OnlineLink({ game: 'maze', name: '双人迷宫' })
  const wire: Link = {
    get seat() {
      return net.seat
    },
    get mateHere() {
      return net.state === 'on'
    },
    get ping() {
      return net.ping
    },
    send: (m) => net.send(m),
    fast: (m) => net.sendFast(m),
    take: () => net.take(),
  }
  const lobby = new Lobby({
    link: net,
    title: '双人迷宫',
    hint: '开始以后，谁点哪一关，两边就一起进哪一关。',
    accent: '#ffb648',
    onStart: () => game.app.connect(wire),
    onLeave: () => game.app.disconnect(),
  })
  game.app.pairUp = () => lobby.open()
  game.covered = () => !!lobby.host.shadowRoot?.querySelector('.veil')
  // 一个人正玩着的时候别弹「搭档在等你」。
  const quiet = setInterval(() => lobby.hush(!game.app.online && game.app.playing), 500)
  return () => {
    clearInterval(quiet)
    game.app.pairUp = null
    lobby.destroy()
    net.dispose()
  }
}
