import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, adminOnly } from '../middleware/auth.js'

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
