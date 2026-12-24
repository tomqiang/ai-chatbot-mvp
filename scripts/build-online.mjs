// 把 shared/online 里浏览器那几份编译成普通 JS，给 public/games 下的游戏（Godot、纯 HTML）用。
// 改了 shared/online/{peer,link,lobby}.ts 以后跑一遍：node scripts/build-online.mjs
// tests/online-build.test.ts 会检查有没有忘。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const FILES = ['peer', 'link', 'lobby'].filter((f) => existsSync(path.join(root, `shared/online/${f}.ts`)))

export function compile(name) {
  const source = readFileSync(path.join(root, `shared/online/${name}.ts`), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, removeComments: true, useDefineForClassFields: false },
  })
  const code = outputText.replace(/(from\s+['"])(\.\/[\w-]+)(['"])/g, '$1$2.js$3')
  return `// 自动生成：node scripts/build-online.mjs（源码在 shared/online/${name}.ts）\n${code}`
}

export const target = (name) => path.join(root, `public/games/online/${name}.js`)

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(path.join(root, 'public/games/online'), { recursive: true })
  for (const name of FILES) writeFileSync(target(name), compile(name))
  console.log('public/games/online:', FILES.join(', '))
}
