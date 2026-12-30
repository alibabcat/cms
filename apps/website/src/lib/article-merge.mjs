/**
 * The site shows two kinds of article side by side: those written in /admin (from the
 * API, `source: 'db'`) and the MDX files shipped with the site (`source: 'mdx'`). An admin
 * article with the same slug replaces the MDX one. Newest first; `limit` after merging.
 */
const byNewest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt)

export function mergeArticles(dbArticles, mdxArticles, { limit } = {}) {
  const db = Array.isArray(dbArticles) ? dbArticles : []
  const taken = new Set(db.map((a) => a.slug))
  const list = [...db, ...(mdxArticles || []).filter((a) => !taken.has(a.slug))].sort(byNewest)
  return limit ? list.slice(0, limit) : list
}
