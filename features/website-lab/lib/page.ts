// 实验室里这一页的内容，和它变成的网页。预览、「看代码」和下载用的是同一份 HTML。
export const PALETTES = {
  sea: { name: '海边', ink: '#12474e', bg: '#e7f3f1', pop: '#1f7a83' },
  berry: { name: '莓果', ink: '#64213f', bg: '#fbeef3', pop: '#b0336b' },
  violet: { name: '紫藤', ink: '#432a72', bg: '#f0ecfb', pop: '#6540a0' },
  sun: { name: '晒太阳', ink: '#5a3405', bg: '#fff4dc', pop: '#a85a00' },
  forest: { name: '树林', ink: '#1f3d26', bg: '#edf4e8', pop: '#3b7046' },
  night: { name: '晚上', ink: '#f2f0ff', bg: '#171a2b', pop: '#ffc870' },
} as const
export const FONTS = {
  round: { name: '圆润', css: "'PingFang SC', 'Microsoft YaHei', sans-serif" },
  book: { name: '像书', css: "'Songti SC', 'SimSun', Georgia, serif" },
} as const

export interface Page {
  name: string
  headline: string
  intro: string
  button: string
  palette: keyof typeof PALETTES
  font: keyof typeof FONTS
  center: boolean
  round: number // 按钮的圆角，0 到 32
}

export const START: Page = {
  name: '一二的小角落',
  headline: '小小的念头，漂亮的开始。',
  intro: '放我喜欢的东西、我做的东西，还有所有让我好奇的东西。',
  button: '认识一下',
  palette: 'sea',
  font: 'round',
  center: false,
  round: 20,
}
export const LIMITS = { name: 30, headline: 60, intro: 240, button: 12 } as const

export function parsePage(v: unknown): Page | null {
  const p = v as Partial<Page> | null
  if (!p || typeof p !== 'object') return null
  const text = (k: keyof typeof LIMITS) => (typeof p[k] === 'string' ? (p[k] as string).slice(0, LIMITS[k]) : START[k])
  return {
    name: text('name'),
    headline: text('headline'),
    intro: text('intro'),
    button: text('button'),
    palette: p.palette && Object.hasOwn(PALETTES, p.palette) ? p.palette : START.palette,
    font: p.font && Object.hasOwn(FONTS, p.font) ? p.font : START.font,
    center: p.center === true,
    round: typeof p.round === 'number' && p.round >= 0 && p.round <= 32 ? Math.round(p.round) : START.round,
  }
}

// 打进去的字只当字，不会变成标签。换行也收掉，这样每样东西固定在一行。
export function escapeHtml(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function toHtml(page: Page): string {
  const c = PALETTES[page.palette]
  const e = escapeHtml
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(page.name)}</title>
<style>
  body {
    margin: 0;
    background: ${c.bg};
    color: ${c.ink};
    font-family: ${FONTS[page.font].css};
    text-align: ${page.center ? 'center' : 'left'};
  }
  nav, main, footer {
    max-width: 720px;
    margin: 0 auto;
    padding: 24px;
  }
  nav {
    font-weight: bold;
  }
  h1 {
    font-size: clamp(32px, 9vw, 60px);
    line-height: 1.2;
    margin: 40px 0 20px;
  }
  p {
    font-size: 18px;
    line-height: 1.8;
  }
  .button {
    display: inline-block;
    margin-top: 16px;
    padding: 14px 28px;
    border-radius: ${page.round}px;
    background: ${c.pop};
    color: ${c.bg};
    text-decoration: none;
  }
</style>
</head>
<body>
  <nav>${e(page.name)}</nav>
  <main>
    <h1>${e(page.headline)}</h1>
    <p>${e(page.intro)}</p>
    <a class="button" href="#hello">${e(page.button)}</a>
  </main>
  <footer id="hello">今天刚开张。</footer>
</body>
</html>
`
}

// ---------- 撤销和重做 ----------

export interface History {
  past: Page[]
  now: Page
  next: Page[]
}
const KEEP = 60

/** same：和上一步是同一处（连着打字），合成一步，不然撤销要一个字一个字退。 */
export function push(h: History, page: Page, same = false): History {
  return { past: same && h.past.length ? h.past : [...h.past, h.now].slice(-KEEP), now: page, next: [] }
}
export function undo(h: History): History {
  const last = h.past.at(-1)
  return last ? { past: h.past.slice(0, -1), now: last, next: [h.now, ...h.next] } : h
}
export function redo(h: History): History {
  const [first, ...rest] = h.next
  return first ? { past: [...h.past, h.now], now: first, next: rest } : h
}

// ---------- 一步一步试 ----------

export interface Seen {
  phone: boolean
  code: boolean
}
export interface Step {
  title: string
  why: string
  done: (page: Page, seen: Seen) => boolean
}
export const STEPS: Step[] = [
  { title: '把标题改成自己的话', why: '标题在代码里叫 h1，一页只有一个，是最先被看到的。', done: (p) => p.headline.trim() !== '' && p.headline !== START.headline },
  {
    title: '标题压到 12 个字以内',
    why: '短的更好记，手机上也不会挤成四行。',
    done: (p) => p.headline !== START.headline && p.headline.trim() !== '' && [...p.headline.trim()].length <= 12,
  },
  { title: '换一组颜色', why: '底色、字和按钮是配好的一组。字和底色要差得够多才看得清。', done: (p) => p.palette !== START.palette },
  { title: '把排版换成居中', why: '同样的字，靠左像文章，居中像海报。', done: (p) => p.center },
  { title: '切到手机上看看', why: '很多人用手机看网页，小屏幕上好读，大屏幕上一般也好读。', done: (_, seen) => seen.phone },
  { title: '打开「看代码」', why: '你改的每样东西都是里面的一行字，刚改过的那行会亮。', done: (_, seen) => seen.code },
]

/** 两份代码里不一样的是第几行，给「看代码」标亮。行数一样时才比得准。 */
export function changedLines(before: string, after: string): number[] {
  const a = before.split('\n')
  const b = after.split('\n')
  if (a.length !== b.length) return []
  return b.flatMap((line, i) => (line === a[i] ? [] : [i]))
}
