/**
 * lib/articles.js: what the admin may write to an article, and what the public API shows.
 *
 * The body is a Lexical editor state (contentJson); `content` is its plain text, kept
 * for search. Only the article's own fields are ever written.
 *
 * Run: pnpm test (apps/server)
 */
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const a = await import('../src/lib/articles.js')

const doc = (children) => ({ root: { type: 'root', children } })
const p = (text) => ({ type: 'paragraph', children: [{ type: 'text', text, format: 0 }] })

test('lexicalText joins blocks and nested text', () => {
  const json = doc([p('سلام'), { type: 'list', children: [{ type: 'listitem', children: [{ type: 'text', text: 'یک' }] }] }])
  assert.equal(a.lexicalText(json), 'سلام\nیک')
})

test('contentJson must be a Lexical root', () => {
  assert.equal(a.cleanArticleInput({ title: 'x', contentJson: '{bad' }).error, 'محتوای مقاله نامعتبر است')
  assert.equal(a.cleanArticleInput({ title: 'x', contentJson: { foo: 1 } }).error, 'محتوای مقاله نامعتبر است')
  const { data } = a.cleanArticleInput({ title: ' عنوان ', contentJson: doc([p('متن')]) })
  assert.equal(data.title, 'عنوان')
  assert.equal(data.content, 'متن')
  assert.deepEqual(JSON.parse(data.contentJson), doc([p('متن')]))
  assert.equal(data.slug, 'عنوان')
  assert.equal(a.cleanArticleInput({ title: 'x', contentJson: JSON.stringify(doc([p('ب')])) }).data.content, 'ب')
})

test('only whitelisted fields survive', () => {
  const { data } = a.cleanArticleInput({ id: 9, updatedAt: 'x', content: '<script>', evil: 1, title: 't', published: 'false' }, { partial: true })
  assert.deepEqual(Object.keys(data).sort(), ['published', 'title']) // an edit never re-derives the slug from the title
  assert.equal(data.published, false)
  assert.equal(a.cleanArticleInput({ title: 't', published: 'true' }).data.published, true)
  assert.equal(a.cleanArticleInput({ title: 't', published: 1 }).data.published, true)
})

test('title required unless partial', () => {
  assert.match(a.cleanArticleInput({}).error, /عنوان/)
  assert.match(a.cleanArticleInput({ title: '   ' }).error, /عنوان/)
  assert.equal(a.cleanArticleInput({ excerpt: 'e' }, { partial: true }).error, undefined)
  assert.match(a.cleanArticleInput({ title: '' }, { partial: true }).error, /عنوان/)
})

test('detail parses contentJson, summary omits bodies', () => {
  const row = { id: 1, title: 't', slug: 's', excerpt: '', cover: '', author: '', tags: '', published: true, content: 'متن', contentJson: JSON.stringify(doc([])), createdAt: new Date(0), updatedAt: new Date(0) }
  assert.equal('content' in a.articleSummary(row), false)
  assert.equal('contentJson' in a.articleSummary(row), false)
  assert.equal('published' in a.articleSummary(row), false)
  assert.deepEqual(a.articleDetail(row).contentJson, doc([]))
  assert.equal(a.articleDetail({ ...row, contentJson: '' }).contentJson, null)
  assert.equal(a.articleDetail({ ...row, contentJson: '{nope' }).contentJson, null)
})
