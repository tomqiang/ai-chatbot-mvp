// 球场日记的画：每个球场一张手绘风的球洞风景，和天气、旗子这些小图标。
const rnd=s=>()=>((s=Math.imul(s^s>>>15,2246822519)^Math.imul(s^s>>>13,3266489917))>>>0)/4294967296
const tree=(x,y,h,c)=>{const w=h*.36;let d=`M${x} ${y-h}`;const n=5;for(let i=1;i<=n;i++){const yy=y-h+h*i/n*.94,ww=w/2*(i/n);d+=`Q${x+ww*.45} ${yy-h/n*.3} ${x+ww} ${yy}L${x+ww*.5} ${yy-h*.025}`}d+=`L${x} ${y}`;for(let i=n;i>=1;i--){const yy=y-h+h*i/n*.94,ww=w/2*(i/n);d+=`L${x-ww*.5} ${yy-h*.025}L${x-ww} ${yy}Q${x-ww*.45} ${yy-h/n*.3} ${x} ${y-h+h*(i-1)/n*.94}`}return `<path d="${d}Z" fill="${c}"/>`}
const trees=(w,y,hh,c,n,seed,gap)=>{const r=rnd(seed);let s='';for(let i=0;i<n;i++){const x=w*(i+.2+r()*.6)/n;if(gap&&x>w*gap[0]&&x<w*gap[1])continue;s+=tree(x,y+r()*hh*.12,hh*(.65+r()*.5),c)}return s}
const SK={
 clear:{sky:['#5fa3c4','#f4dfc0'],mt:'#8fb0c4',snow:'#f6f3ee',far:'#6f97a0',mid:'#3d6b62',near:'#1d4238',fw:['#7fae52','#4c8a3f'],green:'#a7cf6a',shade:'#2f6a38'},
 fog:{sky:['#b9c8ca','#e4e8e1'],mt:'#c4d0d1',snow:'#d6dede',far:'#a3b7b6',mid:'#6d8f8a',near:'#2d5148',fw:['#7c9f62','#4e7f4c'],green:'#9dbf74',shade:'#3c6b45'},
 dusk:{sky:['#33406e','#f39a6b'],mt:'#7a6d92',snow:'#f3c7b4',far:'#5f5b80',mid:'#363f5c',near:'#18233a',fw:['#4f7d5a','#2c5748'],green:'#79a368',shade:'#20453f'},
 bay:{sky:['#6fa9c9','#dfe9e6'],mt:'#9db9c9',snow:'#f2f4f3',far:'#86a7b5',mid:'#4d7f93',near:'#a88d4a',fw:['#a9a75a','#7f8f45'],green:'#b9cf72',shade:'#8a7a3c'}}
