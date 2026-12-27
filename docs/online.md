# 联机层：两台设备进同一局

所有双人游戏共用，代码在 `shared/online/`，接口在 `app/api/online/`。不需要任何新的环境变量、Vercel 设置或依赖，只用网站已有的 Redis。

| 文件 | 干什么 |
| --- | --- |
| `room.ts` / `redis.ts` | 服务器：房间、座位、房间码、消息中转 |
| `peer.ts` | 不丢、不重、不乱序，认得出对方是不是刷新过 |
| `link.ts` | 浏览器：`OnlineLink`，进房、收发、自动重连、自动直连 |
| `lobby.ts` | 进房界面「一键碰头」：`Lobby`，不用 React |
| `public/games/online/*.js` | 上面三个浏览器文件编译出来的，给 Godot 和纯 HTML 游戏用。改了源码要跑 `node scripts/build-online.mjs` |

## 两条路

- **中转**：每台设备开一条只收的流（Server-Sent Events，48 秒换一条），发消息走 POST，Redis Stream 转发。每个请求都要登录。
- **直连**：两边都在以后自动试 WebRTC，成了就改走直连（同一个 Wi-Fi 下几毫秒），断了自动退回中转并重试。游戏不用管走的是哪条。

## 中转要省着用

整个网站共用一个 Redis，免费档每个月 50 万次命令，用完了别的应用也读不出数据。

- 走中转时，只有画面快照在等就攒到 90 毫秒发一批；发一批只花两次命令（一次 XADD，对面一次 XREAD）。「我还在」和续期每 15 秒一次。
- 每个月的中转最多用 25 万次（`online:used:{年月}`，大约够一个半小时的实时对打）。到了以后 `sendFast` 在没直连时就不发了，进房界面会说明原因；`send` 照常，回合制的游戏不受影响。直连不花这份额度。
- 换了付费档，可以设环境变量 `ONLINE_MONTHLY_COMMANDS` 调高。

## 怎么用

```ts
const link = new OnlineLink({ game: 'interrogation', name: '双人审讯室' }) // game 要和 shared/apps.ts 的 id 一致
const lobby = new Lobby({
  link,
  title: '双人审讯室',
  roles: ['好警察 A', '坏警察 B'], // 不分角色就不写
  onStart(role, fresh) {}, // 两边都会叫。fresh：有人点了「开始」；不 fresh：刷新后接上原来那局
  onLeave() {}, // 退出房间，回到一台设备的玩法
})
lobby.open()   // 游戏里的「两台设备一起玩」按钮
lobby.again()  // 一局完了，两边一起回到「互换角色、开始」
lobby.hush(true) // 正在一个人玩，别弹「搭档在等你」

link.send({ k: 'ask', text })        // 一定送到，按顺序。对象要能 JSON，k 必填，不能以 # 或 @ 开头
link.sendFast({ k: 'pos', x, y })    // 位置、快照：只要最新的，丢了不补
for (const m of link.take()) …       // 每帧取一次；或者设 link.onMessage = (m) => …
link.state                           // off joining waiting elsewhere on away lost
link.seat                            // 0 是先开房的人，适合当「主机」；整间房里不会变
link.ping, link.direct

// 页面拆掉时：lobby.destroy(); link.dispose()   房间还在，下一页会自己接上
```

游戏还会收到：

- `{ k: '@mate', fresh }`：搭档来了。`fresh` 为 true 说明对方是新开的页面，**要把整局的样子发过去**；false 只是断了一下，消息已经补齐。
- `{ k: '@away' }`：搭档不见了。会动的游戏要暂停。重连不用管。
- `{ k: '@bye' }`：搭档主动退出。

## Godot 游戏

`index.html` 里加一段 `<script type="module" id="duo">` 调 `mount()`（`public/games/online/godot.js`），GDScript 用游戏仓库里的 `scripts/net/DuoLink.gd` 收发。`?online=relay` 只走中转，测试用。例子：黄金矿洞的 `MineSync.gd`。

## 回应用中心

整屏画布的游戏没有网站的顶栏，`index.html` 里要加 `<script src="/games/home.js" defer></script>`，左边会有一个返回按钮。Godot 重新导出以后，这一行和联机那一段都要加回去。

## 规矩

1. 一局只让一边说了算（通常 `link.seat === 0`），另一边发「我想做什么」，收「现在是什么样」。
2. 两边都可能刷新，主机也会。所以两边都留着最新的整局，带一个只增不减的版本号；`@mate` 且 `fresh` 时互相发，谁的版本大听谁的。
3. 房间不属于某个游戏。搭档开着别的游戏时状态是 `elsewhere`，这时发不了消息。一个应用里有几个小游戏时，共用同一个 `game` id，自己在消息里区分。
4. 刷新、换游戏回来时，**两边可能都没有整局**（`onStart` 都是不 `fresh`）。没有的一方要问一声，两边都没有就由 `seat === 0` 重新开，不能干等。例子：课桌乱斗和弹橡皮的 `none` 消息。
5. 每秒发 10 次以上的用 `sendFast`，单条最好在 14 KB 以内（再大只能走中转，上限约 48 KB）。
6. 真实 AI 只由主机调用一次，把回答发给对方，别两边都调。
7. 本地测试：`REDIS_URL=redis://127.0.0.1:6379 npm run dev`，开两个浏览器窗口（要两个独立的会话，例如一个普通一个无痕）。`new OnlineLink({ …, relayOnly: true })` 只走中转。
