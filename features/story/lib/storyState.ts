// Re-export types and async functions from KV storage
export type { StoryState, StoryEntry, StoryMeta } from './kvStorage'
export {
  getActiveStoryId,
  setActiveStoryId,
  listStories,
  getStoryMeta,
  renameStory,
  createStory,
  loadStoryState,
  saveStoryState,
  loadStoryEntries,
  saveStoryEntry,
  saveChapter,
  updateStoryEntry,
  getStoryEntryByDay,
  withStoryLock,
  StoryBusyError,
} from './kvStorage'
