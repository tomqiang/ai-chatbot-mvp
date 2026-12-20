// 双端联机的接口（现在是同一个浏览器里的“本地频道”）。
//
// 现在左右分屏，两个角色在同一个页面里，消息直接在内存里转一圈。
// 以后拆成两台设备时，只要把 LocalChannel 换成下面任一种实现，游戏代码不用动：
//
// 1) Supabase Realtime（推荐，省得自己维护 WebSocket 服务器）：
//      const ch = supabase.channel(`zeroday:${roomCode}`, { config: { broadcast: { self: false } } })
//      ch.on('broadcast', { event: 'duo' }, ({ payload }) => handler(payload as DuoEvent))
//      await ch.subscribe()
//      send = (e) => ch.send({ type: 'broadcast', event: 'duo', payload: e })
//    房间码由先进房的人生成，另一人输入加入；用 Presence 显示对方在不在线。
//
// 2) 自己的 WebSocket 服务（Vercel 上不能跑常驻 WebSocket，要放在别的主机）：
//      const ws = new WebSocket(`wss://…/zeroday?room=${roomCode}`)
//      ws.onmessage = (m) => handler(JSON.parse(m.data))
//      send = (e) => ws.send(JSON.stringify(e))
//
// 谁说了算：特工那台设备跑 game.ts 的 step()，是游戏状态的“主机”，每 100ms 广播一次 state:sync；
// 黑客那台设备把 hacker:say 发给主机，主机调用 Aegis（离线或 /api/zeroday），
// 把 aegis:turn 广播回去。这样两边看到的摄像头、激光门和计时永远一致，也没人能在自己那边改数字作弊。
// 情报（工号、授权码）只显示在特工的屏幕上，黑客必须听特工念，这是这个游戏的核心配合。

import type { AegisTurn } from './aegis'

export type DuoEvent =
  | { type: 'agent:move'; dx: number; dy: number } // 特工的方向键（联机时由特工设备本地处理，这里留着给观战/回放）
  | { type: 'hacker:say'; text: string } // 黑客在终端里说的一句话
  | { type: 'aegis:turn'; text: string; turn: AegisTurn; blocked: string | null; note?: string } // Aegis 的回答（已过安全内核）
  | { type: 'state:sync'; snapshot: unknown } // 主机广播的游戏状态快照
  | { type: 'game:restart' }

export interface DuoChannel {
  send(event: DuoEvent): void
  on(handler: (event: DuoEvent) => void): () => void
  close(): void
}

// 单机分屏：发出去的事件马上交给同一页面里的监听者。
export class LocalChannel implements DuoChannel {
  private handlers = new Set<(event: DuoEvent) => void>()
  send(event: DuoEvent) {
    for (const h of this.handlers) h(event)
  }
  on(handler: (event: DuoEvent) => void) {
    this.handlers.add(handler)
    return () => {
      this.handlers.delete(handler)
    }
  }
  close() {
    this.handlers.clear()
  }
}
