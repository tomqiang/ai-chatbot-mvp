import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { LibraryError } from './library'

// Same sign-in check as the other apps, plus this library's own messages.
export function withLibrary(handler: (user: string) => Promise<Response>): Promise<Response> {
  return withUser(async (user) => {
    try {
      return await handler(user)
    } catch (error) {
      if (error instanceof LibraryError) return NextResponse.json({ error: error.message }, { status: 400 })
      if (error instanceof Error && error.message.startsWith('Vercel Blob')) {
        console.error('Blender store error:', error)
        return NextResponse.json({ error: '文件存储现在用不了：' + error.message.slice(0, 200) }, { status: 502 })
      }
      throw error
    }
  })
}
