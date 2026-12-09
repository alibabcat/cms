import { Router } from 'express'
import crypto from 'crypto'
import { prisma } from '../config.js'
import { authRequired, adminOnly } from '../middleware/auth.js'

const router = Router()

// List all tokens
router.get('/', authRequired, adminOnly, async (req, res) => {
  const tokens = await prisma.apiToken.findMany({
    orderBy: { createdAt: 'desc' },
  })
  res.json(tokens)
})

// Create a new token
router.post('/', authRequired, adminOnly, async (req, res) => {
  const { name, description } = req.body || {}
  if (!name || !name.trim()) {
    return res.status(400).json({ message: 'نام توکن الزامی است' })
  }

  const randomPart = crypto.randomBytes(24).toString('hex')
  const token = `api_${randomPart}`

  const created = await prisma.apiToken.create({
    data: {
      name: name.trim(),
      description: description ? description.trim() : null,
      token,
    },
  })

  res.status(201).json(created)
})

// Delete a token
router.delete('/:id', authRequired, adminOnly, async (req, res) => {
  try {
    await prisma.apiToken.delete({ where: { id: Number(req.params.id) } })
    res.json({ ok: true })
  } catch {
    res.status(404).json({ message: 'توکن یافت نشد' })
  }
})

export default router
