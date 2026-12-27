'use client'

import { useEffect } from 'react'
import { Plain } from '@/shared/ui/Plain'

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error('页面出错:', error), [error])
  // 发了新版本以后，还开着的旧页面会找不到旧文件，重新读一遍就好
  const stale = /ChunkLoadError|Loading chunk|dynamically imported module/i.test(error.name + error.message)
  return (
    <Plain
      title={stale ? '网站刚更新过' : '这一页没打开'}
      action={
        <>
          <button type="button" onClick={() => (stale ? location.reload() : reset())}>
            {stale ? '重新打开' : '再试一次'}
          </button>
          {/* 整页跳转，不带着出错的状态 */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/">回应用中心</a>
        </>
      }
    >
      {stale ? '重新打开一次就是新的了，写到一半的草稿还在。' : '已经存好的东西不受影响。再试一次还不行的话，过一会儿再来。'}
    </Plain>
  )
}
