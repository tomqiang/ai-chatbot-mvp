// 要键盘的游戏：只有触屏的设备先问一声，再去下载十几 MB 的游戏。
//   <script src="/games/keys.js"></script>  放在引擎前面，然后 keysReady.then(() => engine.startGame(…))
// 接着键盘或鼠标的设备直接开始，不打扰。
window.keysReady = new Promise((go) => {
  const fine = window.matchMedia('(any-pointer: fine), (any-hover: hover)').matches
  let said = false
  try {
    said = sessionStorage.getItem('has-keys') === '1'
  } catch {}
  if (fine || said) return go()
  const box = document.createElement('div')
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', '这个游戏要键盘')
  box.style.cssText = 'position:fixed;inset:0;z-index:2147481000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;box-sizing:border-box;background:#12141d;color:#f4f5f7;text-align:center;font:16px/1.7 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif'
  box.innerHTML = '<h1 style="margin:0;font-size:26px">这个游戏要键盘</h1><p style="margin:0;max-width:26em;color:#c9ccd6">现在还不能用手指玩。iPad 接上键盘就行，或者用电脑打开。</p><div style="display:flex;flex-wrap:wrap;justify-content:center;gap:12px;margin-top:12px"></div>'
  const row = box.lastElementChild
  const make = (tag, text, main) => {
    const el = document.createElement(tag)
    el.textContent = text
    el.style.cssText = `display:inline-flex;align-items:center;min-height:48px;padding:0 24px;border:1px solid #ffffff30;border-radius:999px;background:${main ? '#f58fb3' : '#ffffff18'};color:${main ? '#250a14' : '#f4f5f7'};font:600 16px system-ui;text-decoration:none;cursor:pointer`
    row.append(el)
    return el
  }
  const start = () => {
    window.removeEventListener('keydown', start, true)
    try {
      sessionStorage.setItem('has-keys', '1')
    } catch {}
    box.remove()
    go()
  }
  make('button', '接好键盘了，开始', true).onclick = start
  make('a', '回应用中心', false).href = '/'
  window.addEventListener('keydown', start, true) // 按得出键就是有键盘
  document.body.append(box)
})
