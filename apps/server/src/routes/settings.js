import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, adminOnly } from '../middleware/auth.js'
import { storageSummary, testBucket } from '../lib/storage.js'
import { PICKER_KEY, cleanPickerSettings } from '../lib/picker-settings.js'
import { audit } from '../lib/audit.js'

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
  // «الان وقتشه» picker texts, effects, order and FAQs (lib/picker-settings.js).
  PICKER_KEY,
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
  // The picker's settings are one JSON value, checked and stored in its cleaned form.
  for (const entry of entries) {
    if (entry[0] !== PICKER_KEY) continue
    const { value, error } = cleanPickerSettings(entry[1])
    if (error) return res.status(400).json({ message: error })
    entry[1] = JSON.stringify(value)
  }
  for (const [key, value] of entries) {
    await prisma.setting.upsert({
      where: { key },
      update: { value: String(value ?? '') },
      create: { key, value: String(value ?? '') },
    })
  }
  // Keys only: a value may be a secret (an SMS key, a password list).
  if (entries.length) await audit(req, 'settings.update', 'settings', '', entries.map(([k]) => k).join('، '))
  const rows = await prisma.setting.findMany()
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])))
})

export default router
