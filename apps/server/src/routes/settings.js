import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, adminOnly } from '../middleware/auth.js'
import { storageSummary, testBucket } from '../lib/storage.js'
import { PICKER_KEY, cleanPickerSettings } from '../lib/picker-settings.js'
import { LINKS_PAGE_KEY, cleanLinksPage, cleanPageSlug } from '../lib/links-page.js'
import { audit } from '../lib/audit.js'

const router = Router()

const TRUST_URL_KEYS = ['enamadUrl', 'zibalTrustUrl']

/** An http(s) address, or empty (the footer then falls back to its default). */
function cleanTrustUrl(input) {
  const value = String(input ?? '').trim()
  if (!value) return { value: '' }
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' || url.protocol === 'http:') return { value: url.href }
  } catch {}
  return { error: 'نشانی نماد اعتماد باید با https:// شروع شود' }
}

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
  // The footer's trust badges: the pages the اینماد and زیبال badges open.
  ...TRUST_URL_KEYS,
]

router.get('/', async (req, res) => {
  const rows = await prisma.setting.findMany({ where: { key: { in: PUBLIC_KEYS } } })
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])))
})

// The links page (lib/links-page.js) for whoever has its address; 404 for any other.
router.get('/links-page/:slug', async (req, res) => {
  const slug = cleanPageSlug(req.params.slug)
  const row = slug ? await prisma.setting.findUnique({ where: { key: LINKS_PAGE_KEY } }) : null
  const page = row ? cleanLinksPage(row.value).value : null
  if (!page?.slug || page.slug !== slug) return res.status(404).json({ message: 'صفحه یافت نشد' })
  res.set('X-Robots-Tag', 'noindex, nofollow')
  res.json({ title: page.title, description: page.description, links: page.links })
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
  // So is the links page's.
  const cleaners = { [PICKER_KEY]: cleanPickerSettings, [LINKS_PAGE_KEY]: cleanLinksPage }
  for (const entry of entries) {
    if (TRUST_URL_KEYS.includes(entry[0])) {
      const { value, error } = cleanTrustUrl(entry[1])
      if (error) return res.status(400).json({ message: error })
      entry[1] = value
      continue
    }
    if (!cleaners[entry[0]]) continue
    const { value, error } = cleaners[entry[0]](entry[1])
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
