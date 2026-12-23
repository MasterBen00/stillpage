import { computed, reactive } from 'vue'
import { api, ApiError, setAccountHeader } from './api'
import type { FullPage, PageMeta, User } from './types'

export { recentIds, rememberVisit } from './recent'

export const store = reactive({
  user: null as User | null,
  pages: {} as Record<string, PageMeta>,
  loaded: false,
  loadError: '',
  toast: '',
  saving: 0,
  sidebarOpen: true,
  searchOpen: false,
})

let toastTimer: ReturnType<typeof setTimeout> | undefined
export function notify(message: string) {
  store.toast = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { store.toast = '' }, 3600)
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.'
}

export function setUser(user: User | null) {
  store.user = user
  setAccountHeader(user?.id ?? null)
  store.pages = {}
  store.loaded = false
}

export async function loadPages() {
  store.loadError = ''
  try {
    const pages = await api.pages()
    store.pages = Object.fromEntries(pages.map(page => [page.id, page]))
    store.loaded = true
  } catch (error) {
    store.loadError = errorMessage(error)
  }
}

export const allPages = computed(() => Object.values(store.pages))

export function sorted(pages: PageMeta[]) {
  return pages.sort((a, b) => a.position - b.position || a.created_at - b.created_at)
}

export function isTrashed(id: string | null): boolean {
  const seen = new Set<string>()
  while (id && !seen.has(id)) {
    seen.add(id)
    const page = store.pages[id]
    if (!page) return false
    if (page.deleted_at !== null) return true
    id = page.parent_id
  }
  return false
}

export function isRow(page: PageMeta) {
  return page.parent_id !== null && store.pages[page.parent_id]?.kind === 'database'
}

/** Pages shown in the sidebar under a parent; database rows stay inside their database. */
export function childPages(parentId: string | null) {
  if (parentId && store.pages[parentId]?.kind === 'database') return []
  return sorted(allPages.value.filter(page => page.parent_id === parentId && page.deleted_at === null))
}

export function rowsOf(databaseId: string) {
  return sorted(allPages.value.filter(page => page.parent_id === databaseId && page.deleted_at === null))
}

export function ancestors(id: string): PageMeta[] {
  const chain: PageMeta[] = []
  const seen = new Set<string>()
  let current = store.pages[id]?.parent_id ?? null
  while (current && !seen.has(current) && store.pages[current]) {
    seen.add(current)
    chain.unshift(store.pages[current]!)
    current = store.pages[current]!.parent_id
  }
  return chain
}

export function pageTitle(page: Pick<PageMeta, 'title' | 'kind'> | undefined) {
  return page?.title.trim() || (page?.kind === 'database' ? 'Untitled database' : 'Untitled')
}

// Writes to one page run in order, so each request carries the version the previous one returned.
const queues = new Map<string, Promise<unknown>>()
function enqueue<T>(id: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(id) ?? Promise.resolve()
  const next = previous.catch(() => {}).then(task)
  queues.set(id, next)
  void next.finally(() => { if (queues.get(id) === next) queues.delete(id) }).catch(() => {})
  return next
}

async function tracked<T>(task: () => Promise<T>): Promise<T> {
  store.saving++
  try { return await task() } finally { store.saving-- }
}

export function patchPage(id: string, patch: Partial<PageMeta> & Record<string, unknown>, options: { quiet?: boolean } = {}) {
  const account = store.user?.id
  const page = store.pages[id]
  if (page) Object.assign(page, Object.fromEntries(Object.entries(patch).filter(([key]) => key in page && key !== 'version')))
  return enqueue(id, () => tracked(async () => {
    if (!account || store.user?.id !== account) throw new Error('The signed-in account changed.')
    try {
      const saved = await api.update(id, patch)
      if (store.user?.id === account) store.pages[id] = saved
      return saved
    } catch (error) {
      if (!options.quiet) notify(errorMessage(error))
      throw error
    }
  }))
}

export type SaveResult = { status: 'saved'; page: PageMeta } | { status: 'conflict'; page: FullPage }

