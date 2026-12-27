// 发一次「写下一章」。断线时不急着说失败：服务器多半还在写，隔几秒带着同一个章数再问，
// 写好了就拿回来，不会多写一章（见 repeat.ts）。
export interface NewChapter {
  day: number
  title?: string
  storyText: string
  summary?: string
  suggestions?: string[]
  updatedAt?: string
}

interface Options {
  send: () => Promise<Response>
  onLost: () => void // 断线了，页面改个说法
  onBehind: () => Promise<unknown> // 别处已经往下写了，先刷新
  wait?: (ms: number) => Promise<void>
  now?: () => number
}

const LOST_LIMIT = 4
const BUSY_LIMIT_MS = 90_000 // 服务器最多写 60 秒，锁 75 秒后自己放开
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

export async function writeChapter({ send, onLost, onBehind, wait = pause, now = Date.now }: Options): Promise<NewChapter> {
  let lost = 0
  let since = 0
  for (;;) {
    let status = 0
    let data: any = null
    try {
      const response = await send()
      status = response.status
      const text = await response.text()
      try {
        data = JSON.parse(text)
      } catch {
        // 平台超时会回一整页 HTML，不是 JSON
      }
      if (response.ok && data?.storyText) return data as NewChapter
    } catch (error) {
      if (!(error instanceof TypeError)) throw error // 换了账号之类，不是断线
      if (++lost >= LOST_LIMIT) throw new Error('连接断了。连上网后再点一次就行，上次要是写好了会直接拿回来，不会多写一章。')
      since ||= now()
      onLost()
      await wait(3000)
      continue
    }
    if (status === 409 && data?.busy && lost > 0 && now() - since < BUSY_LIMIT_MS) {
      await wait(5000)
      continue
    }
    if (status === 409 && data?.behind) await onBehind()
    const said = typeof data?.error === 'string' && data.error ? data.error : `故事没生成出来（${status}）。`
    throw new Error(data?.behind ? said : said + '你写的那句话还在上面，可以直接再试。')
  }
}
