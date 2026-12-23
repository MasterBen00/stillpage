import { HttpError, response } from './http.ts'
import type { Env, Statement } from './types.ts'

const snapshotEveryMs = 10 * 60 * 1000
const versionsPerPage = 20
// The newest version always stays; older ones go once a page or an account uses this much.
const bytesPerPage = 2_000_000
const bytesPerAccount = 25_000_000

// The code can be deployed before the migration is applied.
function tableMissing(error: unknown): boolean {
  return /no such table: stillpage_versions/i.test(String(error))
}

/** Runs a version query, with a clear message while the table does not exist yet. */
export async function withVersions<T>(query: () => Promise<T>): Promise<T> {
  try { return await query() } catch (error) {
    if (tableMissing(error)) throw new HttpError(503, 'Version history is not available yet.')
    throw error
  }
}

export function versionId(value: string): number {
  if (!/^[1-9][0-9]{0,14}$/.test(value)) throw new HttpError(404, 'This version does not exist.')
  return Number(value)
}

/** One indexed read, so most saves stay a single UPDATE. A problem here never blocks saving. */
export async function snapshotDue(env: Env, userId: string, pageId: string, now: number): Promise<boolean> {
  try {
    const last = await env.DB.prepare('SELECT created_at FROM stillpage_versions WHERE user_id = ? AND page_id = ? ORDER BY id DESC LIMIT 1')
      .bind(userId, pageId).first<{ created_at: number }>()
    return !last || last.created_at <= now - snapshotEveryMs
  } catch (error) {
    if (!tableMissing(error)) console.error('Stillpage version check failed', error)
    return false
  }
}

/**
 * Copies the stored body into a version. Run it in the same batch as the save and before it, with the
 * same page version, so a save that loses the version check leaves no snapshot.
 */
export function snapshot(env: Env, userId: string, pageId: string, now: number, options: { version?: number; force?: boolean }): Statement {
  return env.DB.prepare(`
    INSERT INTO stillpage_versions (user_id, page_id, created_at, saved_at, size, content, plain, links)
    SELECT user_id, id, ?3, updated_at,
      length(CAST(content AS BLOB)) + length(CAST(plain AS BLOB)) + length(CAST(links AS BLOB)), content, plain, links
    FROM stillpage_pages
    WHERE user_id = ?1 AND id = ?2 AND (?4 IS NULL OR version = ?4) AND NOT EXISTS (
      SELECT 1 FROM stillpage_versions WHERE user_id = ?1 AND page_id = ?2 AND created_at > ?5
    )
  `).bind(userId, pageId, now, options.version ?? null, options.force ? Number.MAX_SAFE_INTEGER : now - snapshotEveryMs)
}

/** Keeps the newest versions within the count and size limits. */
export function pruneVersions(env: Env, userId: string): Statement {
  return env.DB.prepare(`
    DELETE FROM stillpage_versions WHERE user_id = ?1 AND id IN (
      SELECT id FROM (
        SELECT id,
          ROW_NUMBER() OVER page AS page_rank,
          SUM(size) OVER page AS page_bytes,
          SUM(size) OVER (ORDER BY id DESC ROWS UNBOUNDED PRECEDING) AS account_bytes
        FROM stillpage_versions WHERE user_id = ?1
        WINDOW page AS (PARTITION BY page_id ORDER BY id DESC ROWS UNBOUNDED PRECEDING)
      )
      WHERE page_rank > ?2 OR (page_rank > 1 AND page_bytes > ?3) OR account_bytes > ?4
    )
  `).bind(userId, versionsPerPage, bytesPerPage, bytesPerAccount)
}

export async function listVersions(env: Env, userId: string, pageId: string): Promise<Response> {
  const page = await env.DB.prepare('SELECT 1 AS found FROM stillpage_pages WHERE user_id = ? AND id = ?').bind(userId, pageId).first()
  if (!page) throw new HttpError(404, 'This page does not exist.')
  const { results } = await withVersions(() => env.DB.prepare(`
    SELECT id, saved_at FROM stillpage_versions WHERE user_id = ? AND page_id = ? ORDER BY id DESC LIMIT ${versionsPerPage}
  `).bind(userId, pageId).all<{ id: number; saved_at: number }>())
  return response({ versions: results })
}

export async function getVersion(env: Env, userId: string, pageId: string, version: string): Promise<Response> {
  const row = await withVersions(() => env.DB.prepare('SELECT id, saved_at, content FROM stillpage_versions WHERE user_id = ? AND page_id = ? AND id = ?')
    .bind(userId, pageId, versionId(version)).first<{ id: number; saved_at: number; content: string }>())
  if (!row) throw new HttpError(404, 'This version does not exist.')
  return response({ version: { ...row, content: JSON.parse(row.content) as unknown } })
}
