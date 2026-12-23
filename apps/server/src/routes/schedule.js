import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, allow } from '../middleware/auth.js'
import { cleanScheduleInput, publicSchedule } from '../lib/schedule.js'

const router = Router()

// Public: the /events page and the home strip.
router.get('/', async (req, res) => {
  try {
    const rows = await prisma.scheduledEvent.findMany({ where: { published: true }, orderBy: { startsAt: 'asc' } })
    res.json(publicSchedule(rows))
  } catch (err) {
    console.error('schedule lookup failed', err)
    res.status(503).json({ message: 'فهرست رویدادها در دسترس نیست' })
  }
})

router.get('/admin/all', authRequired, allow('schedule'), async (req, res) => {
  res.json(await prisma.scheduledEvent.findMany({ orderBy: { startsAt: 'desc' } }))
})

router.post('/', authRequired, allow('schedule'), async (req, res) => {
  const { data, error } = cleanScheduleInput(req.body)
  if (error) return res.status(400).json({ message: error })
  res.status(201).json(await prisma.scheduledEvent.create({ data }))
})

router.put('/:id', authRequired, allow('schedule'), async (req, res) => {
  const { data, error } = cleanScheduleInput(req.body)
  if (error) return res.status(400).json({ message: error })
  try {
    res.json(await prisma.scheduledEvent.update({ where: { id: Number(req.params.id) }, data }))
  } catch {
    res.status(404).json({ message: 'رویداد یافت نشد' })
  }
})

router.delete('/:id', authRequired, allow('schedule'), async (req, res) => {
  try {
    await prisma.scheduledEvent.delete({ where: { id: Number(req.params.id) } })
    res.json({ ok: true })
  } catch {
    res.status(404).json({ message: 'رویداد یافت نشد' })
  }
})

export default router
