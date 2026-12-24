import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('public/games/online 里的 JS 和 shared/online 的源码一致', async () => {
  const build = await import('../scripts/build-online.mjs')
  for (const name of build.FILES as string[]) {
    assert.equal(readFileSync(build.target(name), 'utf8'), build.compile(name), `跑一遍 node scripts/build-online.mjs（${name}）`)
  }
})
