// 一台设备这边的联机：进房、收、发、掉线自动接上。游戏只跟这个类打交道。
//
// 两条路：
//   中转  POST /api/online/room + 一条只收的流 /api/online/stream，哪里都能用。
//   直连  WebRTC 数据通道，两台设备直接说话，同一个 Wi-Fi 下只要几毫秒。能连上就自动改走这条，断了自动退回中转。
// 哪条路都不丢、不重、不乱序（见 peer.ts）。
//
// 这个文件和 peer.ts、lobby.ts 不能引用网站里别的文件：它们还会编译成
// public/games/online/*.js 给 Godot 和纯 HTML 的游戏用（scripts/build-online.mjs）。

import { Peer, token, type Env, type Msg } from './peer'

export type { Msg } from './peer'

export type LinkState =
  | 'off' // 没有联机
  | 'joining' // 正在进房
  | 'waiting' // 进房了，等搭档
  | 'elsewhere' // 搭档在房里，但开着另一个游戏（看 mateGame）
  | 'on' // 两边都在，可以玩
  | 'away' // 搭档掉线或离开了，等对方回来
  | 'lost' // 自己这边断了，正在重连

// 游戏会收到的特别消息：
//   { k: '@mate', fresh }    搭档来了。fresh 为 true 说明对方是新开的页面，要把整局的样子发过去
//   { k: '@away' }           搭档不见了（自己会接上，不用管连接，只管暂停）
//   { k: '@bye' }            搭档主动退出了房间
export interface Link {
  readonly state: LinkState
  readonly seat: 0 | 1
  readonly code: string
  readonly error: string
  readonly ping: number // 来回多少毫秒，-1 是还没量出来
  readonly direct: boolean
  readonly mateGame: string
  send(m: Msg): void // 一定送到，按顺序
  sendFast(m: Msg): void // 只要最新的，丢了不补；同一个 k 只留最后一条
  take(): Msg[] // 每一帧来取一次；用了 onMessage 就不用它
}

export interface LinkOptions {
  game: string // 应用的 id，和 shared/apps.ts 一致
  name?: string // 应用的名字，搭档在别的游戏里时给他看
  api?: string
  relayOnly?: boolean // 只走中转，测试用
}

const SAVED = 'online:seat'
const STUN = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478']
const FAST_GAP = 90 // 走中转时，画面快照最多隔这么久发一次
const BEAT = 15_000 // 隔多久跟服务器报到一次
const DIRECT_MAX = 14_000 // 太大的消息走中转，免得有的浏览器发不出去

interface Saved {
  client: string
  room: string
  code: string
}

interface Rtc {
  id: string
  pc: RTCPeerConnection
  r: RTCDataChannel | null
  f: RTCDataChannel | null
  born: number
  ice: RTCIceCandidateInit[]
  ready: boolean
}

export class OnlineLink implements Link {
  state: LinkState = 'off'
  seat: 0 | 1 = 0
  code = ''
  error = ''
  ping = -1
  onMessage: ((m: Msg) => void) | null = null
  private readonly client: string
  private readonly api: string
  private peer: Peer
  private room = ''
  private after = '0-0'
  private inbox: Msg[] = []
  private watchers = new Set<() => void>()
  private timer: ReturnType<typeof setInterval> | null = null
  private met = false // 这间房里见过搭档
  private wasOn = false
  // 中转
  private source: EventSource | null = null
  private streamOk = false
  private streamHeard = 0
  private streamFails = 0
  private retryAt = 0
  private outbox: Env[] = []
  private posting = 0
  private postedAt = 0
  private postTimer: ReturnType<typeof setTimeout> | null = null
  private failUntil = 0
  private beatAt = 0
  private posts = 0 // 上次报到以后发了几次
  private starved = false
  tight = false // 这个月的中转用得差不多了：没直连时不再发画面快照，省下额度给别的应用
  private fails = 0
  // 直连
  private rtc: Rtc | null = null
  private rtcAt = 0
  private rtcFails = 0
  private hiAt = 0
  private hiWait = 0
  private pingAt = 0
  private readonly bound: [EventTarget, string, () => void][] = []

