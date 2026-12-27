// 两份 Godot 导出共用。只调整画布的显示比例，输入仍由引擎按画布边界换算。
(() => {
  const canvas = document.getElementById('canvas')
  const mine = location.pathname.includes('/animal-gold-miners/')
  const portrait = window.matchMedia('(orientation: portrait) and (max-width: 900px)')
  const panel = document.createElement('aside')
  panel.setAttribute('aria-label', '显示设置')
  panel.style.cssText = 'position:fixed;z-index:100;bottom:calc(16px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);width:min(92%,380px);box-sizing:border-box;text-align:center;background:#171919ed;border:1px solid #ffffff35;padding:12px;border-radius:20px;color:white;font:15px/1.5 system-ui'
  const info = document.createElement('div')
  info.textContent = mine ? '横屏看全矿洞，双人可点左右两侧放钩。' : '需要键盘。建议横屏，方便看清地图。'
  panel.append(info)
  function button(text, action) {
    const el = document.createElement('button')
    el.textContent = text
    el.style.cssText = 'min-height:44px;margin:8px 3px 0;padding:0 14px;border-radius:14px;background:#ffcf78;color:#30210b;font:600 15px system-ui;border:0;cursor:pointer'
    el.onclick = () => {
      action()
      canvas.focus({ preventScroll: true })
    }
    panel.append(el)
    return el
  }
  let zoom = true
  const toggle = button('', () => {
    zoom = !zoom
    layout()
  })
  const full = button('横屏游玩', async () => {
    // iOS 等不支持方向锁的环境仍可手动旋转。
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
      await screen.orientation.lock('landscape')
    } catch {
      info.textContent = '请关闭系统方向锁，手动将设备横过来。'
    }
  })
  full.hidden = !document.fullscreenEnabled || !screen.orientation?.lock
  function layout() {
    panel.hidden = !portrait.matches
    toggle.textContent = zoom ? '显示完整画面' : '放大菜单'
    toggle.setAttribute('aria-pressed', String(zoom))
    canvas.style.transformOrigin = mine ? 'center' : 'top center'
    canvas.style.transform = portrait.matches && zoom ? 'scale(' + (mine ? 1.94 : 1.26) + ')' : ''
  }
  document.body.append(panel)
  portrait.addEventListener('change', layout)
  layout()
})()
