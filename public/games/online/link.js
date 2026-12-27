// 自动生成：node scripts/build-online.mjs（源码在 shared/online/link.ts）
import { Peer, token } from './peer.js';
const SAVED = 'online:seat';
const STUN = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
const FAST_GAP = 90;
const BEAT = 15000;
const DIRECT_MAX = 14000;
export class OnlineLink {
    constructor(o) {
        this.o = o;
        this.state = 'off';
        this.seat = 0;
        this.code = '';
        this.error = '';
        this.ping = -1;
        this.onMessage = null;
        this.room = '';
        this.after = '0-0';
        this.inbox = [];
        this.watchers = new Set();
        this.timer = null;
        this.met = false;
        this.wasOn = false;
        this.source = null;
        this.streamOk = false;
        this.streamHeard = 0;
        this.streamFails = 0;
        this.retryAt = 0;
        this.outbox = [];
        this.posting = 0;
        this.postedAt = 0;
        this.postTimer = null;
        this.failUntil = 0;
        this.beatAt = 0;
        this.posts = 0;
        this.starved = false;
        this.tight = false;
        this.fails = 0;
        this.rtc = null;
        this.rtcAt = 0;
        this.rtcFails = 0;
        this.hiAt = 0;
        this.hiWait = 0;
        this.pingAt = 0;
        this.bound = [];
        this.refused = false;
        this.onLobby = null;
        this.stray = [];
        this.api = o.api ?? '/api/online';
        const saved = readSaved();
        this.client = saved?.client || token() + token();
        this.room = saved?.room ?? '';
        this.code = saved?.code ?? '';
        this.peer = this.newPeer();
    }
    newPeer() {
        return new Peer(this.client, this.o.game, {
            transmit: (e) => this.transmit(e),
            deliver: (m) => this.push(m),
            mate: (fresh) => {
                this.met = true;
                this.push({ k: '@mate', fresh });
                this.refresh();
            },
            bye: (forever) => {
                this.dropRtc();
                if (forever)
                    this.push({ k: '@bye' });
                this.refresh();
            },
            rtc: (id, k, d) => void this.onSignal(id, k, d),
            pong: (ms) => {
                this.ping = this.ping < 0 ? ms : Math.round(this.ping * 0.7 + ms * 0.3);
            },
        }, Date.now, this.o.name);
    }
    get direct() {
        return this.rtc?.r?.readyState === 'open';
    }
    get held() {
        return this.tight && this.starved && !this.direct && this.state === 'on';
    }
    get game() {
        return this.o.game;
    }
    get mateGame() {
        return this.peer.mateGame;
    }
    get mateGameName() {
        return this.peer.mateGameName;
    }
    get canResume() {
        return !!this.room;
    }
    watch(fn) {
        this.watchers.add(fn);
        return () => this.watchers.delete(fn);
    }
    changed() {
        for (const fn of [...this.watchers])
            fn();
    }
    async post(body) {
        const headers = { 'Content-Type': 'application/json' };
        const owner = document.documentElement.dataset.account;
        if (owner)
            headers['x-page-owner'] = owner;
        return fetch(`${this.api}/room`, {
            method: 'POST',
            headers,
            cache: 'no-store',
            body: JSON.stringify({ client: this.client, ...body }),
        });
    }
    async enter(body) {
        if (this.state !== 'off')
            return false;
        this.state = 'joining';
        this.error = '';
        this.changed();
        try {
            const res = await this.post(body);
            const data = await res.json().catch(() => null);
            if (this.state !== 'joining')
                return false;
            this.refused = res.status === 404;
            if (!res.ok || !data?.room)
                throw new Problem(res.status === 401 ? '登录过期了，刷新页面重新登录。' : data?.error || '连不上，再试一次。');
            this.sit(data);
            return true;
        }
        catch (e) {
            this.state = 'off';
            this.error = e instanceof Problem ? e.message : '连不上，检查一下网络再试。';
            this.changed();
            return false;
        }
    }
    create() {
        return this.enter({ do: 'create', game: this.o.game, name: this.o.name });
    }
    join(code) {
        return this.enter({ do: 'join', code });
    }
    async resume() {
        for (let i = 0; i < 6; i++) {
            if (!this.room || this.state !== 'off')
                return false;
            this.refused = false;
            if (await this.enter({ do: 'back', room: this.room, game: this.o.game, name: this.o.name }))
                return true;
            this.error = '';
            if (this.refused) {
                this.forget();
                this.changed();
                return false;
            }
            await new Promise((done) => setTimeout(done, 700 * (i + 1)));
        }
        return false;
    }
    async waiting() {
        try {
            const res = await fetch(`${this.api}/room?client=${this.client}`, { cache: 'no-store' });
            const data = res.ok ? await res.json() : null;
            return Array.isArray(data?.rooms) ? data.rooms : [];
        }
        catch {
            return [];
        }
    }
    sit(d) {
        this.room = d.room;
        this.code = d.code;
        this.seat = d.seat;
        this.after = d.after;
        this.met = false;
        this.wasOn = false;
        this.streamFails = 0;
        this.beatAt = 0;
        this.posts = 0;
        writeSaved({ client: this.client, room: d.room, code: d.code });
        this.state = 'waiting';
        this.openStream();
        this.timer = setInterval(() => this.tick(), 200);
        this.bind(window, 'pagehide', () => this.farewell(false));
        this.bind(window, 'pageshow', () => this.wake());
        this.bind(window, 'online', () => this.wake());
        this.bind(document, 'visibilitychange', () => {
            if (!document.hidden)
                this.wake();
        });
        this.refresh();
        this.changed();
    }
    bind(target, name, fn) {
        target.addEventListener(name, fn);
        this.bound.push([target, name, fn]);
    }
    wake() {
        if (this.state === 'off' || this.state === 'joining')
            return;
        this.hiWait = 0;
        this.hiAt = 0;
        if (!this.source || Date.now() - this.streamHeard > 8000)
            this.openStream();
        if (this.peer.mate)
            this.peer.ping();
    }
    farewell(forever) {
        if (!this.room || this.state === 'off')
            return;
        const body = JSON.stringify({ do: 'bye', client: this.client, room: this.room, forever, s: this.peer.sid });
        try {
            if (this.rtc?.r?.readyState === 'open')
                this.rtc.r.send(JSON.stringify({ t: 'bye', s: this.peer.sid, forever }));
        }
        catch {
        }
        if (!navigator.sendBeacon?.(`${this.api}/room`, new Blob([body], { type: 'application/json' }))) {
            void fetch(`${this.api}/room`, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(() => { });
        }
    }
    leave() {
        this.farewell(true);
        this.stop();
        this.forget();
        this.error = '';
        this.changed();
    }
    dispose() {
        this.farewell(false);
        this.stop();
        this.watchers.clear();
        this.onMessage = this.onLobby = null;
    }
    stop() {
        this.state = 'off';
        if (this.timer)
            clearInterval(this.timer);
        if (this.postTimer)
            clearTimeout(this.postTimer);
        this.timer = this.postTimer = null;
        for (const [target, name, fn] of this.bound.splice(0))
            target.removeEventListener(name, fn);
        this.source?.close();
        this.source = null;
        this.streamOk = false;
        this.dropRtc();
        this.outbox = [];
        this.inbox = [];
        this.ping = -1;
        this.peer = this.newPeer();
    }
    dead() {
        return this.state === 'off';
    }
    forget() {
        this.room = '';
        this.code = '';
        writeSaved(null, this.client);
    }
    gone() {
        this.stop();
        this.forget();
        this.error = '这个房间已经结束了，重新开一间吧。';
        this.changed();
    }
    send(m) {
        if (this.room && this.state !== 'off')
            this.peer.send(m);
    }
    sendFast(m) {
        if (this.room && this.state !== 'off')
            this.peer.sendFast(m);
    }
    take() {
        if (!this.inbox.length)
            return [];
        const m = this.inbox;
        this.inbox = [];
        return m;
    }
    push(m) {
        if (m.k[0] === '#' || m.k[0] === '@')
            this.onLobby?.(m);
        if (m.k[0] === '#')
            return;
        if (this.onMessage)
            this.onMessage(m);
        else
            this.inbox.push(m);
    }
    tick() {
        const now = Date.now();
        const p = this.peer;
        p.tick();
        if (this.rtc && !this.direct && now - this.rtc.born > 12000)
            this.failRtc();
        if (this.direct && now - p.heard > 3500) {
            this.failRtc(true);
            p.hello();
            p.ping();
            p.resend();
        }
        if (p.linked && now - p.heard > 12000)
            p.lapse();
        if (p.linked) {
            this.hiWait = 0;
            if (now - this.pingAt > (this.direct ? 1000 : 4000)) {
                this.pingAt = now;
                p.ping();
            }
            if (!this.direct)
                p.resend(4000);
            if (this.seat === 0 && !this.rtc && now >= this.rtcAt && !this.o.relayOnly)
                void this.offer();
        }
        else if (this.streamOk && now - this.hiAt > this.hiWait) {
            this.hiAt = now;
            this.hiWait = Math.min(15000, this.hiWait ? this.hiWait * 1.7 : 2000);
            p.hello();
            p.ping();
        }
        if (this.source && now - this.streamHeard > 13000)
            this.loseStream();
        if (!this.source && now >= this.retryAt)
            this.openStream();
        if (now - this.postedAt > 20000 && !this.posting)
            void this.flush(true);
        this.refresh();
    }
    refresh() {
        if (this.state === 'off' || this.state === 'joining')
            return;
        const p = this.peer;
        const next = p.linked
            ? p.together ? 'on' : 'elsewhere'
            : !this.streamOk && this.streamFails > 1 ? 'lost'
                : this.met ? 'away' : 'waiting';
        if (this.wasOn && next !== 'on')
            this.push({ k: '@away' });
        this.wasOn = next === 'on';
        if (next !== this.state) {
            this.state = next;
            this.changed();
        }
    }
    transmit(e) {
        if (this.direct && e.t !== 'rtc') {
            const rtc = this.rtc;
            const text = JSON.stringify(e);
            if (text.length < DIRECT_MAX) {
                const lane = (e.t === 'f' || e.t === 'p' || e.t === 'q') && rtc.f?.readyState === 'open' ? rtc.f : rtc.r;
                if (e.t === 'f' && lane.bufferedAmount > 64000)
                    return;
                try {
                    lane.send(text);
                    return;
                }
                catch {
                }
            }
        }
        if (e.t === 'f') {
            if (this.tight) {
                this.starved = true;
                return;
            }
            const i = this.outbox.findIndex((x) => x.t === 'f' && x.d.k === e.d.k);
            if (i >= 0)
                this.outbox.splice(i, 1);
        }
        this.outbox.push(e);
        void this.flush();
    }
    async flush(beat = false) {
        const now = Date.now();
        if (this.state === 'off' || !this.room || (!beat && !this.outbox.length))
            return;
        const gap = this.outbox.some((e) => e.t !== 'f') ? 45 : FAST_GAP;
        const wait = Math.max(this.failUntil - now, this.postedAt + gap - now);
        if (wait > 0 || this.posting >= 3) {
            if (this.posting < 3) {
                if (this.postTimer)
                    clearTimeout(this.postTimer);
                this.postTimer = setTimeout(() => {
                    this.postTimer = null;
                    void this.flush();
                }, Math.max(1, wait));
            }
            return;
        }
        const batch = this.outbox.splice(0, 60);
        this.posting++;
        this.postedAt = now;
        this.posts++;
        const n = now - this.beatAt > BEAT ? this.posts : 0;
        if (n) {
            this.beatAt = now;
            this.posts = 0;
        }
        try {
            const res = await this.post({ do: 'say', room: this.room, msgs: batch, n });
            if (this.dead())
                return;
            if (res.status === 404)
                return this.gone();
            if (res.status === 400)
                console.error('联机消息被退回', await res.text());
            else if (!res.ok)
                throw new Error(String(res.status));
            this.fails = 0;
            if (n) {
                const tight = (await res.json().catch(() => null))?.tight === true;
                if (tight !== this.tight && !this.dead()) {
                    this.tight = tight;
                    this.changed();
                }
            }
        }
        catch {
            if (n) {
                this.beatAt = 0;
                this.posts += n;
            }
            this.fails++;
            this.failUntil = Date.now() + Math.min(250 * 2 ** this.fails, 4000);
            if (!this.dead())
                this.outbox.unshift(...batch.filter((e) => e.t !== 'f' && e.t !== 'p' && e.t !== 'q'));
        }
        finally {
            this.posting = Math.max(0, this.posting - 1);
        }
        if (this.outbox.length)
            void this.flush();
    }
    openStream() {
        const q = new URLSearchParams({ client: this.client, room: this.room, after: this.after });
        const old = this.source;
        const src = new EventSource(`${this.api}/stream?${q}`);
        this.source = src;
        this.streamHeard = Date.now();
        const alive = () => {
            this.streamHeard = Date.now();
        };
        src.addEventListener('ready', () => {
            alive();
            old?.close();
            if (this.source !== src)
                return;
            const first = !this.streamOk;
            this.streamOk = true;
            this.streamFails = 0;
            if (first && !this.direct) {
                this.hiAt = Date.now();
                this.peer.hello();
                this.peer.ping();
            }
            this.refresh();
        });
        src.addEventListener('beat', alive);
        src.addEventListener('msg', (event) => {
            alive();
            const m = event;
            if (this.state === 'off' || !newer(m.lastEventId, this.after))
                return;
            this.after = m.lastEventId;
            let list;
            try {
                list = JSON.parse(m.data);
            }
            catch {
                return;
            }
            if (Array.isArray(list))
                for (const e of list)
                    this.peer.receive(e, 800);
            this.refresh();
        });
        src.addEventListener('again', () => {
            if (this.source === src)
                this.openStream();
        });
        src.onerror = () => {
            src.close();
            old?.close();
            if (this.source === src)
                this.loseStream();
        };
    }
    loseStream() {
        this.source?.close();
        this.source = null;
        this.streamOk = false;
        this.streamFails++;
        this.retryAt = Date.now() + Math.min(400 * 1.7 ** this.streamFails, 5000);
        if (this.streamFails === 2 || this.streamFails % 8 === 0) {
            void this.post({ do: 'say', room: this.room, msgs: [] }).then((r) => {
                if (r.status === 404 && this.state !== 'off')
                    this.gone();
                if (r.status === 401)
                    this.error = '登录过期了，刷新页面重新登录。';
            }).catch(() => { });
        }
        this.refresh();
    }
    makeRtc(id) {
        const pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] });
        const rtc = { id, pc, r: null, f: null, born: Date.now(), ice: [], ready: false };
        pc.onicecandidate = (e) => {
            if (e.candidate && this.rtc === rtc)
                this.peer.signal(id, 'ice', e.candidate.toJSON());
        };
        pc.onconnectionstatechange = () => {
            if (this.rtc === rtc && (pc.connectionState === 'failed' || pc.connectionState === 'closed'))
                this.failRtc();
        };
        return rtc;
    }
    channel(rtc, ch) {
        if (ch.label === 'f')
            rtc.f = ch;
        else
            rtc.r = ch;
        ch.onmessage = (event) => {
            if (this.rtc !== rtc || this.state === 'off')
                return;
            try {
                this.peer.receive(JSON.parse(String(event.data)), 150);
            }
            catch (error) {
                console.error('联机消息出错', error);
            }
        };
        ch.onopen = () => {
            if (this.rtc !== rtc || ch.label !== 'r')
                return;
            this.rtcFails = 0;
            this.ping = -1;
            this.peer.heard = Date.now();
            this.peer.ping();
            this.peer.resend();
            this.changed();
        };
        ch.onclose = () => {
            if (this.rtc === rtc)
                this.failRtc(true);
        };
    }
    async offer() {
        if (typeof RTCPeerConnection === 'undefined') {
            this.rtcAt = Infinity;
            return;
        }
        const rtc = (this.rtc = this.makeRtc(token()));
        try {
            this.channel(rtc, rtc.pc.createDataChannel('r'));
            this.channel(rtc, rtc.pc.createDataChannel('f', { ordered: false, maxRetransmits: 0 }));
            await rtc.pc.setLocalDescription(await rtc.pc.createOffer());
            if (this.rtc === rtc)
                this.peer.signal(rtc.id, 'offer', rtc.pc.localDescription?.sdp);
        }
        catch {
            if (this.rtc === rtc)
                this.failRtc();
        }
    }
    async onSignal(id, k, d) {
        if (this.o.relayOnly || typeof RTCPeerConnection === 'undefined')
            return;
        try {
            if (k === 'offer' && this.seat === 1) {
                const early = this.rtc?.id === id ? this.rtc.ice : [];
                this.dropRtc();
                const rtc = (this.rtc = this.makeRtc(id));
                rtc.pc.ondatachannel = (e) => this.channel(rtc, e.channel);
                rtc.ice.push(...early);
                await rtc.pc.setRemoteDescription({ type: 'offer', sdp: String(d) });
                await this.addIce(rtc);
                await rtc.pc.setLocalDescription(await rtc.pc.createAnswer());
                if (this.rtc === rtc)
                    this.peer.signal(id, 'answer', rtc.pc.localDescription?.sdp);
                return;
            }
            const rtc = this.rtc;
            if (!rtc || rtc.id !== id) {
                if (k === 'ice' && this.seat === 1)
                    this.stray.push({ id, d: d });
                return;
            }
            if (k === 'answer' && this.seat === 0) {
                await rtc.pc.setRemoteDescription({ type: 'answer', sdp: String(d) });
                await this.addIce(rtc);
            }
            else if (k === 'ice') {
                rtc.ice.push(d);
                if (rtc.ready)
                    await this.addIce(rtc);
            }
        }
        catch {
            this.failRtc();
        }
    }
    async addIce(rtc) {
        rtc.ready = true;
        for (const s of this.stray.splice(0))
            if (s.id === rtc.id)
                rtc.ice.push(s.d);
        for (const c of rtc.ice.splice(0))
            await rtc.pc.addIceCandidate(c).catch(() => { });
    }
    dropRtc() {
        const rtc = this.rtc;
        this.rtc = null;
        if (!rtc)
            return;
        for (const ch of [rtc.r, rtc.f])
            if (ch)
                ch.onmessage = ch.onopen = ch.onclose = null;
        rtc.pc.onicecandidate = rtc.pc.onconnectionstatechange = null;
        rtc.pc.close();
    }
    failRtc(soon = false) {
        if (!this.rtc)
            return;
        this.dropRtc();
        this.ping = -1;
        if (!soon)
            this.rtcFails++;
        this.rtcAt = Date.now() + (soon ? 1500 : Math.min(8000 * 2 ** this.rtcFails, 180000));
        this.changed();
    }
}
class Problem extends Error {
}
function readSaved() {
    try {
        const saved = JSON.parse(sessionStorage.getItem(SAVED) ?? 'null');
        return saved?.client ? saved : null;
    }
    catch {
        return null;
    }
}
function writeSaved(saved, client = '') {
    try {
        sessionStorage.setItem(SAVED, JSON.stringify(saved ?? { client, room: '', code: '' }));
    }
    catch {
    }
}
export function newer(a, b) {
    const [a1, a2] = a.split('-').map(Number);
    const [b1, b2] = b.split('-').map(Number);
    return a1 > b1 || (a1 === b1 && a2 > b2);
}