  constructor(private readonly o: LinkOptions) {
    this.api = o.api ?? '/api/online'
    const saved = readSaved()
    this.client = saved?.client || token() + token()
    this.room = saved?.room ?? ''
    this.code = saved?.code ?? ''
    this.peer = this.newPeer()
  }

  private newPeer() {
    return new Peer(this.client, this.o.game, {
      transmit: (e) => this.transmit(e),
      deliver: (m) => this.push(m),
      mate: (fresh) => {
        this.met = true
        this.push({ k: '@mate', fresh })
        this.refresh()
      },
      bye: (forever) => {
        this.dropRtc()
        if (forever) this.push({ k: '@bye' })
        this.refresh()
      },
      rtc: (id, k, d) => void this.onSignal(id, k, d),
      pong: (ms) => {
        this.ping = this.ping < 0 ? ms : Math.round(this.ping * 0.7 + ms * 0.3)
      },
    }, Date.now, this.o.name)
  }

  get direct(): boolean {
    return this.rtc?.r?.readyState === 'open'
  }

  // 没连成直连，中转又不发画面了：实时游戏会停住，进房界面要说清楚为什么。
  get held(): boolean {
    return this.tight && this.starved && !this.direct && this.state === 'on'
  }

  get game(): string {
    return this.o.game
  }

  get mateGame(): string {
    return this.peer.mateGame
  }

  get mateGameName(): string {
    return this.peer.mateGameName
  }

  get canResume(): boolean {
    return !!this.room
  }

  // 状态、房间码、错误一变就叫一声。返回取消的函数。
  watch(fn: () => void): () => void {
    this.watchers.add(fn)
    return () => this.watchers.delete(fn)
  }

  private changed() {
    for (const fn of [...this.watchers]) fn()
  }

  // ---- 进房、离开 ----

