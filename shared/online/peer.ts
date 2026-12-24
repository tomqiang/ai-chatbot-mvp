// 两台设备之间的「不丢、不重、不乱序」。不管消息走哪条路（服务器中转或直连），
// 都由这里编号、确认、补发、排队。这个文件不碰网络，方便测试。
//
// 每次打开页面都有一个新的 sid。看到对方换了 sid，就知道对方是新开的页面（刷新、换了设备），
// 编号从头来，并告诉游戏「对方是新来的」，游戏该把整局的样子再发一遍。

export type Msg = { k: string } & Record<string, unknown>

export type Env =
  | { t: 'hi'; s: string; c: string; b: number; g: string; gn: string; re: string }
  | { t: 'bye'; s: string; forever?: boolean }
  | { t: 'm'; s: string; to: string; n: number; a: number; d: Msg }
  | { t: 'f'; s: string; to: string; n: number; d: Msg }
  | { t: 'a'; s: string; to: string; a: number }
  | { t: 'p' | 'q'; s: string; to: string; x: number }
  | { t: 'rtc'; s: string; to: string; id: string; k: string; d: unknown }

const MAX_UNACKED = 400

export interface PeerHooks {
  transmit(env: Env): void
  deliver(m: Msg): void
  mate(fresh: boolean): void // 对方来了（fresh：是新开的页面）
  bye(forever: boolean): void
  rtc(id: string, k: string, d: unknown): void
  pong(ms: number): void
}

export class Peer {
  sid = token()
  born: number
  mate = '' // 对方页面的 sid
  mateGame = ''
  mateGameName = ''
  linked = false // 两边都认得对方了
  heard = 0 // 上次听到对方的时间
  private mateClient = ''
  private mateBorn = 0
  private seq = 0
  private fastSeq = 0
  private fastSeen = 0
  private unacked: { n: number; d: Msg; at: number }[] = []
  private next = 1
  private ahead = new Map<number, Msg>()
  private ackAt = 0
  private hiAt = 0
  private metBefore = '' // 上次一起玩的是对方的哪一页

  constructor(
    readonly client: string,
    readonly game: string,
    private readonly hooks: PeerHooks,
    private readonly now: () => number = Date.now,
    readonly gameName = '',
  ) {
    this.born = now()
  }

  get together(): boolean {
    return this.linked && this.mateGame === this.game
  }

  hello() {
    this.hiAt = this.now()
    this.hooks.transmit({ t: 'hi', s: this.sid, c: this.client, b: this.born, g: this.game, gn: this.gameName, re: this.mate })
  }

  send(d: Msg) {
    if (!this.mate || this.mateGame !== this.game) return // 对方还没来过：等对方来了，游戏会发整局
    if (this.unacked.length >= MAX_UNACKED) return this.restart()
    const one = { n: ++this.seq, d, at: this.now() }
    this.unacked.push(one)
    this.transmitOne(one)
  }

  // 只在乎最新一条的消息（位置、画面快照）：丢了不补，晚到的不要。
  sendFast(d: Msg) {
    if (!this.together) return
    this.hooks.transmit({ t: 'f', s: this.sid, to: this.mate, n: ++this.fastSeq, d })
  }

  signal(id: string, k: string, d: unknown) {
    if (this.mate) this.hooks.transmit({ t: 'rtc', s: this.sid, to: this.mate, id, k, d })
  }

  ping() {
    if (this.mate) this.hooks.transmit({ t: 'p', s: this.sid, to: this.mate, x: Math.round(this.now()) })
  }

  private transmitOne(one: { n: number; d: Msg; at: number }) {
    one.at = this.now()
    this.ackAt = 0
    this.hooks.transmit({ t: 'm', s: this.sid, to: this.mate, n: one.n, a: this.next - 1, d: one.d })
  }

  // 攒了太多没送到的：不补了，当成自己重新开了一次页面，让两边都重发整局。
  private restart() {
    this.sid = token()
    this.born = this.now()
    this.metBefore = ''
    this.reset()
    this.hello()
  }

