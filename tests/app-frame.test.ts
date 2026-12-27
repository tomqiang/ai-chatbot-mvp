import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { APPS } from '../shared/apps'

const root = path.resolve(__dirname, '..')
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

test('每个 app 的按钮颜色放深色字看得清，放在深色页面上也看得清', () => {
  for (const app of APPS) {
    assert.match(app.tint, /^#[0-9a-f]{6}$/, app.id)
    assert.ok(contrast(app.tint, '#07100e') >= 7, `${app.id} ${app.tint}`)
  }
})

test('每个 app 都用统一外框，整屏的游戏至少有返回按钮', () => {
  const own = new Set(['cottage'])
  for (const app of APPS) {
    const dir = path.join(root, 'app', app.href)
    if (!existsSync(dir)) {
      // 三个纯 HTML 的游戏
      const html = readFileSync(path.join(root, 'public/games', app.id, 'index.html'), 'utf8')
      const menu = app.id === 'ashlight' ? readFileSync(path.join(root, 'public/games/ashlight/js/ui.js'), 'utf8') : ''
      assert.ok(html.includes('/games/home.js') || menu.includes('回应用中心'), app.id)
      continue
    }
    if (own.has(app.id)) continue
    // 一个 app 里外框分两种的（健身记录和运动教练），外框在 (log)、coach 这样的子目录里
    const dirs = [dir, ...readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() && e.name.startsWith('(') ? [path.join(dir, e.name)] : []))]
    const code = dirs.flatMap((d) => ['layout.tsx', 'page.tsx'].map((f) => path.join(d, f))).filter(existsSync).map((f) => readFileSync(f, 'utf8')).join('\n')
    assert.ok(code.includes(`<AppFrame appId="${app.id}"`), app.id)
  }
})

test('确认都用同一个弹窗，不再用浏览器自带的', () => {
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []))
  const bad = ['app', 'features', 'shared'].flatMap((d) => walk(path.join(root, d))).filter((f) => f !== path.join(root, 'shared', 'ui', 'ask.ts') && /(?<![\w.])(window\.)?confirm\(/.test(readFileSync(f, 'utf8')))
  assert.deepEqual(bad, [])
})
