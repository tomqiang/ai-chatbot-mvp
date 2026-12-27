// 独立网页不挂载 RecentAppsTracker。包括书签、刷新和站内跳转，每页只计一次。
(() => {
  const appId = document.currentScript?.dataset.app
  if (!appId || location.protocol === 'file:') return
  fetch('/api/overview/open', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appId }),
    keepalive: true,
    cache: 'no-store',
  }).catch(() => {}) // 统计不可用也能玩
})()
