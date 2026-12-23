import type { FullPage, PageMeta, PageVersion, User } from './types'

export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: unknown) { super(message) }
}

let accountId: string | null = null
export function setAccountHeader(id: string | null) { accountId = id }

async function call<T>(path: string, method = 'GET', body?: unknown, raw?: Blob): Promise<T> {
  const headers = new Headers()
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  if (raw) headers.set('Content-Type', raw.type)
  if (accountId) headers.set('X-Stillpage-Account', accountId)
  let response: Response
  try {
    response = await fetch('/api/' + path, {
      method, headers, credentials: 'same-origin', cache: 'no-store',
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      signal: AbortSignal.timeout(raw ? 60000 : 15000),
    })
  } catch {
    throw new ApiError(0, navigator.onLine ? 'Stillpage could not reach the server.' : 'You’re offline. Changes will save when you reconnect.')
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok) throw new ApiError(response.status, data?.error ?? 'Something went wrong. Try again.', data)
  return data as T
}

export const api = {
  async me(): Promise<User | null> {
    try { return (await call<{ user: User }>('account')).user } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null
      throw error
    }
  },
  auth: (mode: 'login' | 'register', username: string, password: string) =>
    call<{ user: User }>(mode, 'POST', { username, password }).then(r => r.user),
  logout: () => call<void>('logout', 'POST'),
  pages: () => call<{ pages: PageMeta[] }>('pages').then(r => r.pages),
  page: (id: string) => call<{ page: FullPage }>('pages/' + id).then(r => r.page),
  create: (page: Partial<FullPage> & { id: string; plain?: string }) => call<{ page: PageMeta }>('pages', 'POST', page).then(r => r.page),
  update: (id: string, patch: Record<string, unknown>) => call<{ page: PageMeta }>('pages/' + id, 'PATCH', patch).then(r => r.page),
  remove: (id: string) => call<void>('pages/' + id, 'DELETE'),
  publish: (id: string, published: boolean) => call<{ page: PageMeta }>(`pages/${id}/publish`, 'POST', { published }).then(r => r.page),
  versions: (id: string) => call<{ versions: PageVersion[] }>(`pages/${id}/versions`).then(r => r.versions),
  version: (id: string, versionId: number) => call<{ version: PageVersion & Pick<FullPage, 'content'> }>(`pages/${id}/versions/${versionId}`).then(r => r.version),
  restoreVersion: (id: string, versionId: number, version: number) =>
    call<{ page: FullPage }>(`pages/${id}/versions/${versionId}/restore`, 'POST', { version }).then(r => r.page),
  search: (q: string) => call<{ results: { id: string; title: string; icon: string; kind: string; snippet: string }[] }>('search?q=' + encodeURIComponent(q)).then(r => r.results),
  upload: (file: Blob) => call<{ url: string }>('images', 'POST', undefined, file).then(r => r.url),
  publicPage: (id: string) => call<{ page: { title: string; icon: string; cover: string; content: FullPage['content']; updated_at: number } }>('public/' + id).then(r => r.page),
}
