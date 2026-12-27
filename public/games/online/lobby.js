// 自动生成：node scripts/build-online.mjs（源码在 shared/online/lobby.ts）
const CSS = `
:host{all:initial;position:fixed;inset:0;z-index:2147483000;pointer-events:none;font-family:-apple-system,"PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif;color:#fff;--a:#f5b63f;-webkit-tap-highlight-color:transparent}
*{box-sizing:border-box;margin:0;font-family:inherit}
[hidden]{display:none!important}
.veil{position:absolute;inset:0;display:grid;place-items:center;padding:16px;background:rgba(5,7,14,.72);pointer-events:auto;overflow:auto;overscroll-behavior:contain}
.box{position:relative;width:min(460px,100%);border-radius:24px;border:1px solid #2b3452;padding:46px 24px 24px;text-align:center;background:radial-gradient(420px 220px at 10% 0,rgba(58,82,158,.55),transparent),radial-gradient(380px 240px at 100% 100%,rgba(107,58,110,.5),transparent),#0d1120;box-shadow:0 30px 80px rgba(0,0,0,.6)}
.top{position:absolute;top:14px;left:20px;right:60px;text-align:left;font-size:14px;color:#8f9ab8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.x{position:absolute;top:4px;right:6px;width:44px;height:44px;border:0;background:none;color:#aab4cf;font-size:24px;line-height:1;cursor:pointer}
.seats{display:flex;align-items:flex-start;justify-content:center;margin:12px 0 14px}
.seat{width:112px}
.av{width:92px;height:92px;margin:0 auto;border-radius:50%;display:grid;place-items:center;font-size:20px;font-weight:700;transition:transform .3s}
.me{background:linear-gradient(135deg,#ffcf70,#f08a4b);color:#2a1503}
.mate{background:linear-gradient(135deg,#8fc7ff,#7a7bf0);color:#0b1033}
.none{border:3px dashed rgba(255,255,255,.28);color:rgba(255,255,255,.45);font-size:16px;font-weight:500}
.role{margin-top:9px;font-size:15px;color:#dfe5f7}
.line{width:64px;margin-top:45px;border-top:4px dotted rgba(255,255,255,.28)}
.line.on{border-top:4px solid #5fe0a5}
.wait .none{animation:b 1.8s ease-in-out infinite}
@keyframes b{50%{transform:scale(1.06);border-color:rgba(255,255,255,.55)}}
h2{font-size:22px;font-weight:700;line-height:1.4}
p{color:#aab4cf;font-size:15px;line-height:1.6;margin-top:6px}
.err{color:#ff9d9d}
.row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:18px}
button.b{border:0;border-radius:999px;min-height:48px;padding:0 28px;font-size:17px;font-weight:700;cursor:pointer;background:var(--a);color:#1d1403}
button.g{background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.16);color:#dfe5f7;font-weight:500}
button.t{border:0;background:none;color:#93a0c2;font-size:15px;min-height:44px;padding:0 12px;cursor:pointer}
button:disabled{opacity:.45;cursor:default}
button:focus-visible,input:focus-visible{outline:2px solid #fff;outline-offset:2px}
.toast{display:flex;align-items:center;gap:14px;justify-content:space-between;background:rgba(255,255,255,.08);border:1px solid rgba(245,182,63,.45);border-radius:18px;padding:10px 12px 10px 20px;margin-top:10px;font-size:17px;text-align:left}
form{display:flex;gap:10px;justify-content:center;margin-top:16px}
input{width:168px;height:52px;border-radius:14px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.07);color:#fff;font-size:28px;font-weight:700;letter-spacing:.32em;text-align:center;padding-left:.32em}
.float{position:absolute;left:50%;bottom:max(20px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(440px,calc(100% - 28px));pointer-events:auto;background:#141a2ef2;box-shadow:0 16px 50px rgba(0,0,0,.55);margin:0}
.pill{position:absolute;right:10px;pointer-events:auto;border:1px solid rgba(255,255,255,.16);background:rgba(13,17,32,.82);color:#dfe5f7;border-radius:999px;font-size:13px;min-height:32px;padding:0 12px;display:flex;align-items:center;gap:7px;cursor:pointer}
.pill.p-top{top:max(10px,env(safe-area-inset-top))}.pill.p-bottom{bottom:max(10px,env(safe-area-inset-bottom))}
.pill i{width:8px;height:8px;border-radius:50%;background:#5fe0a5}.pill i.w{background:#ffc35b}.pill i.r{background:#ff7d7d}
@media (max-width:500px),(max-height:480px){.pill.on{padding:0;width:32px;justify-content:center;opacity:.8}.pill.on span{display:none}}
@media (max-height:480px){.box{padding-top:36px}.av{width:64px;height:64px;font-size:16px}.line{margin-top:31px}.seats{margin:4px 0 8px}.row{margin-top:10px}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;
const HELD = '两台设备没能直连，这个月的服务器中转也快用完了，实时画面先停了。连到同一个 Wi-Fi 再试。';
const ROLE_KEY = 'online:role';
export class Lobby {
    constructor(o) {
        this.o = o;
        this.shown = false;
        this.typing = false;
        this.rooms = [];
        this.hushed = '';
        this.started = false;
        this.swap = false;
        this.swapN = 0;
        this.poll = null;
        this.awayTimer = null;
        this.pollFrom = Date.now();
        this.last = 'off';
        this.quiet = false;
        this.drawn = '';
        this.gone = false;
        this.dead = false;
        this.told = false;
        this.look = () => {
            if (this.poll)
                clearTimeout(this.poll);
            this.poll = null;
            if (this.dead || document.hidden || this.quiet || this.o.link.state !== 'off')
                return;
            void this.o.link.waiting().then((rooms) => {
                if (this.dead || this.poll)
                    return;
                this.rooms = rooms;
                this.draw();
                const slow = !this.shown && Date.now() - this.pollFrom > 120000;
                this.poll = setTimeout(this.look, this.shown ? 2500 : slow ? 20000 : 5000);
            });
        };
        this.wasShown = false;
        this.host = document.createElement('div');
        this.host.setAttribute('data-online-lobby', '');
        this.root = this.host.attachShadow({ mode: 'open' });
        if (o.accent)
            this.host.style.setProperty('--a', o.accent);
        document.body.appendChild(this.host);
        for (const type of ['keydown', 'keyup', 'keypress']) {
            this.host.addEventListener(type, (e) => {
                if (type === 'keydown' && e.key === 'Escape')
                    this.close();
                e.stopPropagation();
            });
        }
        o.link.onLobby = (m) => this.hear(m);
        this.off = o.link.watch(() => this.update());
        this.tick = setInterval(() => this.draw(), 1000);
        document.addEventListener('visibilitychange', this.look);
        void this.arrive();
    }
    async arrive() {
        const url = new URL(location.href);
        const code = url.searchParams.get('join');
        if (code) {
            url.searchParams.delete('join');
            history.replaceState(history.state, '', url);
            if (/^\d{4}$/.test(code) && (await this.o.link.join(code)))
                return this.open();
        }
        if (await this.o.link.resume())
            return;
        this.look();
    }
    get role() {
        return (this.swap ? 1 - this.o.link.seat : this.o.link.seat);
    }
    get playing() {
        return this.started;
    }
    open() {
        this.shown = true;
        this.typing = false;
        this.quiet = false;
        this.pollFrom = Date.now();
        this.draw();
        this.look();
        this.root.querySelector('.b')?.focus({ preventScroll: true });
    }
    close() {
        this.shown = false;
        this.typing = false;
        this.draw();
    }
    hush(on) {
        if (this.quiet === on)
            return;
        this.quiet = on;
        this.look();
        this.draw();
    }
    again() {
        this.started = false;
        this.o.link.send({ k: '#again' });
        this.open();
    }
    destroy() {
        this.dead = true;
        this.off();
        clearInterval(this.tick);
        if (this.poll)
            clearTimeout(this.poll);
        if (this.awayTimer)
            clearTimeout(this.awayTimer);
        document.removeEventListener('visibilitychange', this.look);
        this.o.link.onLobby = null;
        this.host.remove();
    }
    get roomRole() {
        return `${ROLE_KEY}:${this.o.link.code}:${this.titleKey}`;
    }
    get titleKey() {
        return this.o.title;
    }
    remember() {
        try {
            sessionStorage.setItem(this.roomRole, JSON.stringify({ swap: this.swap, n: this.swapN, started: this.started }));
        }
        catch {
        }
    }
    recall() {
        this.swap = false;
        this.swapN = 0;
        this.started = false;
        try {
            const v = JSON.parse(sessionStorage.getItem(this.roomRole) ?? 'null');
            if (v) {
                this.swap = !!v.swap;
                this.swapN = Number(v.n) || 0;
                this.started = !!v.started;
            }
        }
        catch {
        }
    }
    tell() {
        this.o.link.send({ k: '#role', swap: this.swap, n: this.swapN, started: this.started });
    }
    hear(m) {
        if (m.k === '@bye')
            this.gone = true;
        else if (m.k === '@mate') {
            this.gone = false;
            this.tell();
            if (!this.started)
                this.shown = true;
        }
        else if (m.k === '#role') {
            const n = Number(m.n) || 0;
            if (n > this.swapN || (n === this.swapN && this.o.link.seat === 1)) {
                this.swap = !!m.swap;
                this.swapN = n;
            }
            if (m.started && !this.started)
                this.begin(false);
            this.remember();
        }
        else if (m.k === '#go') {
            this.swap = !!m.swap;
            this.swapN = Number(m.n) || 0;
            this.begin(true);
        }
        else if (m.k === '#again') {
            this.started = false;
            this.remember();
            this.shown = true;
        }
        this.draw();
    }
    go() {
        this.o.link.send({ k: '#go', swap: this.swap, n: this.swapN });
        this.begin(true);
    }
    begin(fresh) {
        this.started = true;
        this.shown = false;
        this.remember();
        this.draw();
        this.o.onStart?.(this.role, fresh);
    }
    update() {
        const now = this.o.link.state;
        const before = this.last;
        this.last = now;
        if (now !== before) {
            if (before === 'joining' && now !== 'off') {
                this.recall();
                this.hushed = '';
                if (this.started)
                    this.o.onStart?.(this.role, false);
            }
            if (now === 'off' && before !== 'joining') {
                const was = this.started;
                this.started = false;
                if (this.o.link.error)
                    this.shown = true;
                if (was || before === 'on')
                    this.o.onLeave?.();
                this.look();
            }
            if (this.awayTimer)
                clearTimeout(this.awayTimer);
            this.awayTimer = null;
            if (this.started && now !== 'on' && now !== 'off') {
                this.awayTimer = setTimeout(() => {
                    this.shown = true;
                    this.draw();
                }, 1500);
            }
            else if (this.started && now === 'on')
                this.shown = false;
        }
        this.draw();
    }
    leave() {
        const was = this.started || this.o.link.state === 'on';
        this.started = false;
        this.last = 'off';
        this.o.link.leave();
        if (was) {
            this.shown = false;
            this.o.onLeave?.();
        }
        this.draw();
        this.look();
    }
    draw() {
        if (this.dead)
            return;
        const html = this.view();
        if (html === this.drawn)
            return;
        const old = this.root.querySelector('input')?.value;
        const active = this.root.activeElement?.dataset.do;
        this.drawn = html;
        this.root.innerHTML = `<style>${CSS}</style>${html}`;
        const input = this.root.querySelector('input');
        if (input) {
            if (old)
                input.value = old;
            input.focus();
        }
        else if (active)
            this.root.querySelector(`[data-do="${active}"]`)?.focus({ preventScroll: true });
        for (const el of this.root.querySelectorAll('[data-do]')) {
            el.addEventListener('click', () => this.act(el.dataset.do, el.dataset.v ?? ''));
        }
        this.root.querySelector('form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const code = this.root.querySelector('input').value.replace(/\D/g, '');
            if (code.length === 4)
                this.act('join', code);
        });
    }
    act(what, v) {
        const link = this.o.link;
        if (what === 'close')
            this.close();
        else if (what === 'open')
            this.open();
        else if (what === 'create')
            void link.create();
        else if (what === 'type') {
            this.typing = true;
            this.draw();
        }
        else if (what === 'back') {
            this.typing = false;
            link.error = '';
            this.draw();
        }
        else if (what === 'join') {
            const room = this.rooms.find((r) => r.code === v);
            if (room?.game && room.game !== this.gameId)
                return this.visit(room.game, v);
            this.shown = true;
            this.typing = false;
            void link.join(v).then((ok) => {
                if (!ok)
                    this.look();
            });
        }
        else if (what === 'hush') {
            this.hushed = v;
            this.draw();
        }
        else if (what === 'told') {
            this.told = true;
            this.draw();
        }
        else if (what === 'swap') {
            this.swap = !this.swap;
            this.swapN++;
            this.remember();
            this.tell();
            this.draw();
        }
        else if (what === 'go')
            this.go();
        else if (what === 'leave')
            this.leave();
        else if (what === 'visit')
            this.visit(link.mateGame, '');
    }
    get gameId() {
        return this.o.link.game;
    }
    visit(game, code) {
        if (!/^[a-z0-9-]+$/.test(game))
            return;
        const href = this.o.href?.(game) ?? `/apps/${game}`;
        location.assign(code ? `${href}?join=${code}` : href);
    }
    view() {
        if (this.shown !== this.wasShown) {
            this.wasShown = this.shown;
            this.o.onToggle?.(this.shown);
        }
        const { link } = this.o;
        const s = link.state;
        const pill = this.o.pill ?? 'top';
        let out = '';
        if (!this.shown) {
            const room = s === 'off' && !this.quiet ? this.rooms.find((r) => r.code !== this.hushed) : undefined;
            if (room) {
                out += `<div class="toast float" role="status"><span>${this.waitText(room)}</span><span style="display:flex"><button class="t" data-do="hush" data-v="${room.code}">先不</button><button class="b" data-do="join" data-v="${room.code}">${room.game && room.game !== this.gameId ? '过去' : '加入'}</button></span></div>`;
            }
            if (link.held && !this.told) {
                out += `<div class="toast float" role="status"><span>${HELD}</span><button class="t" data-do="told">知道了</button></div>`;
            }
            if (s !== 'off' && s !== 'joining' && pill !== 'none') {
                const [dot, text] = s === 'on' ? ['', link.ping >= 0 ? `已连上 · ${Math.max(1, Math.round(link.ping / 2 / 5) * 5)}ms` : '已连上'] : s === 'lost' ? ['r', '正在重连'] : s === 'waiting' ? ['w', '等搭档进来'] : ['w', '搭档不在'];
                out += `<button class="pill p-${pill} ${s}" data-do="open" aria-label="联机状态：${text}"><i class="${dot}"></i><span>${text}</span></button>`;
            }
            return out;
        }
        return `<div class="veil"><div class="box" role="dialog" aria-modal="true" aria-label="两台设备一起玩"><div class="top">${esc(this.o.title)} · 两台设备</div><button class="x" data-do="close" aria-label="关闭">×</button>${this.body(s)}</div></div>`;
    }
    waitText(room) {
        return room.game && room.game !== this.gameId ? `搭档在「${esc(room.name || room.game)}」等你` : '搭档在等你';
    }
    seats(mate, word = '搭档') {
        const roles = this.o.roles;
        const mine = roles ? `<div class="role">${esc(roles[this.role])}</div>` : '';
        const his = roles && mate !== 'none' ? `<div class="role">${esc(roles[1 - this.role])}</div>` : '';
        return `<div class="seats ${mate === 'wait' ? 'wait' : ''}"><div class="seat"><div class="av me">你</div>${mate === 'on' || mate === 'wait' ? mine : ''}</div><div class="line ${mate === 'on' ? 'on' : ''}"></div><div class="seat"><div class="av ${mate === 'none' || mate === 'wait' ? 'none' : 'mate'}">${word}</div>${mate === 'on' ? his : ''}</div></div>`;
    }
    body(s) {
        const { link } = this.o;
        const error = link.error ? `<p class="err" role="alert">${esc(link.error)}</p>` : '';
        const code = `<p style="font-size:14px;color:#8793b4">${this.gone ? '' : '搭档没看到？'}让 TA 输房间码 <b style="color:#dfe5f7;letter-spacing:.08em">${link.code}</b></p>`;
        if (s === 'joining')
            return `${this.seats('wait', '…')}<h2>正在连…</h2>`;
        if (s === 'off') {
            if (this.typing) {
                return `<h2>输入搭档的房间码</h2><form><input inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" aria-label="四位房间码"><button class="b" type="submit">加入</button></form>${error}<div class="row"><button class="t" data-do="back">返回</button></div>`;
            }
            const room = this.rooms[0];
            if (room) {
                const list = this.rooms.slice(0, 3).map((r) => `<div class="toast"><span>${this.waitText(r)}${this.rooms.length > 1 ? `<br><small style="color:#8f9ab8">房间码 ${r.code}</small>` : ''}</span><button class="b" data-do="join" data-v="${r.code}">${r.game && r.game !== this.gameId ? '过去' : '加入'}</button></div>`);
                return `${this.seats('here')}${list.join('')}${error}<div class="row"><button class="t" data-do="create">自己开一间</button><button class="t" data-do="type">输房间码</button></div>`;
            }
            return `${this.seats('none', '搭档')}<h2>各用一台设备，一起玩</h2><p>你点「叫搭档来」，TA 打开这个游戏就会看到你在等。</p>${error}<div class="row"><button class="b" data-do="create">叫搭档来</button></div><div class="row" style="margin-top:6px"><button class="t" data-do="type">输房间码</button></div>`;
        }
        const quit = `<button class="t" data-do="leave">退出房间</button>`;
        if (s === 'waiting')
            return `${this.seats('wait', '等人')}<h2>等搭档进来</h2><p>TA 打开这个游戏就会看到你</p>${code}<div class="row" style="margin-top:8px">${quit}</div>`;
        if (s === 'elsewhere') {
            return `${this.seats('here')}<h2>搭档在「${esc(link.mateGameName || link.mateGame)}」</h2><p>你们在同一个房间，换到同一个游戏就能一起玩。</p><div class="row"><button class="b" data-do="visit">去那边</button></div><div class="row" style="margin-top:4px">${quit}</div>`;
        }
        if (s === 'lost')
            return `${this.seats('here')}<h2>你这边断网了，正在重连</h2><p>连上以后会自己接着玩。</p><div class="row">${quit}</div>`;
        if (s === 'away')
            return `${this.seats('wait', '等 TA')}<h2>${this.gone ? '搭档退出了房间' : '搭档不在，正在等 TA 回来'}</h2><p>${this.gone ? 'TA 再打开这个游戏，输房间码就能回来。' : 'TA 重新打开这个游戏就会自己接上。'}</p>${code}<div class="row" style="margin-top:8px">${quit}</div>`;
        const speed = link.ping >= 0 ? `延迟约 ${Math.max(1, Math.round(link.ping / 2))} 毫秒${link.direct ? '，两台设备直连' : ''}` : '正在量延迟…';
        const swap = this.o.roles && !this.started ? `<button class="b g" data-do="swap">互换角色</button>` : '';
        return `${this.seats('on')}<h2>${this.started ? '正在一起玩' : '连上了'}</h2>${this.o.hint && !this.started ? `<p>${esc(this.o.hint)}</p>` : ''}<p style="font-size:13px;color:#7f8aa8">${link.held ? HELD : speed}</p><div class="row">${swap}<button class="b" data-do="${this.started ? 'close' : 'go'}">${this.started ? '继续' : '开始'}</button></div><div class="row" style="margin-top:4px">${quit}</div>`;
    }
}
function esc(s) {
    return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