/** Saves body edits based on a known version; a 409 hands back the newer copy. */
export function saveContent(id: string, patch: Record<string, unknown>, version?: number): Promise<SaveResult> {
  const account = store.user?.id
  return enqueue(id, () => tracked(async () => {
    if (!account || store.user?.id !== account) throw new Error('The signed-in account changed.')
    try {
      const saved = await api.update(id, { ...patch, version: version ?? store.pages[id]?.version })
      if (store.user?.id === account) store.pages[id] = saved
      return { status: 'saved' as const, page: saved }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        const page = (error.data as { page: FullPage }).page
        const { content: _content, ...meta } = page
        if (store.user?.id === account) store.pages[id] = meta
        return { status: 'conflict' as const, page }
      }
      throw error
    }
  }))
}

/** Restores an earlier body with the same version check as a save. Both outcomes return the stored page. */
export function restoreContent(id: string, versionId: number, version: number): Promise<{ status: 'saved' | 'conflict'; page: FullPage }> {
  const account = store.user?.id
  return enqueue(id, () => tracked(async () => {
    if (!account || store.user?.id !== account) throw new Error('The signed-in account changed.')
    let status: 'saved' | 'conflict' = 'saved'
    const page = await api.restoreVersion(id, versionId, version).catch((error: unknown) => {
      if (!(error instanceof ApiError) || error.status !== 409) throw error
      status = 'conflict'
      return (error.data as { page: FullPage }).page
    })
    const { content: _content, ...meta } = page
    if (store.user?.id === account) store.pages[id] = meta
    return { status, page }
  }))
}

export async function createPage(input: Partial<FullPage> & { plain?: string } = {}): Promise<PageMeta> {
  const id = crypto.randomUUID()
  const siblings = allPages.value.filter(page => page.parent_id === (input.parent_id ?? null))
  const position = input.position ?? Math.max(0, ...siblings.map(page => page.position)) + 1
  const now = Date.now()
  const optimistic: PageMeta = {
    id, parent_id: input.parent_id ?? null, kind: input.kind ?? 'page', title: input.title ?? '', icon: input.icon ?? '',
    cover: input.cover ?? '', links: input.links ?? [], props: input.props ?? {}, schema: input.schema ?? {}, favorite: false,
    position, public_id: null, version: 1, created_at: now, updated_at: now, deleted_at: null,
  }
  store.pages[id] = optimistic
  return enqueue(id, () => tracked(async () => {
    try {
      const saved = await api.create({ ...input, id, position })
      store.pages[id] = saved
      return saved
    } catch (error) {
      delete store.pages[id]
      notify(errorMessage(error))
      throw error
    }
  }))
}

export function trashPage(id: string) {
  void patchPage(id, { deleted: true, deleted_at: Date.now() }).then(() => notify('Moved to Trash')).catch(() => {})
}

export function restorePage(id: string) {
  const page = store.pages[id]
  if (!page) return
  // A page whose parent is gone or still in Trash comes back at the top level.
  const parentMissing = page.parent_id !== null && (!store.pages[page.parent_id] || isTrashed(page.parent_id))
  void patchPage(id, { deleted: false, deleted_at: null, ...(parentMissing ? { parent_id: null } : {}) })
    .then(() => notify('Page restored')).catch(() => {})
}

export async function destroyPage(id: string) {
  await tracked(() => api.remove(id))
  const doomed = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const page of allPages.value) {
      if (page.parent_id && doomed.has(page.parent_id) && !doomed.has(page.id)) { doomed.add(page.id); grew = true }
    }
  }
  for (const pageId of doomed) delete store.pages[pageId]
}

export async function duplicatePage(id: string): Promise<PageMeta | undefined> {
  const source = await api.page(id)
  const page = store.pages[id]
  const copy = await createPage({
    parent_id: source.parent_id, kind: source.kind, title: source.title ? source.title + ' (copy)' : '', icon: source.icon,
    cover: source.cover, content: source.content, links: source.links, props: source.props, schema: source.schema,
    position: page ? page.position + 0.001 : undefined,
  })
  if (source.kind === 'database') {
    for (const row of rowsOf(id)) {
      const full = await api.page(row.id)
      await createPage({ parent_id: copy.id, title: full.title, icon: full.icon, props: full.props, content: full.content, position: row.position })
    }
  }
  notify('Page duplicated')
  return copy
}

export function movePage(id: string, parentId: string | null, position: number) {
  void patchPage(id, { parent_id: parentId, position }).catch(() => {})
}