let gid=0
function draw(kind,w,h,seed=7,o={}){const c=SK[kind],g='gd'+gid++;const H=h*.56,x=o.pin??.62
 const mtx=w*(o.mt??.3),mw=w*.42,mh=h*.3
 let s=`<defs><linearGradient id="${g}" x2="0" y2="1"><stop stop-color="${c.sky[0]}"/><stop offset=".62" stop-color="${c.sky[1]}"/></linearGradient><linearGradient id="${g}f" x2="0" y2="1"><stop stop-color="${c.fw[0]}"/><stop offset="1" stop-color="${c.fw[1]}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#${g})"/>`
 if(kind!=='fog')s+=`<path d="M${mtx-mw} ${H}Q${mtx-mw*.35} ${H-mh*.55} ${mtx-mw*.12} ${H-mh*.96}Q${mtx} ${H-mh*1.08} ${mtx+mw*.13} ${H-mh*.94}Q${mtx+mw*.4} ${H-mh*.5} ${mtx+mw} ${H}Z" fill="${c.mt}"/><path d="M${mtx-mw*.3} ${H-mh*.62}Q${mtx-mw*.18} ${H-mh*.86} ${mtx-mw*.12} ${H-mh*.96}Q${mtx} ${H-mh*1.08} ${mtx+mw*.13} ${H-mh*.94}L${mtx+mw*.3} ${H-mh*.64}L${mtx+mw*.18} ${H-mh*.55}L${mtx+mw*.1} ${H-mh*.7}L${mtx+mw*.01} ${H-mh*.42}L${mtx-mw*.07} ${H-mh*.66}L${mtx-mw*.18} ${H-mh*.45}Z" fill="${c.snow}"/>`
 if(o.city){const r=rnd(5);for(let i=0;i<13;i++){const bw=w*.018+r()*w*.02,bh=h*(.05+r()*.13),bx=w*(.52+i*.034);s+=`<rect x="${bx}" y="${H-bh}" width="${bw}" height="${bh+4}" fill="${c.far}"/>`}s+=`<path d="M${w*.5} ${H}l${w*.006} ${-h*.2}l${w*.006} ${h*.2}Z M${w*.484} ${H-h*.17}h${w*.044}l${-w*.01} ${h*.018}h${-w*.024}Z" fill="${c.far}"/>`}
 if(kind==='bay'){s+=`<rect y="${H-h*.02}" width="${w}" height="${h*.12}" fill="${c.mid}"/><path d="M0 ${H-h*.02}Q${w*.3} ${H-h*.07} ${w*.55} ${H-h*.02}Z" fill="${c.far}"/>`}
 else s+=trees(w,H+h*.03,h*.16,c.far,20,seed+1)+`<rect y="${H+h*.01}" width="${w}" height="${h*.1}" fill="${c.far}"/>`+trees(w,H+h*.08,h*.24,c.mid,13,seed+2,[x-.13,x+.13])
 s+=`<path d="M0 ${H+h*.09}Q${w*.5} ${H+h*.03} ${w} ${H+h*.08}V${h}H0Z" fill="url(#${g}f)"/>`
 const gx=w*x,gy=H+h*.13
 s+=`<path d="M${gx-w*.2} ${h}Q${gx-w*.28} ${H+h*.3} ${gx-w*.02} ${gy+h*.03}L${gx+w*.1} ${gy+h*.03}Q${gx+w*.02} ${H+h*.3} ${gx+w*.34} ${h}Z" fill="${c.green}" opacity=".45"/>`
 s+=`<ellipse cx="${gx+w*.02}" cy="${gy+h*.012}" rx="${w*.17}" ry="${h*.034}" fill="${c.shade}" opacity=".5"/><ellipse cx="${gx+w*.02}" cy="${gy}" rx="${w*.165}" ry="${h*.032}" fill="${c.green}"/>`
 s+=`<path d="M${gx-w*.27} ${gy+h*.05}q${w*.05} ${-h*.03} ${w*.11} ${-h*.005}q${w*.02} ${h*.03} ${-w*.04} ${h*.035}q${-w*.07} ${h*.01} ${-w*.07} ${-h*.03}Z" fill="#eadfbe"/>`
 if(kind==='bay')s+=tree(w*.2,H+h*.13,h*.3,'#22463c')+Array.from({length:46},(_,i)=>{const r=rnd(i+3);r();const X=r()*w*(i%2?.36:1),Y=h*(.86+r()*.14);return `<path d="M${X} ${Y+h*.05}q${-3} ${-h*.05} ${-6} ${-h*.09}M${X+3} ${Y+h*.05}q2 ${-h*.05} 6 ${-h*.08}" stroke="${c.near}" stroke-width="1.6" fill="none"/>`}).join('')
 else s+=tree(w*.06,h*.98,h*.62,c.near)+tree(w*.17,h*.93,h*.44,c.near)+tree(w*.97,h*1.0,h*.66,c.near)+tree(w*.88,h*.9,h*.36,c.near)
 s+=`<path d="M${gx+w*.03} ${gy}V${gy-h*.17}" stroke="#fff" stroke-width="${Math.max(1.4,w*.005)}"/><path d="M${gx+w*.03} ${gy-h*.17}q${w*.035} ${h*.0} ${w*.07} ${h*.03}q${-w*.035} ${h*.01} ${-w*.07} ${h*.03}Z" fill="${o.flag??'#e23d2c'}"/>`
 if(kind==='fog')s+=`<rect y="${H-h*.06}" width="${w}" height="${h*.1}" fill="#eef1ec" opacity=".5"/>`
 return s}

