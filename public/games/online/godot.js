// Godot 网页导出的游戏接联机：index.html 里
//   <script type="module">import { mount } from '/games/online/godot.js'; mount({ game, title, roles, … })</script>
// 然后 GDScript 用 JavaScriptBridge.get_interface('DuoGame') 调下面这些。
// 只传字符串：take() 一次拿走所有收到的消息（JSON 数组），没有就是空字符串。
//
// 除了对方发来的消息，take() 里还会有：
//   {k:'@start', role, fresh, host}  开始（fresh）或者刷新后接上（不 fresh）
//   {k:'@leave'}                     退出房间，回到一台设备
//   {k:'@lobby', shown}              进房界面开关
//   {k:'@mate', fresh} {k:'@away'} {k:'@hidden'}  搭档来了 / 掉线 / 切到别处去了
import { OnlineLink } from './link.js'
import { Lobby } from './lobby.js'

export function mount(o) {
  const params = new URLSearchParams(location.search)
  const link = new OnlineLink({ game: o.game, name: o.title, relayOnly: params.get('online') === 'relay' })
  let inbox = []
  const push = (m) => {
    // 快照（k 是 's'）只有最新的有用：游戏切到后台时别攒一堆。
    if (m.k === 's') inbox = inbox.filter((x) => x.k !== 's')
    inbox.push(m)
  }
  link.onMessage = push
  const canvas = document.getElementById('canvas')
  const lobby = new Lobby({
    link,
    title: o.title,
    roles: o.roles,
    hint: o.hint,
    accent: o.accent,
    pill: o.pill ?? 'bottom',
    onStart: (role, fresh) => push({ k: '@start', role, fresh, host: link.seat === 0 }),
    onLeave: () => push({ k: '@leave' }),
    onToggle: (shown) => {
      // 全屏时只看得到画布，进房界面会被挡住。
      if (shown && document.fullscreenElement) document.exitFullscreen().catch(() => {})
      if (!shown) canvas?.focus()
      push({ k: '@lobby', shown })
    },
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) link.send({ k: 'hidden' })
  })
  window.DuoGame = {
    open: () => lobby.open(),
    again: () => lobby.again(),
    leave: () => link.leave(),
    hush: (on) => lobby.hush(!!on),
    here: () => link.state === 'on',
    ping: () => link.ping,
    send: (text) => link.send(JSON.parse(text)),
    fast: (text) => link.sendFast(JSON.parse(text)),
    take: () => {
      if (!inbox.length) return ''
      const text = JSON.stringify(inbox)
      inbox = []
      return text
    },
  }
  return { link, lobby }
}
