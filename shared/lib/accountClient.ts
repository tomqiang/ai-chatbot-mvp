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

/** 登录失效时不跳走，由调用的地方自己说。只给附带的一小块用，别的都用 accountFetch。 */
export async function quietFetch(path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers)
  headers.set('x-page-owner', pageOwner())
  return fetch(path, { ...init, headers, cache: 'no-store' })
}

export const loginPath = () => '/login?callbackUrl=' + encodeURIComponent(location.pathname + location.search)

export async function accountFetch(path: string, init?: RequestInit) {
  const result = await quietFetch(path, init)
  if (result.status === 401) {
    window.location.replace(loginPath())
    throw new Error('账号已切换，请重新登录。')
  }
  return result
}
