import * as riskManagementBasics from '@/content/articles/risk-management-basics.mdx'
import * as candlestickPatterns from '@/content/articles/candlestick-patterns.mdx'
import * as metatraderInstallationGuide from '@/content/articles/metatrader-installation-guide.mdx'
import * as choosingABroker from '@/content/articles/choosing-a-broker.mdx'
import * as scalperVsDayTraderVsLongTrader from '@/content/articles/scalper-vs-day-trader-vs-long-trader.mdx'
import * as tradingPsychology from '@/content/articles/trading-psychology.mdx'
import * as supportAndResistance from '@/content/articles/support-and-resistance.mdx'
import * as movingAverages from '@/content/articles/moving-averages.mdx'

/**
 * Articles are static content shipped with the client — no API call.
 *
 * Each article is one MDX file in `src/content/articles/`, exporting a `meta`
 * object (the card and metadata fields) alongside its default export, the
 * compiled body component. To add one, create the file and import it below;
 * the imports are static so the bundler can see every article at build time.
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

function toArticle(mod) {
  return { ...mod.meta, Content: mod.default }
}

// Newest first, matching the order the list and home pages expect.
const byNewest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt)

/** `limit` mirrors the query param the `/api/articles` endpoint accepted. */
export function getArticles({ limit } = {}) {
  const list = modules.map(toArticle).sort(byNewest)
  return limit ? list.slice(0, limit) : list
}

export function getArticleBySlug(slug) {
  return getArticles().find((a) => a.slug === slug) || null
}

/** The `tags` field is one string separated by Persian or Latin commas; as an array for metadata. */
export function articleTags(article) {
  const tags = String(article?.tags || '')
    .split(/[،,]/)
    .map((t) => t.trim())
    .filter(Boolean)
  return tags.length ? tags : undefined
}
