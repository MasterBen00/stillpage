import { HttpError, jsonObject, record, response } from './http.ts'
import type { Env } from './types.ts'
import { pruneVersions, snapshot, snapshotDue, versionId, withVersions } from './versions.ts'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const bodyLimit = 1_600_000
const contentLimit = 1_000_000
const pageLimit = 5000

// Everything the sidebar, database views and backlinks need, without page bodies.
const metaColumns = 'id, parent_id, kind, title, icon, cover, links, props, schema, favorite, position, public_id, version, created_at, updated_at, deleted_at'

interface PageRow {
  id: string
  parent_id: string | null
  kind: 'page' | 'database'
  title: string
  icon: string
  cover: string
  links: string
  props: string
  schema: string
  favorite: number
  position: number
  public_id: string | null
  version: number
  created_at: number
  updated_at: number
  deleted_at: number | null
  content?: string
}

export function pageJson(row: PageRow) {
  const { links, props, schema, content, favorite, ...rest } = row
  return {
    ...rest,
    favorite: favorite === 1,
    links: JSON.parse(links) as string[],
    props: JSON.parse(props) as Record<string, unknown>,
    schema: JSON.parse(schema) as Record<string, unknown>,
    ...(content === undefined ? {} : { content: JSON.parse(content) as unknown }),
  }
}

function id(value: unknown, field = 'id'): string {
  if (typeof value !== 'string' || !uuid.test(value)) throw new HttpError(400, `The ${field} is invalid.`)
  return value
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || value.length > max) throw new HttpError(400, `The ${field} is invalid.`)
  return value
}

function json(value: unknown, field: string, max: number, kind: 'object' | 'array'): string {
  const ok = kind === 'array' ? Array.isArray(value) : record(value)
  const serialized = ok ? JSON.stringify(value) : ''
  if (!ok || serialized.length > max) throw new HttpError(400, `The ${field} is invalid.`)
  return serialized
}

function cover(value: unknown): string {
  const result = text(value, 'cover', 200)
  if (result && !/^gradient:[0-9]{1,2}$/.test(result) && !/^\/api\/images\/[0-9a-f-]{36}\.(png|jpg|gif|webp|avif)$/.test(result)) {
    throw new HttpError(400, 'The cover is invalid.')
  }
  return result
}

function links(value: unknown): string {
  if (!Array.isArray(value) || value.length > 500) throw new HttpError(400, 'The links are invalid.')
  return JSON.stringify([...new Set(value.map(item => id(item, 'link')))])
}

async function parentExists(env: Env, userId: string, parentId: string): Promise<void> {
  const parent = await env.DB.prepare('SELECT 1 AS found FROM stillpage_pages WHERE user_id = ? AND id = ?').bind(userId, parentId).first()
  if (!parent) throw new HttpError(400, 'The parent page does not exist.')
}

async function wouldCycle(env: Env, userId: string, pageId: string, parentId: string): Promise<boolean> {
  if (pageId === parentId) return true
  // Walk up from the new parent; finding the page itself means the move creates a loop.
  const hit = await env.DB.prepare(`
    WITH RECURSIVE ancestors(id, parent_id, depth) AS (
      SELECT id, parent_id, 0 FROM stillpage_pages WHERE user_id = ?1 AND id = ?2
      UNION ALL
      SELECT p.id, p.parent_id, a.depth + 1 FROM stillpage_pages p JOIN ancestors a ON p.id = a.parent_id
      WHERE p.user_id = ?1 AND a.depth < 200
    )
    SELECT 1 AS found FROM ancestors WHERE id = ?3 LIMIT 1
  `).bind(userId, parentId, pageId).first()
  return hit !== null
}

export async function listPages(env: Env, userId: string): Promise<Response> {
  const { results } = await env.DB.prepare(`SELECT ${metaColumns} FROM stillpage_pages WHERE user_id = ? ORDER BY position, created_at`)
    .bind(userId).all<PageRow>()
  return response({ pages: results.map(pageJson) })
}

export async function createPage(request: Request, env: Env, userId: string): Promise<Response> {
  const body = await jsonObject(request, bodyLimit)
  const pageId = id(body.id)
  const parentId = body.parent_id == null ? null : id(body.parent_id, 'parent')
  const kind = body.kind === 'database' ? 'database' : body.kind === undefined || body.kind === 'page' ? 'page' : null
  if (!kind) throw new HttpError(400, 'The page kind is invalid.')
  if (parentId) await parentExists(env, userId, parentId)

  const count = await env.DB.prepare('SELECT COUNT(*) AS total FROM stillpage_pages WHERE user_id = ?').bind(userId).first<{ total: number }>()
  if ((count?.total ?? 0) >= pageLimit) throw new HttpError(403, `You can have up to ${pageLimit} pages.`)

  const now = Date.now()
  const row = await env.DB.prepare(`
    INSERT INTO stillpage_pages (id, user_id, parent_id, kind, title, icon, cover, content, plain, links, props, schema, position, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, id) DO NOTHING
    RETURNING ${metaColumns}
  `).bind(
    pageId, userId, parentId, kind,
    body.title === undefined ? '' : text(body.title, 'title', 500),
    body.icon === undefined ? '' : text(body.icon, 'icon', 32),
    body.cover === undefined ? '' : cover(body.cover),
    body.content === undefined ? '{"type":"doc","content":[]}' : json(body.content, 'content', contentLimit, 'object'),
    body.plain === undefined ? '' : text(body.plain, 'text', 200_000),
    body.links === undefined ? '[]' : links(body.links),
    body.props === undefined ? '{}' : json(body.props, 'properties', 65_536, 'object'),
    body.schema === undefined ? '{}' : json(body.schema, 'schema', 65_536, 'object'),
    typeof body.position === 'number' && Number.isFinite(body.position) ? body.position : now,
    now, now,
  ).first<PageRow>()
  if (!row) throw new HttpError(409, 'A page with this id already exists.')
  return response({ page: pageJson(row) }, 201)
}