const BAY = ['chambers-bay', 'white-horse', 'harbour-pointe', 'legion', 'home-course']
const LOOK = { 西雅图: ['clear', { city: 1, mt: 0.22 }], 东边: ['dusk', {}], 雪谷: ['fog', {}], 南边: ['clear', { mt: 0.62, pin: 0.4 }], 北边: ['clear', { mt: 0.35 }], 塔科马: ['clear', { mt: 0.5, pin: 0.68 }], 过海: ['fog', { pin: 0.5 }] }

/** 球场的风景图。同一个球场每次都一样。 */
export function scene(course, w = 390, h = 250) {
  const seed = [...(course?.id ?? 'golf')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7)
  const [kind, o] = BAY.includes(course?.id) ? ['bay', {}] : (LOOK[course?.area] ?? ['clear', {}])
  return `<svg class="gd-scene" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${draw(kind, w, h, seed, { flag: '#ffd440', ...o })}</svg>`
}

const svg = (inner, size = 26, box = 26) => `<svg viewBox="0 0 ${box} ${box}" width="${size}" height="${size}" aria-hidden="true">${inner}</svg>`
const SUN = '<circle cx="13" cy="13" r="5.5" fill="#ffd440"/><g stroke="#ffd440" stroke-width="2" stroke-linecap="round"><path d="M13 2v3M13 21v3M2 13h3M21 13h3M5.2 5.2l2 2M18.8 18.8l2 2M20.8 5.2l-2 2M7.2 18.8l-2 2"/></g>'
const CLOUD = '<path d="M7 17a4.4 4.4 0 0 1 .6-8.7A6 6 0 0 1 19 9.6 3.9 3.9 0 0 1 19 17Z" fill="#c8dbd4"/>'
const SKY = {
  sun: SUN,
  part: '<circle cx="17.5" cy="8.5" r="4.5" fill="#ffd440"/>' + CLOUD,
  cloud: CLOUD,
  fog: CLOUD + '<path d="M6 20.5h14M9 23.5h9" stroke="#8fb0a4" stroke-width="1.8" stroke-linecap="round"/>',
  rain: CLOUD + '<path d="M9 20l-1 3M14 20l-1 3M19 20l-1 3" stroke="#6fb7e0" stroke-width="2" stroke-linecap="round"/>',
  snow: CLOUD + '<g fill="#fff"><circle cx="8.5" cy="21" r="1.4"/><circle cx="13.5" cy="23" r="1.4"/><circle cx="18.5" cy="21" r="1.4"/></g>',
}
export const skyIcon = (kind, size = 26) => svg(SKY[kind] ?? CLOUD, size)
const line = (d, extra = '') => svg(`<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/>${extra}</g>`, 22, 24)
export const icons = {
  back: line('M14.5 5.5 8 12l6.5 6.5'),
  search: line('M15.5 15.5 20 20', '<circle cx="10.5" cy="10.5" r="6"/>'),
  check: line('M5 12.5 10 17.5 19 7'),
  close: line('M6 6l12 12M18 6 6 18'),
  plus: line('M12 5v14M5 12h14'),
  minus: line('M5 12h14'),
  star: line('M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.6l-4.8 2.5.9-5.4L4.2 9.9l5.4-.8Z'),
  starOn: svg('<path fill="#ff6b4a" stroke="#ff6b4a" stroke-width="2.2" stroke-linejoin="round" d="M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.6l-4.8 2.5.9-5.4L4.2 9.9l5.4-.8Z"/>', 22, 24),
  whole: line('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'),
  bird: svg('<path fill="currentColor" d="M3 13c3 .3 5-.6 6.5-2.5C11 8 13 6.5 15.5 6.5c2 0 3.3 1 3.700 2.5l2.3.8-2.2 1.2c-.3 4-3.3 7-7.8 7-3.700 0-6.700-1.8-8.5-5Z"/>', 18, 24),
}
export const flag = (n) => `<svg viewBox="0 0 34 44" width="34" height="44" aria-hidden="true"><ellipse cx="6" cy="41" rx="6" ry="2.4" fill="#0007"/><path d="M6 41V6" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M6 5h27l-6 9 6 9H6Z" fill="#ffd440"/><text x="${n > 9 ? 16 : 17}" y="19.2" text-anchor="middle" font-size="14" font-weight="800" fill="#2a2300">${n}</text></svg>`

