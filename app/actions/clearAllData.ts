'use server'

import { timingSafeEqual } from 'crypto'
import { clearAllData as performClear } from '@/app/lib/admin/clearAllData'
import { isStorySignedIn, SIGN_IN_REQUIRED_MESSAGE } from '@/features/website-lab/auth/server'

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

// Server actions are public HTTP endpoints: anyone who can load the app can
// call them, not only the Settings drawer. So the caller has to prove they
// know ADMIN_CLEAR_SECRET, the same secret the /api/admin/clear-all route asks
// for. Before this check the action only looked at whether the secret was
// configured, and then cleared data for any caller.
export async function clearAllDataAction(confirmText: string, adminSecret?: string) {
  // Validate confirmText
  if (confirmText !== 'DELETE') {
    return {
      ok: false,
      deleted: 0,
      tookMs: 0,
      error: 'Invalid confirmation text',
    }
  }

  const expectedSecret = process.env.ADMIN_CLEAR_SECRET
  if (!expectedSecret) {
    // In development, allow without a secret if none is set
    if (process.env.NODE_ENV !== 'development') {
      return {
        ok: false,
        deleted: 0,
        tookMs: 0,
        error: 'Admin clear secret not configured',
      }
    }
  } else if (typeof adminSecret !== 'string' || !secretsMatch(adminSecret, expectedSecret)) {
    return {
      ok: false,
      deleted: 0,
      tookMs: 0,
      error: 'Invalid admin clear secret',
    }
  }

  // Same Google sign-in as the rest of the story app
  if (!(await isStorySignedIn())) {
    return { ok: false, deleted: 0, tookMs: 0, error: SIGN_IN_REQUIRED_MESSAGE }
  }

  // Perform the clear operation
  return await performClear()
}
