// 游戏画面整屏都是画布，没有网站的顶栏。这里在左边放一个小小的返回按钮：
// 点一下展开成「回应用中心」，再点一次才走，免得玩的时候误碰。
//   <script src="/games/home.js" defer></script>
(() => {
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:0;top:26%;z-index:2147482000'
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>
button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:8px;height:44px;padding:0 10px 0 calc(8px + env(safe-area-inset-left));border-radius:0 22px 22px 0;background:rgba(10,12,20,.42);color:#fff;font:600 15px/1 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;cursor:pointer;opacity:.6;touch-action:manipulation;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}
button.on{opacity:1;background:rgba(10,12,20,.86);padding-right:16px}
button:hover{opacity:1}
button:focus-visible{outline:2px solid #fff;outline-offset:2px;opacity:1}
svg{width:16px;height:16px;flex:none}
span{display:none}
.on span{display:inline}
</style><button type="button" aria-label="回应用中心"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg><span>回应用中心</span></button>`
  const button = root.querySelector('button')
  let timer = 0
  const shut = () => {
    clearTimeout(timer)
    button.classList.remove('on')
  }
  button.addEventListener('click', () => {
    if (button.classList.contains('on')) return location.assign('/')
    button.classList.add('on')
    timer = setTimeout(shut, 4000)
    // 键盘还给游戏
    document.getElementById('canvas')?.focus()
  })
  // 游戏在 window 上听键盘和手指，这里的操作不传过去
  for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'keydown', 'keyup']) host.addEventListener(type, (e) => e.stopPropagation())
  document.body.appendChild(host)
})()
