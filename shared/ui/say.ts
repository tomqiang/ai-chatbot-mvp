// 全站同一句「轻轻说一声」：复制好了、撤销了这类一两秒的话，不用浏览器自带的弹窗。
//   say('已复制')
// 要人处理的错误别用它，那种要留在页面上（shared/ui/States.tsx 的 Trouble）。
// 外观在 app/globals.css 的 .say。

let box: HTMLElement | undefined
let timer: ReturnType<typeof setTimeout> | undefined

export function say(text: string, ms = 1800) {
  if (!box?.isConnected) {
    box = document.createElement('div')
    box.className = 'say'
    box.setAttribute('role', 'status')
    document.body.append(box)
  }
  const el = box
  clearTimeout(timer)
  // 先有空的 status，再放字，读屏才会念
  requestAnimationFrame(() => {
    el.textContent = text
    el.dataset.on = ''
  })
  timer = setTimeout(() => {
    delete el.dataset.on
  }, ms)
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    say('已复制')
  } catch {
    say('没复制成，请长按文字自己选', 3000)
  }
}
