// 接上全站共用的联机层：进房、选房间、掉线重连都是它管。

import { Lobby } from '@/shared/online/lobby'
import { OnlineLink } from '@/shared/online/link'
import type { Who } from '../rules'
import type { Wire } from '../session'
import type { Saved } from './app'
import type { Mounted } from './mount'

export interface DuoStore {
  load(code: string): Saved | null
  use(code: string | null): void // 从现在起存到这间房名下；null 是回到一台设备的存档
}

export function goOnline(game: Mounted, store: DuoStore): () => void {
  const { app } = game
  const net = new OnlineLink({ game: 'toyshop', name: '打烊以后' })
  const wire: Wire = {
    get seat() {
      return net.seat
    },
    get mateHere() {
      return net.state === 'on'
    },
    send: (m) => net.send(m),
  }
  let rescue: ReturnType<typeof setInterval> | null = null
  const calm = () => {
    if (rescue) clearInterval(rescue)
    rescue = null
  }
  const lobby = new Lobby({
    link: net,
    title: '打烊以后',
    roles: ['店面', '修理间'],
    hint: '两个人看到的不一样。坐在一起，或者开着语音，看见什么就说出来。',
    accent: '#f0b44c',
    pill: 'none',
    onStart(role, fresh) {
      calm()
      const saved = fresh ? null : store.load(net.code)
      store.use(net.code)
      app.connect({ wire, who: role as Who, fresh, saved: saved ? { ...saved, who: role as Who } : null })
      // 接上原来那局，可两边都没有存档：主机等一会儿，还没有就开新的
      let quiet = 0
      rescue = setInterval(() => {
        const s = app.session
        if (!s || s.ready || !s.wire) return calm()
        if (net.state !== 'on') return
        quiet++
        s.greet()
        if (quiet > 4) s.fallback()
      }, 1000)
    },
    onLeave() {
      calm()
      store.use(null)
      app.disconnect()
    },
  })
  net.onMessage = (m) => app.receive(m)
  app.pairUp = () => lobby.open()
  app.again = () => lobby.again()
  game.covered = () => !!lobby.host.shadowRoot?.querySelector('.veil')
  // 一个人正玩着，别弹「搭档在等你」
  const quiet = setInterval(() => lobby.hush(!app.online && app.playing), 500)
  return () => {
    calm()
    clearInterval(quiet)
    app.pairUp = app.again = null
    lobby.destroy()
    net.dispose()
  }
}
