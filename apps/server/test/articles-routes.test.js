/**
 * routes/articles.js on a real express app with an in-memory prisma.article: drafts stay
 * hidden, the list carries no bodies, an edit writes only article fields, and a slug that
 * is already taken is refused with 409.
 *
 * Run: pnpm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'

const { test, beforeEach, after } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const express = (await import('express')).default
const jwt = (await import('jsonwebtoken')).default
const { prisma, JWT_SECRET } = await import('../src/config.js')
const routes = (await import('../src/routes/articles.js')).default

const state = { root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text: 'متن', format: 0 }] }] } }
let rows
let lastUpdate
const users = [{ id: 1, role: 'ADMIN', ssoId: null, name: 'مدیر' }]

Object.defineProperty(prisma, 'article', {
  configurable: true,
  value: {
    findMany: async ({ where = {} } = {}) => rows.filter((r) =>
      (where.published === undefined || r.published === where.published) &&
      (where.contentJson?.not === undefined || r.contentJson !== where.contentJson.not)),
    findUnique: async ({ where }) => rows.find((r) => (where.slug !== undefined ? r.slug === where.slug : r.id === where.id)) || null,
    create: async ({ data }) => { const row = { id: rows.length + 1, ...data }; rows.push(row); return row },
    update: async ({ where, data }) => {
      lastUpdate = data
      const row = rows.find((r) => r.id === where.id)
      if (!row) throw Object.assign(new Error('missing'), { code: 'P2025' })
      if (data.slug && rows.some((r) => r !== row && r.slug === data.slug)) throw Object.assign(new Error('unique'), { code: 'P2002' })
      return Object.assign(row, data)
    },
    delete: async () => ({}),
  },
})
Object.defineProperty(prisma, 'user', { configurable: true, value: { findUnique: async ({ where }) => users.find((u) => u.id === where.id) || null } })
Object.defineProperty(prisma, 'auditLog', { configurable: true, value: { create: async () => ({}) } })

const app = express()
app.use(express.json())
app.use('/api/articles', routes)
const server = app.listen(0)
const base = `http://127.0.0.1:${server.address().port}/api/articles`
after(() => server.close())

const call = (path, { method = 'GET', body } = {}) =>
  fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ id: 1 }, JWT_SECRET)}` },
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (r) => ({ status: r.status, body: await r.json() }))

beforeEach(() => {
  lastUpdate = null
  rows = [
    { id: 1, title: 'یک', slug: 'one', excerpt: '', cover: '', author: 'الف', tags: '', published: true, content: 'متن', contentJson: JSON.stringify(state), createdAt: new Date(1), updatedAt: new Date(1) },
    // Written with the old HTML text box: published, but no editor state yet.
    { id: 3, title: 'سه', slug: 'old-html', excerpt: '', cover: '', author: 'الف', tags: '', published: true, content: '<p>قدیمی</p>', contentJson: '', createdAt: new Date(3), updatedAt: new Date(3) },
    { id: 2, title: 'دو', slug: 'two', excerpt: '', cover: '', author: 'الف', tags: '', published: false, content: '', contentJson: '', createdAt: new Date(2), updatedAt: new Date(2) },
  ]
})

test('a draft is not served by slug', async () => {
  assert.equal((await call('/two')).status, 404)
  const one = await call('/one')
  assert.equal(one.status, 200)
  assert.deepEqual(one.body.contentJson, state)
  assert.equal('content' in one.body, false)
})

test('an old HTML article stays off the site until it is opened and saved in the editor', async () => {
  assert.equal((await call('/old-html')).status, 404)
  assert.deepEqual((await call('/')).body.map((a) => a.slug), ['one'])
})

test('the public list has published summaries only', async () => {
  const { body } = await call('/')
  assert.deepEqual(body.map((a) => a.slug), ['one'])
  assert.equal('contentJson' in body[0], false)
})

test('an edit writes only article fields', async () => {
  const res = await call('/1', { method: 'PUT', body: { id: 99, createdAt: 'x', evil: true, title: 'یک تازه', contentJson: state } })
  assert.equal(res.status, 200)
  assert.deepEqual(Object.keys(lastUpdate).sort(), ['content', 'contentJson', 'title'])
})

test('a taken slug is refused with 409', async () => {
  const res = await call('/1', { method: 'PUT', body: { slug: 'two' } })
  assert.equal(res.status, 409)
  assert.match(res.body.message, /نامک/)
})

test('bad content is refused with 400', async () => {
  const res = await call('/', { method: 'POST', body: { title: 'x', contentJson: '{oops' } })
  assert.equal(res.status, 400)
})

test('the editor loads one article by id, drafts included', async () => {
  const draft = await call('/admin/2')
  assert.equal(draft.status, 200)
  assert.equal(draft.body.slug, 'two')
  assert.equal((await call('/admin/42')).status, 404)
  assert.equal((await call('/admin/nope')).status, 404)
})
