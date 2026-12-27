// 打开「找 app」。全站都能用：首页的搜索框、每个 app 的「更多」、键盘 Ctrl/⌘ + K。
export const OPEN_APPS = 'open-apps'

export function openApps() {
  window.dispatchEvent(new Event(OPEN_APPS))
}