  private async post(body: Record<string, unknown>): Promise<Response> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    const owner = document.documentElement.dataset.account
    if (owner) headers['x-page-owner'] = owner
    return fetch(`${this.api}/room`, {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify({ client: this.client, ...body }),
    })
  }

  private refused = false // 服务器明确说没有这个房间，不是网络问题

  private async enter(body: Record<string, unknown>): Promise<boolean> {
    if (this.state !== 'off') return false
    this.state = 'joining'
    this.error = ''
    this.changed()
    try {
      const res = await this.post(body)
      const data = await res.json().catch(() => null)
      if ((this.state as LinkState) !== 'joining') return false
      this.refused = res.status === 404
      if (!res.ok || !data?.room) throw new Problem(res.status === 401 ? '登录过期了，刷新页面重新登录。' : data?.error || '连不上，再试一次。')
      this.sit(data)
      return true
    } catch (e) {
      this.state = 'off'
      this.error = e instanceof Problem ? e.message : '连不上，检查一下网络再试。'
      this.changed()
      return false
    }
  }

  create(): Promise<boolean> {
    return this.enter({ do: 'create', game: this.o.game, name: this.o.name })
  }

  join(code: string): Promise<boolean> {
    return this.enter({ do: 'join', code })
  }

  // 页面刷新，或者从另一个游戏过来：回到原来的房间。
  async resume(): Promise<boolean> {
    for (let i = 0; i < 6; i++) {
      if (!this.room || this.state !== 'off') return false
      this.refused = false
      if (await this.enter({ do: 'back', room: this.room, game: this.o.game, name: this.o.name })) return true
      this.error = ''
      // 只有房间真的没了才忘掉它；网络不好就隔一会儿再试。
      if (this.refused) {
        this.forget()
        this.changed()
        return false
      }
      await new Promise((done) => setTimeout(done, 700 * (i + 1)))
    }
    return false
  }

  // 有没有人开好了房间在等。
  async waiting(): Promise<{ code: string; game: string; name: string }[]> {
    try {
      const res = await fetch(`${this.api}/room?client=${this.client}`, { cache: 'no-store' })
      const data = res.ok ? await res.json() : null
      return Array.isArray(data?.rooms) ? data.rooms : []
    } catch {
      return []
    }
  }

  private sit(d: { room: string; code: string; seat: 0 | 1; after: string }) {
    this.room = d.room
    this.code = d.code
    this.seat = d.seat
    this.after = d.after
    this.met = false
    this.wasOn = false
    this.streamFails = 0
    this.beatAt = 0
    this.posts = 0
    writeSaved({ client: this.client, room: d.room, code: d.code })
    this.state = 'waiting'
    this.openStream()
    this.timer = setInterval(() => this.tick(), 200)
    this.bind(window, 'pagehide', () => this.farewell(false))
    this.bind(window, 'pageshow', () => this.wake())
    this.bind(window, 'online', () => this.wake())
    this.bind(document, 'visibilitychange', () => {
      if (!document.hidden) this.wake()
    })
    this.refresh()
    this.changed()
  }

  private bind(target: EventTarget, name: string, fn: () => void) {
    target.addEventListener(name, fn)
    this.bound.push([target, name, fn])
  }

  // 手机从锁屏回来：别等超时，马上重新打招呼。
  private wake() {
    if (this.state === 'off' || this.state === 'joining') return
    this.hiWait = 0
    this.hiAt = 0
    if (!this.source || Date.now() - this.streamHeard > 8000) this.openStream()
    if (this.peer.mate) this.peer.ping()
  }

  private farewell(forever: boolean) {
    if (!this.room || this.state === 'off') return
    // 主动退出时座位要让出来；刷新和关页面只说一声「先走了」。
    const body = JSON.stringify({ do: 'bye', client: this.client, room: this.room, forever, s: this.peer.sid })
    try {
      if (this.rtc?.r?.readyState === 'open') this.rtc.r.send(JSON.stringify({ t: 'bye', s: this.peer.sid, forever } satisfies Env))
    } catch {
      // 走中转那份也会到
    }
    if (!navigator.sendBeacon?.(`${this.api}/room`, new Blob([body], { type: 'application/json' }))) {
      void fetch(`${this.api}/room`, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(() => {})
    }
  }

  // 主动退出房间。
  leave() {
    this.farewell(true)
    this.stop()
    this.forget()
    this.error = ''
    this.changed()
  }

  // 游戏页面要拆掉了（换页）：断开，但房间留着，下一页 resume() 就能接上。
  dispose() {
    this.farewell(false)
    this.stop()
    this.watchers.clear()
    this.onMessage = this.onLobby = null
  }

  private stop() {
    this.state = 'off'
    if (this.timer) clearInterval(this.timer)
    if (this.postTimer) clearTimeout(this.postTimer)
    this.timer = this.postTimer = null
    for (const [target, name, fn] of this.bound.splice(0)) target.removeEventListener(name, fn)
    this.source?.close()
    this.source = null
    this.streamOk = false
    this.dropRtc()
    this.outbox = []
    this.inbox = []
    this.ping = -1
    this.peer = this.newPeer()
  }

  private dead(): boolean {
    return this.state === 'off'
  }

  private forget() {
    this.room = ''
    this.code = ''
    writeSaved(null, this.client)
  }

  private gone() {
    this.stop()
    this.forget()
    this.error = '这个房间已经结束了，重新开一间吧。'
    this.changed()
  }

  // ---- 游戏用的 ----

  send(m: Msg) {
    if (this.room && this.state !== 'off') this.peer.send(m)
  }

  sendFast(m: Msg) {
    if (this.room && this.state !== 'off') this.peer.sendFast(m)
  }

  take(): Msg[] {
    if (!this.inbox.length) return []
    const m = this.inbox
    this.inbox = []
    return m
  }

  // k 以 # 开头的是进房界面自己用的（选角色、开始），不给游戏。
  onLobby: ((m: Msg) => void) | null = null

  private push(m: Msg) {
    if (m.k[0] === '#' || m.k[0] === '@') this.onLobby?.(m)
    if (m.k[0] === '#') return
    if (this.onMessage) this.onMessage(m)
    else this.inbox.push(m)
  }

  // ---- 每 0.2 秒看一眼 ----

  private tick() {
    const now = Date.now()
    const p = this.peer
    p.tick()
    if (this.rtc && !this.direct && now - this.rtc.born > 12_000) this.failRtc()
    // 太久没声音。直连断了先退回中转再说，中转也没声音才算对方不在。
    if (this.direct && now - p.heard > 3500) {
      this.failRtc(true)
      p.hello()
      p.ping()
      p.resend()
    }
    if (p.linked && now - p.heard > 12_000) p.lapse()
    if (p.linked) {
      this.hiWait = 0
      if (now - this.pingAt > (this.direct ? 1000 : 4000)) {
        this.pingAt = now
        p.ping()
      }
      if (!this.direct) p.resend(4000)
      if (this.seat === 0 && !this.rtc && now >= this.rtcAt && !this.o.relayOnly) void this.offer()
    } else if (this.streamOk && now - this.hiAt > this.hiWait) {
      // 一个人等的时候越喊越慢；对方一进来会先打招呼。
      this.hiAt = now
      this.hiWait = Math.min(15_000, this.hiWait ? this.hiWait * 1.7 : 2000)
      p.hello()
      p.ping()
    }
    // 流有时会无声无息地断掉。
    if (this.source && now - this.streamHeard > 13_000) this.loseStream()
    if (!this.source && now >= this.retryAt) this.openStream()
    // 直连的时候也隔一会儿告诉服务器自己还在。
    if (now - this.postedAt > 20_000 && !this.posting) void this.flush(true)
    this.refresh()
  }

  private refresh() {
    if (this.state === 'off' || this.state === 'joining') return
    const p = this.peer
    const next: LinkState = p.linked
      ? p.together ? 'on' : 'elsewhere'
      : !this.streamOk && this.streamFails > 1 ? 'lost'
        : this.met ? 'away' : 'waiting'
    if (this.wasOn && next !== 'on') this.push({ k: '@away' })
    this.wasOn = next === 'on'
    if (next !== this.state) {
      this.state = next
      this.changed()
    }
  }

  // ---- 发 ----

  private transmit(e: Env) {
    if (this.direct && e.t !== 'rtc') {
      const rtc = this.rtc!
      const text = JSON.stringify(e)
      if (text.length < DIRECT_MAX) {
        const lane = (e.t === 'f' || e.t === 'p' || e.t === 'q') && rtc.f?.readyState === 'open' ? rtc.f : rtc.r!
        // 直连堵住了，画面快照就跳过，不要越攒越多。
        if (e.t === 'f' && lane.bufferedAmount > 64_000) return
        try {
          lane.send(text)
          return
        } catch {
          // 发不出去就走中转
        }
      }
    }
    if (e.t === 'f') {
      if (this.tight) {
        this.starved = true
        return
      }
      const i = this.outbox.findIndex((x) => x.t === 'f' && x.d.k === e.d.k)
      if (i >= 0) this.outbox.splice(i, 1)
    }
    this.outbox.push(e)
    void this.flush()
  }

  // 最多三个 POST 同时在路上，每个至少隔 45 毫秒；没赶上的攒成一批。顺序靠编号，不靠谁先到。
  private async flush(beat = false) {
    const now = Date.now()
    if (this.state === 'off' || !this.room || (!beat && !this.outbox.length)) return
    // 只有画面快照在等，就慢一点攒着发：每发一次都要花数据库的额度。
    const gap = this.outbox.some((e) => e.t !== 'f') ? 45 : FAST_GAP
    const wait = Math.max(this.failUntil - now, this.postedAt + gap - now)
    if (wait > 0 || this.posting >= 3) {
      if (this.posting < 3) {
        // 原来按慢的等着，现在来了急的，就重新定时
        if (this.postTimer) clearTimeout(this.postTimer)
        this.postTimer = setTimeout(() => {
          this.postTimer = null
          void this.flush()
        }, Math.max(1, wait))
      }
      return
    }
    const batch = this.outbox.splice(0, 60)
    this.posting++
    this.postedAt = now
    this.posts++
    const n = now - this.beatAt > BEAT ? this.posts : 0
    if (n) {
      this.beatAt = now
      this.posts = 0
    }
    try {
      const res = await this.post({ do: 'say', room: this.room, msgs: batch, n })
      if (this.dead()) return
      if (res.status === 404) return this.gone()
      if (res.status === 400) console.error('联机消息被退回', await res.text())
      else if (!res.ok) throw new Error(String(res.status))
      this.fails = 0
      if (n) {
        const tight = (await res.json().catch(() => null))?.tight === true
        if (tight !== this.tight && !this.dead()) {
          this.tight = tight
          this.changed()
        }
      }
    } catch {
      if (n) {
        this.beatAt = 0
        this.posts += n
      }
      this.fails++
      this.failUntil = Date.now() + Math.min(250 * 2 ** this.fails, 4000)
      if (!this.dead()) this.outbox.unshift(...batch.filter((e) => e.t !== 'f' && e.t !== 'p' && e.t !== 'q'))
    } finally {
      this.posting = Math.max(0, this.posting - 1)
    }
    if (this.outbox.length) void this.flush()
  }

  // ---- 收（中转） ----

  private openStream() {
    const q = new URLSearchParams({ client: this.client, room: this.room, after: this.after })
    const old = this.source
    const src = new EventSource(`${this.api}/stream?${q}`)
    this.source = src
    this.streamHeard = Date.now()
    const alive = () => {
      this.streamHeard = Date.now()
    }
    src.addEventListener('ready', () => {
      alive()
      old?.close()
      if (this.source !== src) return
      const first = !this.streamOk
      this.streamOk = true
      this.streamFails = 0
      if (first && !this.direct) {
        this.hiAt = Date.now()
        this.peer.hello()
        this.peer.ping()
      }
      this.refresh()
    })
    src.addEventListener('beat', alive)
    src.addEventListener('msg', (event) => {
      alive()
      const m = event as MessageEvent
      if (this.state === 'off' || !newer(m.lastEventId, this.after)) return
      this.after = m.lastEventId
      let list: unknown
      try {
        list = JSON.parse(m.data)
      } catch {
        return
      }
      if (Array.isArray(list)) for (const e of list) this.peer.receive(e as Env, 800)
      this.refresh()
    })
    src.addEventListener('again', () => {
      if (this.source === src) this.openStream()
    })
    src.onerror = () => {
      src.close()
      old?.close()
      if (this.source === src) this.loseStream()
    }
  }

  private loseStream() {
    this.source?.close()
    this.source = null
    this.streamOk = false
    this.streamFails++
    this.retryAt = Date.now() + Math.min(400 * 1.7 ** this.streamFails, 5000)
    // 连着断两次，问问房间还在不在。
    if (this.streamFails === 2 || this.streamFails % 8 === 0) {
      void this.post({ do: 'say', room: this.room, msgs: [] }).then((r) => {
        if (r.status === 404 && this.state !== 'off') this.gone()
        if (r.status === 401) this.error = '登录过期了，刷新页面重新登录。'
      }).catch(() => {})
    }
    this.refresh()
  }

  // ---- 直连 ----

  private makeRtc(id: string): Rtc {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] })
    const rtc: Rtc = { id, pc, r: null, f: null, born: Date.now(), ice: [], ready: false }
    pc.onicecandidate = (e) => {
      if (e.candidate && this.rtc === rtc) this.peer.signal(id, 'ice', e.candidate.toJSON())
    }
    pc.onconnectionstatechange = () => {
      if (this.rtc === rtc && (pc.connectionState === 'failed' || pc.connectionState === 'closed')) this.failRtc()
    }
    return rtc
  }

  private channel(rtc: Rtc, ch: RTCDataChannel) {
    if (ch.label === 'f') rtc.f = ch
    else rtc.r = ch
    ch.onmessage = (event) => {
      if (this.rtc !== rtc || this.state === 'off') return
      try {
        this.peer.receive(JSON.parse(String(event.data)) as Env, 150)
      } catch (error) {
        console.error('联机消息出错', error)
      }
    }
    ch.onopen = () => {
      if (this.rtc !== rtc || ch.label !== 'r') return
      this.rtcFails = 0
      this.ping = -1
      this.peer.heard = Date.now()
      this.peer.ping()
      this.peer.resend()
      this.changed()
    }
    ch.onclose = () => {
      if (this.rtc === rtc) this.failRtc(true)
    }
  }

  // 座位 0 出面邀请，座位 1 只回应，不会两边撞车。
  private async offer() {
    if (typeof RTCPeerConnection === 'undefined') {
      this.rtcAt = Infinity
      return
    }
    const rtc = (this.rtc = this.makeRtc(token()))
    try {
      this.channel(rtc, rtc.pc.createDataChannel('r'))
      this.channel(rtc, rtc.pc.createDataChannel('f', { ordered: false, maxRetransmits: 0 }))
      await rtc.pc.setLocalDescription(await rtc.pc.createOffer())
      if (this.rtc === rtc) this.peer.signal(rtc.id, 'offer', rtc.pc.localDescription?.sdp)
    } catch {
      if (this.rtc === rtc) this.failRtc()
    }
  }

  private async onSignal(id: string, k: string, d: unknown) {
    if (this.o.relayOnly || typeof RTCPeerConnection === 'undefined') return
    try {
      if (k === 'offer' && this.seat === 1) {
        const early = this.rtc?.id === id ? this.rtc.ice : []
        this.dropRtc()
        const rtc = (this.rtc = this.makeRtc(id))
        rtc.pc.ondatachannel = (e) => this.channel(rtc, e.channel)
        rtc.ice.push(...early)
        await rtc.pc.setRemoteDescription({ type: 'offer', sdp: String(d) })
        await this.addIce(rtc)
        await rtc.pc.setLocalDescription(await rtc.pc.createAnswer())
        if (this.rtc === rtc) this.peer.signal(id, 'answer', rtc.pc.localDescription?.sdp)
        return
      }
      const rtc = this.rtc
      if (!rtc || rtc.id !== id) {
        // 候选地址比邀请先到：先留着。
        if (k === 'ice' && this.seat === 1) this.stray.push({ id, d: d as RTCIceCandidateInit })
        return
      }
      if (k === 'answer' && this.seat === 0) {
        await rtc.pc.setRemoteDescription({ type: 'answer', sdp: String(d) })
        await this.addIce(rtc)
      } else if (k === 'ice') {
        rtc.ice.push(d as RTCIceCandidateInit)
        if (rtc.ready) await this.addIce(rtc)
      }
    } catch {
      this.failRtc()
    }
  }
  private stray: { id: string; d: RTCIceCandidateInit }[] = []

  private async addIce(rtc: Rtc) {
    rtc.ready = true
    for (const s of this.stray.splice(0)) if (s.id === rtc.id) rtc.ice.push(s.d)
    for (const c of rtc.ice.splice(0)) await rtc.pc.addIceCandidate(c).catch(() => {})
  }

  private dropRtc() {
    const rtc = this.rtc
    this.rtc = null
    if (!rtc) return
    for (const ch of [rtc.r, rtc.f]) if (ch) ch.onmessage = ch.onopen = ch.onclose = null
    rtc.pc.onicecandidate = rtc.pc.onconnectionstatechange = null
    rtc.pc.close()
  }

  // 直连没成或断了。soon：原来是通的，马上再试；不然越试越少。
  private failRtc(soon = false) {
    if (!this.rtc) return
    this.dropRtc()
    this.ping = -1
    if (!soon) this.rtcFails++
    this.rtcAt = Date.now() + (soon ? 1500 : Math.min(8000 * 2 ** this.rtcFails, 180_000))
    this.changed()
  }
}

class Problem extends Error {}

function readSaved(): Saved | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SAVED) ?? 'null') as Saved | null
    return saved?.client ? saved : null
  } catch {
    return null
  }
}

function writeSaved(saved: Saved | null, client = '') {
  try {
    sessionStorage.setItem(SAVED, JSON.stringify(saved ?? { client, room: '', code: '' }))
  } catch {
    // 存不了也能玩，只是刷新后回不来
  }
}

export function newer(a: string, b: string): boolean {
  const [a1, a2] = a.split('-').map(Number)
  const [b1, b2] = b.split('-').map(Number)
  return a1 > b1 || (a1 === b1 && a2 > b2)
}
