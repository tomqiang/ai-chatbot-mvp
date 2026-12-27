// 赢了的局先留在这台设备上，服务器收下才划掉：断网时成绩不丢，下次打开或下一局再发。
export interface Score {
  difficulty: string
  layout: string
  left: number
  used: number
}

interface Shelf {
  read: () => Score[] | undefined
  write: (scores: Score[] | undefined) => unknown
}

const LIMIT = 30

export function scoreBox<Answer>(shelf: Shelf, post: (score: Score) => Promise<{ ok: boolean; status: number; json: () => Promise<Answer> }>) {
  // 内存里也留一份：浏览器不让存的时候，页面开着就还能补发
  let list: Score[] | undefined
  let line: Promise<unknown> = Promise.resolve()
  const all = () => {
    if (!list) {
      const saved = shelf.read()
      list = Array.isArray(saved) ? saved : []
    }
    return list
  }
  const put = (next: Score[]) => {
    list = next
    shelf.write(next.length ? next : undefined)
  }
  const run = async () => {
    let answer: Answer | null = null
    while (all().length) {
      const first = all()[0]
      const res = await post(first)
      // 400 是这条本身不对，再发也不会收
      if (!res.ok && res.status !== 400) throw new Error('没存上')
      if (res.ok) answer = await res.json()
      put(all().filter((s) => s !== first))
    }
    return answer
  }
  return {
    add(score: Score) {
      put([...all(), score].slice(-LIMIT))
    },
    // 一次只发一趟。返回最后一条的答复；没东西可发是 null。
    send(): Promise<Answer | null> {
      const next = line.then(run, run)
      line = next.catch(() => {})
      return next
    },
  }
}
