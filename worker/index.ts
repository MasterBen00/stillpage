import { authenticate, matchingAccount, signedIn, signOut } from './auth.ts'
import { HttpError, protectOrigin, requireMethod, response } from './http.ts'
import { serveImage, uploadImage } from './images.ts'
import { createPage, deletePage, getPage, listPages, publicPage, publishPage, restoreVersion, searchPages, updatePage } from './pages.ts'
import type { Env } from './types.ts'
import { getVersion, listVersions } from './versions.ts'
export { PasswordHasher } from './password.ts'

async function route(request: Request, url: URL, env: Env): Promise<Response> {
  const path = url.pathname
  const parts = path.split('/').filter(Boolean) // ['api', ...]

  // Public, read-only routes: published pages and their images.
  if (parts[1] === 'public' && parts.length === 3) {
    requireMethod(request, 'GET')
    return publicPage(env, parts[2]!)
  }
  if (parts[1] === 'images' && parts.length === 3) {
    requireMethod(request, 'GET')
    return serveImage(env, parts[2]!)
  }

  protectOrigin(request, url)
  switch (path) {
    case '/api/register':
    case '/api/login':
      requireMethod(request, 'POST')
      return authenticate(request, url, env, path === '/api/register')
    case '/api/logout':
      requireMethod(request, 'POST')
      return signOut(request, url, env)
    case '/api/account': {
      requireMethod(request, 'GET')
      const account = await signedIn(request, url, env)
      if (!account) throw new HttpError(401, 'Sign in to continue.')
      return response({ user: { id: account.id, username: account.username } })
    }
  }

  const account = matchingAccount(request, await signedIn(request, url, env))
  if (path === '/api/pages') {
    requireMethod(request, 'GET', 'POST')
    return request.method === 'GET' ? listPages(env, account.id) : createPage(request, env, account.id)
  }
  if (path === '/api/search') {
    requireMethod(request, 'GET')
    return searchPages(env, account.id, url)
  }
  if (path === '/api/images') {
    requireMethod(request, 'POST')
    return uploadImage(request, env, account.id)
  }
  if (parts[1] === 'pages' && parts.length === 3) {
    requireMethod(request, 'GET', 'PATCH', 'DELETE')
    if (request.method === 'GET') return getPage(env, account.id, parts[2]!)
    if (request.method === 'PATCH') return updatePage(request, env, account.id, parts[2]!)
    return deletePage(env, account.id, parts[2]!)
  }
  if (parts[1] === 'pages' && parts[3] === 'publish' && parts.length === 4) {
    requireMethod(request, 'POST')
    return publishPage(request, env, account.id, parts[2]!)
  }
  if (parts[1] === 'pages' && parts[3] === 'versions') {
    if (parts.length === 4) {
      requireMethod(request, 'GET')
      return listVersions(env, account.id, parts[2]!)
    }
    if (parts.length === 5) {
      requireMethod(request, 'GET')
      return getVersion(env, account.id, parts[2]!, parts[4]!)
    }
    if (parts.length === 6 && parts[5] === 'restore') {
      requireMethod(request, 'POST')
      return restoreVersion(request, env, account.id, parts[2]!, parts[4]!)
    }
  }
  throw new HttpError(404, 'This endpoint is unavailable.')
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    try {
      return await route(request, url, env)
    } catch (error) {
      if (error instanceof HttpError) return response({ error: error.message }, error.status, error.headers)
      console.error('Stillpage API request failed', url.pathname, error)
      return response({ error: 'Stillpage could not complete your request. Try again.' }, 500)
    }
  },
}
