/**
 * src/lib/article-merge.mjs: the site lists the MDX articles and the ones written in
 * /admin together. An admin article with the same slug replaces the MDX one.
 *
 * Run: pnpm test (apps/website)
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeArticles } from '../src/lib/article-merge.mjs'

const a = (slug, createdAt, source) => ({ slug, title: `${source}:${slug}`, createdAt, source })

test('both sources, newest first', () => {
  const out = mergeArticles([a('new', '2026-12-01', 'db')], [a('old', '2026-07-15', 'mdx'), a('mid', '2026-09-01', 'mdx')])
  assert.deepEqual(out.map((x) => x.slug), ['new', 'mid', 'old'])
})

test('an admin article replaces the MDX one with its slug', () => {
  const out = mergeArticles([a('same', '2026-07-15', 'db')], [a('same', '2026-07-15', 'mdx')])
  assert.equal(out.length, 1)
  assert.equal(out[0].source, 'db')
})

test('no admin articles (API down) still lists the MDX ones', () => {
  assert.deepEqual(mergeArticles(null, [a('x', '2026-01-01', 'mdx')]).map((x) => x.slug), ['x'])
})

test('limit applies after merging', () => {
  const out = mergeArticles([a('d', '2026-12-01', 'db')], [a('m1', '2026-11-01', 'mdx'), a('m2', '2026-10-01', 'mdx')], { limit: 2 })
  assert.deepEqual(out.map((x) => x.slug), ['d', 'm1'])
})
