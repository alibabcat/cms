import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, adminOnly } from '../middleware/auth.js'
import { storageSummary, testBucket } from '../lib/storage.js'

const router = Router()

// Public settings exposed to client
const PUBLIC_KEYS = [
  'siteName',
  'siteTagline',
  'metaDesc',
  'metaKeywords',
  'logoUrl',
  'faviconUrl',
  'phone',
  'email',
  'address',
  'instagram',
  'telegram',
  'whatsapp',
]

router.get('/', async (req, res) => {
  const rows = await prisma.setting.findMany({ where: { key: { in: PUBLIC_KEYS } } })
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])))
})

router.get('/admin/all', authRequired, adminOnly, async (req, res) => {
  const rows = await prisma.setting.findMany()
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])))
})

// Upload storage (lib/storage.js): set in .env, so shown here read-only, with a test
// that writes, reads and deletes a small object in the bucket.
router.get('/storage', authRequired, adminOnly, (req, res) => {
  res.json(storageSummary())
})

router.post('/storage/test', authRequired, adminOnly, async (req, res) => {
  res.json(await testBucket())
})

router.put('/', authRequired, adminOnly, async (req, res) => {
  const entries = Object.entries(req.body || {})
  for (const [key, value] of entries) {
    await prisma.setting.upsert({
      where: { key },
      update: { value: String(value ?? '') },
      create: { key, value: String(value ?? '') },
    })
  }
  const rows = await prisma.setting.findMany()
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])))
})

export default router
