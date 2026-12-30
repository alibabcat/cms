/**
 * routes/uploads.js on a real express app, files on disk (no bucket): an image lands in
 * uploads/images and a video in uploads/videos, and the URL says so.
 *
 * Run: pnpm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
delete process.env.S3_ENDPOINT
delete process.env.S3_BUCKET

const { test, after } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const fs = await import('node:fs')
const path = await import('node:path')
const { fileURLToPath } = await import('node:url')
const express = (await import('express')).default
const jwt = (await import('jsonwebtoken')).default
const { prisma, JWT_SECRET } = await import('../src/config.js')
const routes = (await import('../src/routes/uploads.js')).default

const uploadDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads')
const users = [{ id: 1, role: 'ADMIN', ssoId: null, name: 'مدیر' }]
Object.defineProperty(prisma, 'user', { configurable: true, value: { findUnique: async ({ where }) => users.find((u) => u.id === where.id) || null } })

const app = express()
app.use('/api/uploads', routes)
const server = app.listen(0)
const base = `http://127.0.0.1:${server.address().port}/api/uploads`
const token = jwt.sign({ id: 1, role: 'ADMIN' }, JWT_SECRET)
const made = []
after(() => {
  server.close()
  for (const f of made) fs.rmSync(path.join(uploadDir, f), { force: true })
})

async function send(url, name, bytes, type) {
  const form = new FormData()
  form.append('file', new Blob([bytes], { type }), name)
  const res = await fetch(url, { method: 'POST', body: form, headers: { authorization: `Bearer ${token}` } })
  return { status: res.status, body: await res.json() }
}

test('an image is stored under images/', async () => {
  const { status, body } = await send(base, 'a.png', Buffer.from('png'), 'image/png')
  assert.equal(status, 200, JSON.stringify(body))
  assert.match(body.url, /^\/uploads\/images\/[a-z0-9]+-[a-z0-9]+\.png$/)
  const rel = body.url.slice('/uploads/'.length)
  made.push(rel)
  assert.equal(fs.existsSync(path.join(uploadDir, rel)), true)
})

test('a video is stored under videos/', async () => {
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(8)])
  const { status, body } = await send(`${base}/media`, 'v.mp4', mp4, 'video/mp4')
  assert.equal(status, 200, JSON.stringify(body))
  assert.match(body.url, /^\/uploads\/videos\/[a-z0-9]+-[a-z0-9]+\.mp4$/)
  made.push(body.url.slice('/uploads/'.length))
})