export async function getPage(env: Env, userId: string, pageId: string): Promise<Response> {
  const row = await env.DB.prepare(`SELECT ${metaColumns}, content FROM stillpage_pages WHERE user_id = ? AND id = ?`)
    .bind(userId, id(pageId)).first<PageRow>()
  if (!row) throw new HttpError(404, 'This page does not exist.')
  return response({ page: pageJson(row) })
}

export async function updatePage(request: Request, env: Env, userId: string, pageId: string): Promise<Response> {
  id(pageId)
  const body = await jsonObject(request, bodyLimit)
  const sets: string[] = []
  const values: (string | number | null)[] = []
  const set = (column: string, value: string | number | null) => { sets.push(column + ' = ?'); values.push(value) }

  if (body.title !== undefined) set('title', text(body.title, 'title', 500))
  if (body.icon !== undefined) set('icon', text(body.icon, 'icon', 32))
  if (body.cover !== undefined) set('cover', cover(body.cover))
  if (body.content !== undefined) set('content', json(body.content, 'content', contentLimit, 'object'))
  if (body.plain !== undefined) set('plain', text(body.plain, 'text', 200_000))
  if (body.links !== undefined) set('links', links(body.links))
  if (body.props !== undefined) set('props', json(body.props, 'properties', 65_536, 'object'))
  if (body.schema !== undefined) set('schema', json(body.schema, 'schema', 65_536, 'object'))
  if (body.favorite !== undefined) {
    if (typeof body.favorite !== 'boolean') throw new HttpError(400, 'The favorite flag is invalid.')
    set('favorite', body.favorite ? 1 : 0)
  }
  if (body.position !== undefined) {
    if (typeof body.position !== 'number' || !Number.isFinite(body.position)) throw new HttpError(400, 'The position is invalid.')
    set('position', body.position)
  }
  if (body.deleted !== undefined) {
    if (typeof body.deleted !== 'boolean') throw new HttpError(400, 'The deleted flag is invalid.')
    set('deleted_at', body.deleted ? Date.now() : null)
  }
  if (body.parent_id !== undefined) {
    const parentId = body.parent_id === null ? null : id(body.parent_id, 'parent')
    if (parentId) {
      await parentExists(env, userId, parentId)
      if (await wouldCycle(env, userId, pageId, parentId)) throw new HttpError(400, 'A page cannot move inside itself.')
    }
    set('parent_id', parentId)
  }
  if (!sets.length) throw new HttpError(400, 'Nothing to update.')

  // Body edits carry the version they were based on, so a stale tab cannot overwrite newer text.
  let guard = ''
  if (body.version !== undefined) {
    if (!Number.isInteger(body.version)) throw new HttpError(400, 'The version is invalid.')
    guard = ' AND version = ?'
  }
  const now = Date.now()
  const update = env.DB.prepare(`
    UPDATE stillpage_pages SET ${sets.join(', ')}, version = version + 1, updated_at = ?
    WHERE user_id = ? AND id = ?${guard}
    RETURNING ${metaColumns}
  `).bind(...values, now, userId, pageId, ...(guard ? [body.version as number] : []))
  let row: PageRow | null | undefined
  if (body.content !== undefined && await snapshotDue(env, userId, pageId, now)) {
    const version = guard ? body.version as number : undefined
    const [, saved] = await env.DB.batch<PageRow>([snapshot(env, userId, pageId, now, { version }), update, pruneVersions(env, userId)])
    row = saved?.results[0]
  } else row = await update.first<PageRow>()
  if (row) return response({ page: pageJson(row) })
  return changedElsewhere(env, userId, pageId)
}

async function changedElsewhere(env: Env, userId: string, pageId: string): Promise<Response> {
  const current = await env.DB.prepare(`SELECT ${metaColumns}, content FROM stillpage_pages WHERE user_id = ? AND id = ?`)
    .bind(userId, pageId).first<PageRow>()
  if (!current) throw new HttpError(404, 'This page does not exist.')
  return response({ error: 'This page changed somewhere else.', page: pageJson(current) }, 409)
}

