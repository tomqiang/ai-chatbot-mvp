import type { MomentEdit } from './photo'

export type MomentDraft = MomentEdit & { date: string }

const MAX = 1200

export function isMomentDraft(v: unknown): v is MomentDraft {
  const d = v as MomentDraft
  return !!d && typeof d === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(d.date) && typeof d.moment === 'string' && typeof d.previous === 'string'
}

// 草稿留在手机上的这段时间，那天的随记可能在别处变过（换了设备，或者球场日记加了一句）。
// 直接拿旧草稿去存会被拦下；这里把两边合起来，谁写的都不丢，让人看一眼再存。
export function mergeMomentDraft(draft: MomentDraft, now: { moment: string; photoId?: string }): { draft: MomentDraft; merged: boolean } {
  const photoMoved = (draft.previousPhoto ?? '') !== (now.photoId ?? '')
  if (draft.previous === now.moment && !photoMoved) return { draft, merged: false }
  let moment = draft.moment
  if (draft.previous !== now.moment && now.moment && !draft.moment.includes(now.moment)) {
    const added = draft.moment.startsWith(draft.previous) ? draft.moment.slice(draft.previous.length).trim() : draft.moment.trim()
    const both = added ? now.moment + '\n' + added : now.moment
    // 合起来超长就先保住自己写的
    if (both.length <= MAX) moment = both
  }
  return { draft: { ...draft, moment, previous: now.moment, previousPhoto: now.photoId }, merged: true }
}