// 每个区域一枚徽章：底色、图案，外圈是打了几成。没集齐时是灰的。
const PATCH = {
  西雅图: ['#2f7fa3', '<path d="M31 45 32 25l1 20Z M24 24h16l-4 4h-8Z M29 21h6l-1-3h-4Z M31.5 12h1v6h-1Z" fill="#fff"/><path d="M17 46h30v3H17Z" fill="#ffffff88"/>'],
  东边: ['#7a5aa6', '<path d="M15 38h34v3H15Z" fill="#fff"/><path d="M24 24v20M40 24v20M15 37Q20 36 24 25 32 41 40 25 44 36 49 37" fill="none" stroke="#fff" stroke-width="2"/>'],
  雪谷: ['#3d8f83', '<path d="M14 45 27 21l7 12 4-6 12 18Z" fill="#fff"/><path d="M27 21l4.5 7.7-3 2-2.5-2-3 1.5Z" fill="#3d8f83" opacity=".45"/>'],
  南边: ['#c2603c', '<path d="M12 45Q24 34 28 23q4-4 8 0 4 11 16 22Z" fill="#fff"/><path d="M27 26l3 5 2-3 3 4 2-5q-1-4-5-5-4 0-5 4Z" fill="#c2603c" opacity=".4"/>'],
  北边: ['#4c8a3f', '<path d="M32 15 24 27h4l-6 9h5l-6 9h22l-6-9h5l-6-9h4Z" fill="#fff"/><path d="M30.5 45h3v5h-3Z" fill="#fff"/>'],
  塔科马: ['#a88d2f', '<path d="M12 44q8-9 17-4 8-10 23 1v5H12Z" fill="#fff"/><path d="M34 37V18l10 4-10 4" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>'],
  过海: ['#2b5fa8', '<path d="M14 36h36l-5 8H19Z M20 29h24v5H20Z M28 22h9v5h-9Z" fill="#fff"/><path d="M13 48q4-3 8 0t8 0 8 0 8 0 6-1" fill="none" stroke="#ffffff99" stroke-width="2"/>'],
  全部: ['#e0a800', '<path d="M22 17h20v8q0 11-10 13-10-2-10-13Z" fill="#fff"/><path d="M22 20h-5q0 9 7 10M42 20h5q0 9-7 10" fill="none" stroke="#fff" stroke-width="2.5"/><path d="M30.5 37h3v6h-3Z M24 43h16v4H24Z" fill="#fff"/>'],
}
export function badge(area, done, total) {
  const [color, inner] = PATCH[area]
  const full = done >= total
  const r = 29
  const round = 2 * Math.PI * r
  return `<svg class="gd-patch${full ? ' full' : ''}" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true"><circle cx="32" cy="32" r="25" fill="${full ? color : '#1f463d'}"/><g${full ? '' : ' opacity=".42"'}>${inner}</g><circle cx="32" cy="32" r="${r}" fill="none" stroke="#ffffff1f" stroke-width="4"/>${done ? `<circle cx="32" cy="32" r="${r}" fill="none" stroke="#ffd440" stroke-width="4" stroke-linecap="${full ? 'butt' : 'round'}" stroke-dasharray="${((round * done) / total).toFixed(1)} ${round.toFixed(1)}" transform="rotate(-90 32 32)"/>` : ''}</svg>`
}
