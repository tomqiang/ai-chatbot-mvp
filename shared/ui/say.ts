// 全站同一句「轻轻说一声」：复制好了、撤销了这类一两秒的话，不用浏览器自带的弹窗。
//   say('已复制')
//   say('清空了', { undo: () => setPlans(old) })   能反悔的，多停一会儿，带「撤销」
// 要人处理的错误别用它，那种要留在页面上（shared/ui/States.tsx 的 Trouble）。
// 外观在 app/globals.css 的 .say。

let box: HTMLElement | undefined
let timer: ReturnType<typeof setTimeout> | undefined

export function say(text: string, { ms, undo }: { ms?: number; undo?: () => void } = {}) {
  if (!box?.isConnected) {
    box = document.createElement('div')
    box.className = 'say'
    box.setAttribute('role', 'status')
  }
  const el = box
  // 弹窗开着时放进弹窗里：外面的东西被它盖住，也点不到
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
  if (el.parentElement !== host) host.append(el)
  clearTimeout(timer)
  const hide = () => {
    clearTimeout(timer)
    delete el.dataset.on
    // 藏起来以后「撤销」不能再被 Tab 走到
    el.querySelector('button')?.remove()
  }
  // 先有空的 status，再放字，读屏才会念
  requestAnimationFrame(() => {
    el.textContent = text
    if (undo) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = '撤销'
      button.addEventListener('click', () => {
        hide()
        undo()
      })
      el.append(button)
    }
    el.dataset.on = ''
  })
  timer = setTimeout(hide, ms ?? (undo ? 7000 : 1800))
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    say('已复制')
  } catch {
    say('没复制成，请长按文字自己选', { ms: 3000 })
  }
}
