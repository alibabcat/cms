import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, allow } from '../middleware/auth.js'
import { cleanArticleInput, articleSummary, articleDetail } from '../lib/articles.js'

const router = Router()

// ---------- public ----------
router.get('/', async (req, res) => {
  const { search, tag, limit } = req.query
  // An article saved with the old HTML text box has no editor state; it stays off the
  // site until it is opened and saved in /admin (the editor loads its HTML).
  const where = { published: true, contentJson: { not: '' } }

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
  res.json(articles.map(articleSummary))
})

router.get('/:slug', async (req, res) => {
  const article = await prisma.article.findUnique({ where: { slug: req.params.slug } })
  if (!article || !article.published || !article.contentJson) return res.status(404).json({ message: 'مقاله یافت نشد' })
  res.json(articleDetail(article))
})

// ---------- admin ----------
router.get('/admin/all', authRequired, allow('articles'), async (req, res) => {
  const articles = await prisma.article.findMany({ orderBy: { createdAt: 'desc' } })
  res.json(articles)
})

// One article for the editor at /admin/articles/<id>, drafts included.
router.get('/admin/:id', authRequired, allow('articles'), async (req, res) => {
  const id = Number(req.params.id)
  const article = Number.isInteger(id) ? await prisma.article.findUnique({ where: { id } }) : null
  if (!article) return res.status(404).json({ message: 'مقاله یافت نشد' })
  res.json(article)
})

router.post('/', authRequired, allow('articles'), async (req, res) => {
  const { data, error } = cleanArticleInput(req.body)
  if (error) return res.status(400).json({ message: error })
  const exists = await prisma.article.findUnique({ where: { slug: data.slug } })
  if (exists) data.slug = `${data.slug}-${Date.now().toString(36)}`
  const article = await prisma.article.create({ data })
  res.status(201).json(article)
})

router.put('/:id', authRequired, allow('articles'), async (req, res) => {
  const { data, error } = cleanArticleInput(req.body, { partial: true })
  if (error) return res.status(400).json({ message: error })
  try {
    const article = await prisma.article.update({ where: { id: Number(req.params.id) }, data })
    res.json(article)
  } catch (e) {
    if (e?.code === 'P2002') return res.status(409).json({ message: 'این نامک قبلا استفاده شده است' })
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
