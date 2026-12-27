// 留在这台设备上的东西：没写完的草稿、没发出去的记录。
// 读写都不会抛错：存储满了或被浏览器禁用，页面照常用，只是关掉就没了。
// 返回 false 就是没留住，要紧的内容可以据此告诉用户。

export function keep(key: string, value: unknown): boolean {
  try {
    if (value === undefined) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function kept<T>(key: string): T | undefined {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : undefined
  } catch {
    return undefined
  }
}