  private reset() {
    this.seq = 0
    this.fastSeq = 0
    this.fastSeen = 0
    this.unacked = []
    this.next = 1
    this.ahead.clear()
    this.ackAt = 0
    this.linked = false
  }

  // 路换了或者等太久：没确认的全部再发一遍，对方按编号去重。
  resend(olderThan = 0) {
    const limit = this.now() - olderThan
    if (!this.linked) return
    for (const one of this.unacked) if (one.at <= limit) this.transmitOne(one)
  }

  // 隔一会儿叫一次：该确认的确认。
  tick() {
    if (this.ackAt && this.now() >= this.ackAt) {
      this.ackAt = 0
      this.hooks.transmit({ t: 'a', s: this.sid, to: this.mate, a: this.next - 1 })
    }
  }

  receive(e: Env, ackDelay: number) {
    if (!e || typeof e !== 'object' || typeof e.s !== 'string' || e.s === this.sid) return
    if (e.t === 'hi') return this.onHi(e)
    if (e.t === 'bye') {
      if (e.s !== this.mate) return
      this.heard = 0
      this.linked = false
      if (e.forever) this.forget()
      this.hooks.bye(!!e.forever)
      return
    }
    if (e.s !== this.mate || e.to !== this.sid) {
      // 不认得对方，或者对方在跟以前的我说话：重新打招呼。
      if (this.now() - this.hiAt > 700) this.hello()
      return
    }
    this.heard = this.now()
    this.link()
    if (e.t === 'm') {
      this.ack(e.a)
      if (e.n >= this.next && !this.ahead.has(e.n)) this.ahead.set(e.n, e.d)
      if (!this.ackAt) this.ackAt = this.now() + ackDelay
      while (this.ahead.has(this.next)) {
        const d = this.ahead.get(this.next)!
        this.ahead.delete(this.next++)
        if (d && typeof d.k === 'string' && d.k[0] !== '@') this.hooks.deliver(d)
      }
    } else if (e.t === 'f') {
      if (e.n <= this.fastSeen) return
      this.fastSeen = e.n
      if (e.d && typeof e.d.k === 'string' && e.d.k[0] !== '@') this.hooks.deliver(e.d)
    } else if (e.t === 'a') this.ack(e.a)
    else if (e.t === 'p') this.hooks.transmit({ t: 'q', s: this.sid, to: this.mate, x: e.x })
    else if (e.t === 'q') this.hooks.pong(Math.max(0, this.now() - e.x))
    else if (e.t === 'rtc') this.hooks.rtc(String(e.id), String(e.k), e.d)
  }

  private ack(a: number) {
    while (this.unacked.length && this.unacked[0].n <= a) this.unacked.shift()
  }

  private onHi(e: Extract<Env, { t: 'hi' }>) {
    if (e.s !== this.mate) {
      // 同一台设备上更早的页面，招呼来晚了：不理。
      if (e.c === this.mateClient && e.b < this.mateBorn) return
      this.reset()
      this.mate = e.s
      this.mateClient = e.c
      this.mateBorn = e.b
      this.mateGame = String(e.g)
      this.mateGameName = String(e.gn ?? '')
      this.heard = this.now()
      this.hello()
      if (e.re === this.sid) this.link()
      return
    }
    this.heard = this.now()
    if (e.re === this.sid) this.link()
    else this.hello()
  }

  private link() {
    if (this.linked) return
    this.linked = true
    if (this.mateGame !== this.game) return
    const fresh = this.metBefore !== this.mate
    this.metBefore = this.mate
    this.hooks.mate(fresh)
    this.resend()
  }

  // 太久没声音：先当对方不在，等有声音再接上。编号和没送到的都留着。
  lapse() {
    this.linked = false
  }

  forget() {
    this.reset()
    this.mate = ''
    this.mateClient = ''
    this.mateGame = ''
    this.metBefore = ''
  }
}

export function token(): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