/** Puts an earlier body back. The current body becomes a version first, in the same batch. */
export async function restoreVersion(request: Request, env: Env, userId: string, pageId: string, version: string): Promise<Response> {
  id(pageId)
  const source = versionId(version)
  const body = await jsonObject(request, 256)
  if (!Number.isInteger(body.version)) throw new HttpError(400, 'The version is invalid.')
  const base = body.version as number
  const found = await withVersions(() => env.DB.prepare('SELECT 1 AS found FROM stillpage_versions WHERE user_id = ? AND page_id = ? AND id = ?')
    .bind(userId, pageId, source).first())
  if (!found) throw new HttpError(404, 'This version does not exist.')

  const now = Date.now()
  const [, saved] = await env.DB.batch<PageRow>([
    snapshot(env, userId, pageId, now, { version: base, force: true }),
    env.DB.prepare(`
      UPDATE stillpage_pages SET (content, plain, links) = (
        SELECT content, plain, links FROM stillpage_versions WHERE user_id = ?1 AND page_id = ?2 AND id = ?3
      ), version = version + 1, updated_at = ?4
      WHERE user_id = ?1 AND id = ?2 AND version = ?5
      RETURNING ${metaColumns}, content
    `).bind(userId, pageId, source, now, base),
    pruneVersions(env, userId),
  ])
  const row = saved?.results[0]
  return row ? response({ page: pageJson(row) }) : changedElsewhere(env, userId, pageId)
}

export async function deletePage(env: Env, userId: string, pageId: string): Promise<Response> {
  const page = await env.DB.prepare('SELECT deleted_at FROM stillpage_pages WHERE user_id = ? AND id = ?')
    .bind(userId, id(pageId)).first<{ deleted_at: number | null }>()
  if (!page) throw new HttpError(404, 'This page does not exist.')
  if (page.deleted_at === null) throw new HttpError(400, 'Move the page to Trash first.')
  await env.DB.prepare(`
    WITH RECURSIVE subtree(id, depth) AS (
      SELECT id, 0 FROM stillpage_pages WHERE user_id = ?1 AND id = ?2
      UNION ALL
      SELECT p.id, s.depth + 1 FROM stillpage_pages p JOIN subtree s ON p.parent_id = s.id WHERE p.user_id = ?1 AND s.depth < 200
    )
    DELETE FROM stillpage_pages WHERE user_id = ?1 AND id IN (SELECT id FROM subtree)
  `).bind(userId, pageId).run()
  return response(null, 204)
}

export async function publishPage(request: Request, env: Env, userId: string, pageId: string): Promise<Response> {
  id(pageId)
  const { published } = await jsonObject(request, 256)
  if (typeof published !== 'boolean') throw new HttpError(400, 'Choose whether to publish the page.')
  const publicId = published ? crypto.randomUUID().replaceAll('-', '') : null
  // Keep an existing link stable when a published page is published again.
  const row = await env.DB.prepare(`
    UPDATE stillpage_pages SET public_id = CASE WHEN ?1 IS NULL THEN NULL ELSE COALESCE(public_id, ?1) END, version = version + 1
    WHERE user_id = ?2 AND id = ?3
    RETURNING ${metaColumns}
  `).bind(publicId, userId, pageId).first<PageRow>()
  if (!row) throw new HttpError(404, 'This page does not exist.')
  return response({ page: pageJson(row) })
}

export async function publicPage(env: Env, publicId: string): Promise<Response> {
  if (!/^[0-9a-f]{32}$/.test(publicId)) throw new HttpError(404, 'This page is not published.')
  const row = await env.DB.prepare(`
    SELECT title, icon, cover, content, updated_at FROM stillpage_pages WHERE public_id = ? AND deleted_at IS NULL
  `).bind(publicId).first<{ title: string; icon: string; cover: string; content: string; updated_at: number }>()
  if (!row) throw new HttpError(404, 'This page is not published.')
  return response({ page: { ...row, content: JSON.parse(row.content) as unknown } })
}

export async function searchPages(env: Env, userId: string, url: URL): Promise<Response> {
  const query = (url.searchParams.get('q') ?? '').trim().slice(0, 100)
  if (!query) return response({ results: [] })
  const pattern = '%' + query.replace(/[\\%_]/g, match => '\\' + match) + '%'
  const { results } = await env.DB.prepare(`
    SELECT id, title, icon, kind,
      CASE WHEN instr(lower(plain), lower(?2)) > 0
        THEN substr(plain, max(1, instr(lower(plain), lower(?2)) - 40), 140) ELSE '' END AS snippet
    FROM stillpage_pages
    WHERE user_id = ?1 AND deleted_at IS NULL AND (title LIKE ?3 ESCAPE '\\' OR plain LIKE ?3 ESCAPE '\\')
    ORDER BY (title LIKE ?3 ESCAPE '\\') DESC, updated_at DESC
    LIMIT 20
  `).bind(userId, query, pattern).all<{ id: string; title: string; icon: string; kind: string; snippet: string }>()
  return response({ results })
}
