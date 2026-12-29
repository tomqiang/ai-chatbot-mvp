// 打开一份备份，看里面有什么，或者写回数据库。用法见 docs/backup.md。
//   npx tsx scripts/restore-backup.ts <备份文件> --key <放私钥的文件> [--only <键的开头>] [--write] [--overwrite]
// 不加 --write 只看不写。写到环境变量 REDIS_URL 指的那个数据库。
import { readFileSync } from 'node:fs'
import { createClient } from 'redis'
import { decrypt } from '../features/backup/age'
import { restore, unpack } from '../features/backup/dump'
import { readPrivate } from '../features/backup/key'

async function main() {
  const args = process.argv.slice(2)
  const take = (name: string) => {
    const i = args.indexOf(name)
    return i < 0 ? undefined : args.splice(i, 2)[1]
  }
  const flag = (name: string) => {
    const i = args.indexOf(name)
    return i >= 0 && !!args.splice(i, 1)
  }
  const keyFile = take('--key')
  const only = take('--only')
  const write = flag('--write')
  const overwrite = flag('--overwrite')
  if (args.length !== 1 || !keyFile) throw new Error('用法：npx tsx scripts/restore-backup.ts <备份文件> --key <放私钥的文件> [--only <键的开头>] [--write] [--overwrite]')

  const secret = readFileSync(keyFile, 'utf8').split('\n').map(readPrivate).find(Boolean)
  if (!secret) throw new Error('那个文件里没有 AGE-SECRET-KEY-1 开头的钥匙，或者抄错了。')
  const { at, lines } = await unpack(decrypt(readFileSync(args[0]), secret))
  const chosen = only ? lines.filter((l) => l[1].startsWith(only)) : lines

  const groups = new Map<string, Set<string>>()
  for (const [, key] of chosen) {
    const name = key.split(':')[0]
    groups.set(name, (groups.get(name) ?? new Set()).add(key))
  }
  console.log(`备份时间 ${at}`)
  for (const [name, keys] of [...groups].sort()) console.log(`  ${name.padEnd(12)} ${keys.size} 项`)
  if (!write) return console.log('只看了看，什么都没写。要写回去加 --write。')

  const url = process.env.REDIS_URL
  if (!url) throw new Error('先设好 REDIS_URL。')
  const client = createClient({ url })
  client.on('error', () => {})
  await client.connect()
  try {
    const n = await restore({ call: (a) => client.sendCommand(a) }, chosen, overwrite)
    console.log(overwrite ? `${n} 项都换成了备份里的样子。` : `${n} 项看过了，缺的已经补上，原来有的没动。`)
  } finally {
    await client.quit()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
