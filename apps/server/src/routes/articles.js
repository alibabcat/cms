import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, allow } from '../middleware/auth.js'

const router = Router()

const slugify = (s) =>
  String(s).trim().toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || `post-${Date.now()}`

// ---------- public ----------
router.get('/', async (req, res) => {
  const { search, tag, limit } = req.query
  const where = { published: true }

  if (tag && String(tag).trim()) {
    where.tags = { contains: String(tag).trim() }
  }

  if (search && String(search).trim()) {
    const q = String(search).trim()
    where.OR = [
      { title: { contains: q } },
      { excerpt: { contains: q } },
      { content: { contains: q } },
    ]
  }

  const articles = await prisma.article.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit ? Number(limit) : undefined,
  })
  res.json(articles)
})

router.get('/:slug', async (req, res) => {
  const article = await prisma.article.findUnique({ where: { slug: req.params.slug } })
  if (!article || !article.published) return res.status(404).json({ message: 'مقاله یافت نشد' })
  res.json(article)
})

// ---------- admin ----------
router.get('/admin/all', authRequired, allow('articles'), async (req, res) => {
  const articles = await prisma.article.findMany({ orderBy: { createdAt: 'desc' } })
  res.json(articles)
})

router.post('/', authRequired, allow('articles'), async (req, res) => {
  const { title, slug, excerpt, content, cover, author, tags, published } = req.body
  if (!title) return res.status(400).json({ message: 'عنوان الزامی است' })
  const finalSlug = slugify(slug || title)
  const exists = await prisma.article.findUnique({ where: { slug: finalSlug } })
  const article = await prisma.article.create({
    data: {
      title,
      slug: exists ? `${finalSlug}-${Date.now().toString(36)}` : finalSlug,
      excerpt: excerpt || '',
      content: content || '',
      cover: cover || '',
      author: author || 'تیم کیاوش',
      tags: tags || '',
      published: published !== false,
    },
  })
  res.status(201).json(article)
})

router.put('/:id', authRequired, allow('articles'), async (req, res) => {
  const data = { ...req.body }
  delete data.id
  delete data.createdAt
  if (data.slug) data.slug = slugify(data.slug)
  try {
    const article = await prisma.article.update({ where: { id: Number(req.params.id) }, data })
    res.json(article)
  } catch {
    res.status(404).json({ message: 'مقاله یافت نشد' })
  }
})

router.delete('/:id', authRequired, allow('articles'), async (req, res) => {
  try {
    await prisma.article.delete({ where: { id: Number(req.params.id) } })
    res.json({ ok: true })
  } catch {
    res.status(404).json({ message: 'مقاله یافت نشد' })
  }
})

export default router
