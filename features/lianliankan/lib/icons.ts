// 连连看的 30 种图案，都是在这里画的（viewBox 0 0 100 100），不用任何外部图片，
// 所以在 iPad、Windows 和手机上看起来都一样。同一种图案的两块牌长得完全一样。

const marble = (k: number, a: string, b: string) =>
  `<defs><radialGradient id="llk-mb${k}" cx="36%" cy="30%" r="72%"><stop offset="0" stop-color="#fff"/><stop offset=".28" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient></defs><circle cx="50" cy="52" r="36" fill="url(#llk-mb${k})" stroke="${b}" stroke-width="2"/><ellipse cx="38" cy="34" rx="12" ry="7" fill="#fff" opacity=".75"/>`

export const ICONS: string[] = [
 marble(0,'#ff7a7a','#b3001b'),marble(1,'#fff27a','#c98f00'),marble(2,'#9dff8a','#1f8f12'),marble(3,'#8ad0ff','#0a5bd6'),marble(4,'#f3a0ff','#9a1aa8'),marble(5,'#8a90c8','#1b1d4a'),marble(6,'#e2fdff','#3f9aa3'),
 '<path d="M50 10C38 30 14 42 14 60c0 13 10 21 21 21 6 0 10-2 12-5l-6 16h18l-6-16c2 3 6 5 12 5 11 0 21-8 21-21C86 42 62 30 50 10Z" fill="#141414"/>',
 '<path d="M50 88C18 64 8 48 12 31c4-17 28-21 38-4 10-17 34-13 38 4 4 17-6 33-38 57Z" fill="#e8202a"/>',
 '<g fill="#17803a"><circle cx="50" cy="30" r="16"/><circle cx="31" cy="56" r="16"/><circle cx="69" cy="56" r="16"/><path d="M45 52h10l7 36H38Z"/></g>',
 '<path d="M50 8 82 50 50 92 18 50Z" fill="#f26a00"/>',
 '<path d="M50 6l13 28 30 3-23 21 7 30-27-16-27 16 7-30L7 37l30-3Z" fill="#ffd400" stroke="#c48a00" stroke-width="3" stroke-linejoin="round"/><circle cx="43" cy="50" r="4"/><circle cx="57" cy="50" r="4"/><path d="M43 60q7 6 14 0" fill="none" stroke="#333" stroke-width="3" stroke-linecap="round"/>',
 '<path d="M66 8A44 44 0 1 0 92 68 35 35 0 1 1 66 8Z" fill="#ffcf3f" stroke="#c48a00" stroke-width="3"/>',
 '<path d="M50 8v12M50 80v12M8 50h12M80 50h12M20 20l9 9M71 71l9 9M80 20l-9 9M29 71l-9 9" stroke="#ff8a00" stroke-width="7" stroke-linecap="round"/><circle cx="50" cy="50" r="20" fill="#ffb000"/>',
 '<path d="M58 4 20 56h26l-8 40 44-56H56Z" fill="#ffe14a" stroke="#6b4a00" stroke-width="3" stroke-linejoin="round"/>',
 '<circle cx="28" cy="22" r="11" fill="#d22"/><circle cx="72" cy="22" r="11" fill="#d22"/><circle cx="50" cy="55" r="32" fill="#fff" stroke="#d22" stroke-width="7"/><path d="M50 55V35M50 55l14 8" stroke="#222" stroke-width="5" stroke-linecap="round"/>',
 '<circle cx="50" cy="50" r="36" fill="#fff" stroke="#8a2b0a" stroke-width="5"/><path d="M50 18 58 50H42Z" fill="#e8202a"/><path d="M50 82 42 50h16Z" fill="#2457c5"/><circle cx="50" cy="50" r="5" fill="#333"/>',
 '<path d="M60 60 84 84" stroke="#9a5a1a" stroke-width="12" stroke-linecap="round"/><circle cx="42" cy="42" r="26" fill="#cfeeff" stroke="#4a4a4a" stroke-width="7"/><path d="M30 34q6-10 16-10" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/>',
 '<g stroke="#d49a00" stroke-width="9" stroke-linecap="round" fill="none"><circle cx="30" cy="50" r="15"/><path d="M45 50h42M74 50v13M86 50v10"/></g>',
 '<path d="M50 12c-18 0-26 16-26 34v14l-8 12h68l-8-12V46c0-18-8-34-26-34Z" fill="#ffc83d" stroke="#b07a00" stroke-width="4" stroke-linejoin="round"/><circle cx="50" cy="80" r="8" fill="#b07a00"/>',
 '<path d="M10 50a40 38 0 0 1 80 0q-10-8-20 0-10-8-20 0-10-8-20 0-10-8-20 0Z" fill="#e83a6a"/><path d="M50 50v30q0 10-10 10t-10-10" stroke="#555" stroke-width="6" fill="none" stroke-linecap="round"/>',
 '<path d="M38 56h24l4 30H34Z" fill="#f4e2c0" stroke="#a88a5a" stroke-width="3"/><path d="M10 58C10 30 30 14 50 14s40 16 40 44Z" fill="#e8202a"/><g fill="#fff"><circle cx="34" cy="36" r="7"/><circle cx="62" cy="30" r="6"/><circle cx="70" cy="48" r="5"/><circle cx="48" cy="48" r="5"/></g>',
 '<path d="M34 64C38 40 50 24 66 14M66 64C64 44 66 28 66 14" stroke="#2f8a1f" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="32" cy="70" r="16" fill="#d0102a"/><circle cx="68" cy="70" r="16" fill="#e8202a"/><circle cx="27" cy="64" r="4" fill="#fff" opacity=".7"/><circle cx="63" cy="64" r="4" fill="#fff" opacity=".7"/>',
 '<path d="M44 18q6-10 10 2" stroke="#e2a800" stroke-width="5" fill="none"/><circle cx="50" cy="54" r="34" fill="#ffd93b"/><circle cx="38" cy="48" r="5"/><circle cx="62" cy="48" r="5"/><path d="M42 60h16l-8 10Z" fill="#ff8a00"/><circle cx="28" cy="62" r="6" fill="#ff9aa2" opacity=".7"/><circle cx="72" cy="62" r="6" fill="#ff9aa2" opacity=".7"/>',
 '<path d="M16 46 20 10l26 20ZM84 46 80 10 54 30Z" fill="#f5a142"/><circle cx="50" cy="56" r="34" fill="#f5a142"/><ellipse cx="38" cy="52" rx="5" ry="7"/><ellipse cx="62" cy="52" rx="5" ry="7"/><path d="M46 64h8l-4 5Z" fill="#e05a7a"/><path d="M20 62h16M20 70h16M64 62h16M64 70h16" stroke="#7a4a1a" stroke-width="2"/>',
 '<path d="M66 50 92 30v40Z" fill="#2b8fe0"/><ellipse cx="44" cy="50" rx="34" ry="24" fill="#4fb3ff"/><circle cx="28" cy="44" r="6" fill="#fff"/><circle cx="27" cy="44" r="3"/><path d="M44 34q8 16 0 32" stroke="#2b8fe0" stroke-width="4" fill="none"/>',
 '<ellipse cx="50" cy="60" rx="38" ry="28" fill="#5cc44a"/><circle cx="30" cy="34" r="14" fill="#5cc44a"/><circle cx="70" cy="34" r="14" fill="#5cc44a"/><circle cx="30" cy="34" r="8" fill="#fff"/><circle cx="70" cy="34" r="8" fill="#fff"/><circle cx="31" cy="35" r="4"/><circle cx="71" cy="35" r="4"/><path d="M32 64q18 14 36 0" stroke="#1f6a14" stroke-width="4" fill="none" stroke-linecap="round"/>',
 '<g fill="#9b4dca" stroke="#5e2b80" stroke-width="3"><rect x="14" y="16" width="30" height="30" rx="3"/><rect x="14" y="48" width="30" height="30" rx="3"/><rect x="46" y="48" width="30" height="30" rx="3"/></g><g fill="#fff" opacity=".35"><rect x="18" y="20" width="22" height="6"/><rect x="18" y="52" width="22" height="6"/><rect x="50" y="52" width="22" height="6"/></g>',
 '<g fill="#3fb24a" stroke="#1d6a24" stroke-width="3"><rect x="36" y="6" width="28" height="28" rx="3"/><rect x="36" y="36" width="28" height="28" rx="3"/><rect x="36" y="66" width="28" height="28" rx="3"/></g><g fill="#fff" opacity=".35"><rect x="40" y="10" width="20" height="5"/><rect x="40" y="40" width="20" height="5"/><rect x="40" y="70" width="20" height="5"/></g>',
 '<path d="M24 20h52l16 22-42 48L8 42Z" fill="#5fd3ff" stroke="#1878b0" stroke-width="3" stroke-linejoin="round"/><path d="M8 42h84M36 20l-8 22 22 48 22-48-8-22" stroke="#1878b0" stroke-width="2" fill="none"/>',
]

// 闹钟、指南针、放大镜放在橙色的牌上。
export const ORANGE_ICONS = new Set([15, 16, 17])
