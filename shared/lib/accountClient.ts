// This is the account that rendered the page. Don't switch a mounted
// editor or an in-flight save to a new identity after another tab signs in.
export function pageOwner(): string {
  const owner = document.documentElement.dataset.account
  if (!owner) throw new Error('请重新登录。')
  return owner
}

export function accountKey(key: string): string {
  return key + ':' + pageOwner()
}

export async function accountFetch(path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers)
  headers.set('x-page-owner', pageOwner())
  const result = await fetch(path, { ...init, headers, cache: 'no-store' })
  if (result.status === 401) {
    window.location.replace('/login?callbackUrl=' + encodeURIComponent(location.pathname + location.search))
    throw new Error('账号已切换，请重新登录。')
  }
  return result
}
