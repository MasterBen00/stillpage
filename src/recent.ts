const recentKey = 'stillpage-recent'
const limit = 12
const pageId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export function readRecentIds(raw: string | null): string[] {
  try {
    const saved: unknown = JSON.parse(raw ?? '[]')
    if (!Array.isArray(saved)) return []
    const ids = new Set<string>()
    for (const id of saved) {
      if (typeof id === 'string' && pageId.test(id)) ids.add(id)
      if (ids.size === limit) break
    }
    return [...ids]
  } catch {
    return []
  }
}

export function recentIds(): string[] {
  try { return readRecentIds(localStorage.getItem(recentKey)) } catch { return [] }
}

export function rememberVisit(id: string) {
  try {
    const ids = [id, ...recentIds().filter(item => item !== id)].slice(0, limit)
    localStorage.setItem(recentKey, JSON.stringify(ids))
  } catch { /* optional */ }
}
