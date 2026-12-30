import * as riskManagementBasics from '@/content/articles/risk-management-basics.mdx'
import * as candlestickPatterns from '@/content/articles/candlestick-patterns.mdx'
import * as metatraderInstallationGuide from '@/content/articles/metatrader-installation-guide.mdx'
import * as choosingABroker from '@/content/articles/choosing-a-broker.mdx'
import * as scalperVsDayTraderVsLongTrader from '@/content/articles/scalper-vs-day-trader-vs-long-trader.mdx'
import * as tradingPsychology from '@/content/articles/trading-psychology.mdx'
import * as supportAndResistance from '@/content/articles/support-and-resistance.mdx'
import * as movingAverages from '@/content/articles/moving-averages.mdx'

import 'server-only'
import { serverGet } from '@/lib/server-api.js'
import { mergeArticles, decodeSlug } from '@/lib/article-merge.mjs'

/**
 * The site's articles come from two places, shown side by side once SHOW_ADMIN_ARTICLES
 * (below) is on; until then only the MDX ones:
 *
 * - written in /admin/articles, read from the API (`source: 'db'`), body as Lexical JSON
 *   (`contentJson`), refreshed every 60 seconds;
 * - MDX files in `src/content/articles/` (`source: 'mdx'`), each exporting a `meta`
 *   object and its compiled body (`Content`). To add one, create the file and import it
 *   above; the imports are static so the bundler sees every article at build time.
 *
 * An admin article with the same slug replaces the MDX one. If the API is down, the MDX
 * articles still show.
 */
const modules = [
  metatraderInstallationGuide,
  choosingABroker,
  scalperVsDayTraderVsLongTrader,
  tradingPsychology,
  supportAndResistance,
  movingAverages,
  riskManagementBasics,
  candlestickPatterns,
]

const REVALIDATE = 60

/**
 * Off for now: the site shows only the MDX articles, and articles written in /admin
 * stay there until this is turned on. Set it to true to show both.
 */
const SHOW_ADMIN_ARTICLES = false

const mdxArticles = () => modules.map((mod) => ({ ...mod.meta, Content: mod.default, source: 'mdx' }))

/** Newest first, both sources; `limit` caps the merged list. */
export async function getArticles({ limit } = {}) {
  if (!SHOW_ADMIN_ARTICLES) return mergeArticles([], mdxArticles(), { limit })
  const db = await serverGet('/articles', { revalidate: REVALIDATE })
  const fromDb = Array.isArray(db) ? db.map((a) => ({ ...a, source: 'db' })) : []
  return mergeArticles(fromDb, mdxArticles(), { limit })
}

/** `slug` as the route receives it (still percent-encoded) or already decoded. */
export async function getArticleBySlug(rawSlug) {
  const slug = decodeSlug(rawSlug)
  if (!SHOW_ADMIN_ARTICLES) return mdxArticles().find((a) => a.slug === slug) || null
  const db = await serverGet(`/articles/${encodeURIComponent(slug)}`, { revalidate: REVALIDATE })
  if (db && db.slug) return { ...db, source: 'db' }
  return mdxArticles().find((a) => a.slug === slug) || null
}

/** The `tags` field is one string separated by Persian or Latin commas; as an array for metadata. */
export function articleTags(article) {
  const tags = String(article?.tags || '')
    .split(/[،,]/)
    .map((t) => t.trim())
    .filter(Boolean)
  return tags.length ? tags : undefined
}
