import type { FullPage, JSONContent, PageMeta } from './types'

export const draftChangeEvent = 'stillpage-drafts-changed'

export type BodyEdit = { content: JSONContent; plain: string; links: string[] }
export type Draft = { id: string; title: string; body: BodyEdit }

type DraftStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>
const memoryDrafts = new Map<string, { draft: Draft; fallback?: string }>()

export function createDraftJournal(accountId: string, pageId: string, storage?: DraftStorage) {
  const prefix = 'stillpage-draft:' + encodeURIComponent(accountId) + ':' + encodeURIComponent(pageId) + ':'
  function removeStored(key: string) {
    try { storage?.removeItem(key) } catch { /* The copy can be recovered again under the same id. */ }
  }
  return {
    ownsKey(key: string | null) { return key === null || key.startsWith(prefix) },
    inMemory(id: string) { return memoryDrafts.has(prefix + id) },
    write(draft: Draft, previousId = draft.id) {
      const key = prefix + draft.id
      const previous = prefix + previousId
      const fallback = memoryDrafts.get(previous)?.fallback ?? (previous === key ? undefined : previous)
      try {
        if (storage) {
          storage.setItem(key, JSON.stringify(draft))
          memoryDrafts.delete(previous)
          memoryDrafts.delete(key)
          if (fallback) removeStored(fallback)
          return true
        }
      } catch { /* Keep the latest draft in memory if storage is full or unavailable. */ }
      memoryDrafts.delete(previous)
      memoryDrafts.set(key, { draft, fallback })
      return false
    },
    remove(id: string) {
      const key = prefix + id
      const fallback = memoryDrafts.get(key)?.fallback
      memoryDrafts.delete(key)
      removeStored(key)
      if (fallback) removeStored(fallback)
    },
    list(): Draft[] {
      const drafts = new Map<string, Draft>()
      try {
        for (let index = 0; storage && index < storage.length; index++) {
          const key = storage.key(index)
          if (!key?.startsWith(prefix)) continue
          try {
            const draft = JSON.parse(storage.getItem(key) ?? 'null') as Draft | null
            if (draft && prefix + draft.id === key && typeof draft.title === 'string' &&
                draft.body?.content?.type === 'doc' && typeof draft.body.plain === 'string' &&
                Array.isArray(draft.body.links)) drafts.set(key, draft)
          } catch { /* Skip a malformed storage entry. */ }
        }
      } catch { /* A blocked storage read can still use drafts in memory. */ }
      for (const [key, { draft, fallback }] of memoryDrafts) {
        if (!key.startsWith(prefix)) continue
        if (fallback) drafts.delete(fallback)
        drafts.set(key, draft)
      }
      return [...drafts.values()]
    },
  }
}

export function bodyConflictAction(base: string, remote: JSONContent, local: JSONContent) {
  const remoteBody = JSON.stringify(remote)
  if (remoteBody === JSON.stringify(local)) return 'saved'
  return remoteBody === base ? 'retry' : 'recover'
}

type CopyInput = BodyEdit & Pick<PageMeta, 'id' | 'title'>
export async function recoverDraftAsCopy(draft: Draft, adapter: {
  create: (input: CopyInput) => Promise<PageMeta>
  find: (id: string) => Promise<FullPage>
}) {
  const suffix = ' (draft copy)'
  const title = (draft.title.trim() || 'Untitled').slice(0, 500 - suffix.length) + suffix
  try {
    return await adapter.create({ id: draft.id, title, ...draft.body })
  } catch (error) {
    // At the page limit, create can return 403 before checking for an existing ID.
    if (!error || typeof error !== 'object' || !('status' in error) || (error.status !== 409 && error.status !== 403)) throw error
    const existing = await adapter.find(draft.id).catch(() => { throw error })
    if (existing.id !== draft.id || existing.public_id !== null || existing.deleted_at !== null ||
        JSON.stringify(existing.content) !== JSON.stringify(draft.body.content)) throw error
    const { content: _content, ...saved } = existing
    return saved
  }
}
