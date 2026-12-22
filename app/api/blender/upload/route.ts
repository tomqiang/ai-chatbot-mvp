import { NextResponse } from 'next/server'
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { withLibrary } from '@/features/blender/lib/api'
import { LibraryError } from '@/features/blender/lib/library'
import { FILE_TYPE, allowUpload } from '@/features/blender/lib/store'

export const dynamic = 'force-dynamic'

// Gives the browser permission to send one reserved file straight to the store.
// The page itself reports when the upload is done, so no callback is set.
export async function POST(request: Request) {
  return withLibrary(async (user) => {
    const body = (await request.json().catch(() => null)) as HandleUploadBody | null
    if (body?.type !== 'blob.generate-client-token') throw new LibraryError('上传请求不对。')
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, uploadId) => ({
        ...(await allowUpload(user, uploadId ?? '', pathname)),
        allowedContentTypes: [FILE_TYPE],
        addRandomSuffix: false,
        allowOverwrite: true, // a retry sends the same file again
      }),
    })
    return NextResponse.json(result)
  })
}
