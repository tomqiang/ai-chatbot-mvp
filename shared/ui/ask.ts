// 全站同一个「确定吗」：删除、放弃、重来之前都用它，不用浏览器自带的弹窗。
//   if (!(await ask('删掉这个目标？', { yes: '删掉', danger: true }))) return
// 不用 React，随便哪里都能调。外观在 app/globals.css 的 .ask。
//
// 注意：它要等人点，所以事件里的 preventDefault、currentTarget 要在 await 之前用完。

export interface AskOptions {
  yes?: string
  no?: string
  danger?: boolean // 删了找不回来的，按钮用红色，光标先停在「取消」上
}

let open = false

export function ask(question: string, { yes = '确定', no = '取消', danger = false }: AskOptions = {}): Promise<boolean> {
  if (open) return Promise.resolve(false)
  const box = document.createElement('dialog')
  // 很旧的浏览器没有 dialog，退回自带的弹窗
  if (typeof box.showModal !== 'function') return Promise.resolve(window.confirm(question))
  open = true
  const back = document.activeElement as HTMLElement | null
  box.className = 'ask'
  box.setAttribute('role', 'alertdialog')
  const text = document.createElement('p')
  text.id = 'ask-question'
  text.textContent = question
  box.setAttribute('aria-labelledby', text.id)
  const row = document.createElement('div')
  const make = (label: string, value: string, look: string) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.className = look
    b.addEventListener('click', () => box.close(value))
    row.append(b)
    return b
  }
  const cancel = make(no, '', '')
  const sure = make(yes, 'yes', danger ? 'danger' : 'go')
  box.append(text, row)
  // 主按钮跟着所在的 app 用同一个颜色
  const frame = document.querySelector('[data-app]')
  const tint = frame && getComputedStyle(frame).getPropertyValue('--app')
  if (tint) box.style.setProperty('--app', tint)
  document.body.append(box)
  return new Promise((done) => {
    let pressed = false
    box.addEventListener('pointerdown', (e) => (pressed = e.target === box))
    box.addEventListener('click', (e) => {
      e.stopPropagation()
      if (e.target === box && pressed) box.close('') // 点到外面
    })
    // 游戏在 window 上听键盘，别传过去
    box.addEventListener('keydown', (e) => e.stopPropagation())
    box.addEventListener('close', () => {
      open = false
      box.remove()
      if (back?.isConnected) back.focus({ preventScroll: true })
      done(box.returnValue === 'yes')
    })
    box.showModal()
    ;(danger ? cancel : sure).focus({ preventScroll: true })
  })
}
