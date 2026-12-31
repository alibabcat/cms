/**
 * One-off: copy the website's MDX articles into the Article table as Lexical editor
 * state, so they can be edited in /admin. Upserts by slug, so running it twice is safe
 * (a second run overwrites edits made in /admin to those slugs).
 *
 *   pnpm --filter @kiawosch/server exec node scripts/import-mdx-articles.js ../website/src/content/articles
 */
import fs from 'node:fs'
import path from 'node:path'
import { prisma } from '../src/config.js'
import { cleanArticleInput } from '../src/lib/articles.js'
import { markdownToLexical, parseMdxArticle } from '../src/lib/markdown-to-lexical.js'

const dir = process.argv[2]
if (!dir) {
  console.error('usage: node scripts/import-mdx-articles.js <articles dir>')
  process.exit(1)
}

let failed = false
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.mdx')).sort()) {
  try {
    const { meta, body } = parseMdxArticle(fs.readFileSync(path.join(dir, file), 'utf8'))
    const { data, error } = cleanArticleInput({ ...meta, contentJson: markdownToLexical(body), published: true })
    if (error) throw new Error(error)
    const createdAt = meta.createdAt ? new Date(meta.createdAt) : undefined
    await prisma.article.upsert({ where: { slug: data.slug }, create: { ...data, createdAt }, update: data })
    console.log(`✔ ${data.slug}`)
  } catch (e) {
    failed = true
    console.error(`✘ ${file}: ${e.message}`)
  }
}
await prisma.$disconnect()
process.exit(failed ? 1 : 0)
