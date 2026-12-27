import RedisCommandsQueue from '@redis/client/dist/lib/client/commands-queue'
import { laDate } from './laDate'

// 数全站一共用了多少次数据库命令，给应用总览看走势用。
//
// 数据库自己的用量接口不对「从 Vercel 开的账号」开放，所以在我们这边数。
// 每个 Redis 客户端发命令都要经过同一个队列，在那里数就不会漏掉哪个 app。
//
// 数得准又不能自己把额度用掉，所以是抽样：每条命令有 1/25 的机会记一次，记的时候加 26
// （25 条加上记账这一条）。长期平均下来是准的，自己只占百分之四；服务器随时被收走也不会
// 系统性少算，因为没有攒在内存里等着写的数。一天次数少的时候会有些上下浮动。
//
// Redis：overview:res:db:{YYYY-MM}  哈希，字段 = 洛杉矶日期，值 = 当天大约多少次

export const SAMPLE = 25
export const dbKey = (month: string) => `overview:res:db:${month}`

type Queue = Pick<RedisCommandsQueue, 'addCommand'>
type Args = Parameters<RedisCommandsQueue['addCommand']>[0]
type Options = Parameters<RedisCommandsQueue['addCommand']>[1]

// 这些不计费（Upstash 的计费说明里列的）。
const FREE = new Set(['AUTH', 'HELLO', 'RESET', 'PING', 'SELECT', 'QUIT', 'INFO', 'CONFIG', 'COMMAND'])

// 一条命令算几次：脚本算一次，加上里面每个 redis.call；有的分支不会走到，所以是上限。
export function weightOf(args: Args): number {
  const name = String(args[0]).toUpperCase()
  if (FREE.has(name)) return 0
  if (name === 'EVAL' || name === 'EVAL_RO') return 1 + (String(args[1]).match(/redis\.p?call/g)?.length ?? 0)
  return 1
}

// 这一批命令要记多少：大多数时候是 0。
export function draw(weight: number, random: () => number): number {
  if (weight <= 0) return 0
  const whole = Math.floor(weight / SAMPLE)
  const hits = whole + (random() < (weight % SAMPLE) / SAMPLE ? 1 : 0)
  return hits > 0 ? hits * SAMPLE + 1 : 0
}

const INSTALLED = Symbol.for('bubuqishi.dbMeter')

// 装到队列上。拆成函数是为了测试能单独装、单独拆。
export function installMeter(proto: Queue, random: () => number = Math.random, now: () => Date = () => new Date()): () => void {
  const marked = proto as Queue & { [INSTALLED]?: true }
  if (marked[INSTALLED]) return () => {}
  const original = proto.addCommand
  // 事务里的命令和连接刚建立时的命令后面不能插别的，先记着，等能插的时候一起算。
  const owed = new WeakMap<object, number>()

  const note = (queue: Queue, weight: number) => {
    const amount = draw(weight, random)
    if (!amount) return
    const date = laDate(now())
    original
      .call(queue, ['HINCRBY', dbKey(date.slice(0, 7)), date, String(amount)])
      .catch(() => {}) // 记不上就少记一笔，不能影响原来的命令
  }

  proto.addCommand = function <T>(this: Queue, args: Args, options?: Options): Promise<T> {
    const weight = weightOf(args)
    const waiting = owed.get(this) ?? 0
    if (options?.asap || options?.chainId) {
      const sent = original.call(this, args, options) as Promise<T>
      if (options.chainId && String(args[0]).toUpperCase() === 'EXEC') {
        owed.delete(this)
        note(this, waiting + weight)
      } else owed.set(this, waiting + weight)
      return sent
    }
    // 先记再发：有的连接发完阻塞命令就关了，记在后面会丢。
    if (waiting) owed.delete(this)
    note(this, waiting + weight)
    return original.call(this, args, options) as Promise<T>
  } as Queue['addCommand']
  marked[INSTALLED] = true

  return () => {
    proto.addCommand = original
    delete marked[INSTALLED]
  }
}

// 只数正式构建的。本地开发和测试不该多出随机的写入。
// 不看 VERCEL 这个变量：项目设置里关掉「系统环境变量」它就没了，计数会悄悄停掉。
if (process.env.NODE_ENV === 'production') installMeter(RedisCommandsQueue.prototype)
