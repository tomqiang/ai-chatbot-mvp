// 自动生成：node scripts/build-online.mjs（源码在 shared/online/peer.ts）
const MAX_UNACKED = 400;
export class Peer {
    constructor(client, game, hooks, now = Date.now, gameName = '') {
        this.client = client;
        this.game = game;
        this.hooks = hooks;
        this.now = now;
        this.gameName = gameName;
        this.sid = token();
        this.mate = '';
        this.mateGame = '';
        this.mateGameName = '';
        this.linked = false;
        this.heard = 0;
        this.mateClient = '';
        this.mateBorn = 0;
        this.seq = 0;
        this.fastSeq = 0;
        this.fastSeen = 0;
        this.unacked = [];
        this.next = 1;
        this.ahead = new Map();
        this.ackAt = 0;
        this.hiAt = 0;
        this.metBefore = '';
        this.born = now();
    }
    get together() {
        return this.linked && this.mateGame === this.game;
    }
    hello() {
        this.hiAt = this.now();
        this.hooks.transmit({ t: 'hi', s: this.sid, c: this.client, b: this.born, g: this.game, gn: this.gameName, re: this.mate });
    }
    send(d) {
        if (!this.mate || this.mateGame !== this.game)
            return;
        if (this.unacked.length >= MAX_UNACKED)
            return this.restart();
        const one = { n: ++this.seq, d, at: this.now() };
        this.unacked.push(one);
        this.transmitOne(one);
    }
    sendFast(d) {
        if (!this.together)
            return;
        this.hooks.transmit({ t: 'f', s: this.sid, to: this.mate, n: ++this.fastSeq, d });
    }
    signal(id, k, d) {
        if (this.mate)
            this.hooks.transmit({ t: 'rtc', s: this.sid, to: this.mate, id, k, d });
    }
    ping() {
        if (this.mate)
            this.hooks.transmit({ t: 'p', s: this.sid, to: this.mate, x: Math.round(this.now()) });
    }
    transmitOne(one) {
        one.at = this.now();
        this.ackAt = 0;
        this.hooks.transmit({ t: 'm', s: this.sid, to: this.mate, n: one.n, a: this.next - 1, d: one.d });
    }
    restart() {
        this.sid = token();
        this.born = this.now();
        this.metBefore = '';
        this.reset();
        this.hello();
    }
    reset() {
        this.seq = 0;
        this.fastSeq = 0;
        this.fastSeen = 0;
        this.unacked = [];
        this.next = 1;
        this.ahead.clear();
        this.ackAt = 0;
        this.linked = false;
    }
    resend(olderThan = 0) {
        const limit = this.now() - olderThan;
        if (!this.linked)
            return;
        for (const one of this.unacked)
            if (one.at <= limit)
                this.transmitOne(one);
    }
    tick() {
        if (this.ackAt && this.now() >= this.ackAt) {
            this.ackAt = 0;
            this.hooks.transmit({ t: 'a', s: this.sid, to: this.mate, a: this.next - 1 });
        }
    }
    receive(e, ackDelay) {
        if (!e || typeof e !== 'object' || typeof e.s !== 'string' || e.s === this.sid)
            return;
        if (e.t === 'hi')
            return this.onHi(e);
        if (e.t === 'bye') {
            if (e.s !== this.mate)
                return;
            this.heard = 0;
            this.linked = false;
            if (e.forever)
                this.forget();
            this.hooks.bye(!!e.forever);
            return;
        }
        if (e.s !== this.mate || e.to !== this.sid) {
            if (this.now() - this.hiAt > 700)
                this.hello();
            return;
        }
        this.heard = this.now();
        this.link();
        if (e.t === 'm') {
            this.ack(e.a);
            if (e.n >= this.next && !this.ahead.has(e.n))
                this.ahead.set(e.n, e.d);
            if (!this.ackAt)
                this.ackAt = this.now() + ackDelay;
            while (this.ahead.has(this.next)) {
                const d = this.ahead.get(this.next);
                this.ahead.delete(this.next++);
                if (d && typeof d.k === 'string' && d.k[0] !== '@')
                    this.hooks.deliver(d);
            }
        }
        else if (e.t === 'f') {
            if (e.n <= this.fastSeen)
                return;
            this.fastSeen = e.n;
            if (e.d && typeof e.d.k === 'string' && e.d.k[0] !== '@')
                this.hooks.deliver(e.d);
        }
        else if (e.t === 'a')
            this.ack(e.a);
        else if (e.t === 'p')
            this.hooks.transmit({ t: 'q', s: this.sid, to: this.mate, x: e.x });
        else if (e.t === 'q')
            this.hooks.pong(Math.max(0, this.now() - e.x));
        else if (e.t === 'rtc')
            this.hooks.rtc(String(e.id), String(e.k), e.d);
    }
    ack(a) {
        while (this.unacked.length && this.unacked[0].n <= a)
            this.unacked.shift();
    }
    onHi(e) {
        if (e.s !== this.mate) {
            if (e.c === this.mateClient && e.b < this.mateBorn)
                return;
            this.reset();
            this.mate = e.s;
            this.mateClient = e.c;
            this.mateBorn = e.b;
            this.mateGame = String(e.g);
            this.mateGameName = String(e.gn ?? '');
            this.heard = this.now();
            this.hello();
            if (e.re === this.sid)
                this.link();
            return;
        }
        this.heard = this.now();
        if (e.re === this.sid)
            this.link();
        else
            this.hello();
    }
    link() {
        if (this.linked)
            return;
        this.linked = true;
        if (this.mateGame !== this.game)
            return;
        const fresh = this.metBefore !== this.mate;
        this.metBefore = this.mate;
        this.hooks.mate(fresh);
        this.resend();
    }
    lapse() {
        this.linked = false;
    }
    forget() {
        this.reset();
        this.mate = '';
        this.mateClient = '';
        this.mateGame = '';
        this.metBefore = '';
    }
}
export function token() {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
