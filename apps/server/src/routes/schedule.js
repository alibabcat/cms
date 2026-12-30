import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, allow } from '../middleware/auth.js'
import { cleanScheduleInput, publicSchedule, endOf } from '../lib/schedule.js'

const router = Router()

// The published rows, kept a short while: every view of /events and the home page asks
// for them. `now` in the reply is still computed per request, for the countdown.
const CACHE_MS = 15_000
let cached = null // { rows, at }
const forget = () => { cached = null }

async function publishedRows() {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.rows
  const rows = await prisma.scheduledEvent.findMany({ where: { published: true }, orderBy: { startsAt: 'asc' } })
  cached = { rows, at: Date.now() }
  return rows
}

// Public: the /events page and the home strip.
router.get('/', async (req, res) => {
  try {
    res.json(publicSchedule(await publishedRows()))
  } catch (err) {
    console.error('schedule lookup failed', err)
    res.status(503).json({ message: 'فهرست رویدادها در دسترس نیست' })
  }
})

// `liveUntil`: the end the public page uses, the default length when no end is set.
router.get('/admin/all', authRequired, allow('schedule'), async (req, res) => {
  try {
    const rows = await prisma.scheduledEvent.findMany({ orderBy: { startsAt: 'desc' } })
    res.json(rows.map((e) => ({ ...e, liveUntil: endOf(e).toISOString() })))
  } catch (err) {
    console.error('schedule admin list failed', err)
    res.status(503).json({ message: 'فهرست رویدادها در دسترس نیست' })
  }
})

router.post('/', authRequired, allow('schedule'), async (req, res) => {
  const { data, error } = cleanScheduleInput(req.body)
  if (error) return res.status(400).json({ message: error })
  try {
    const created = await prisma.scheduledEvent.create({ data })
    forget()
    res.status(201).json(created)
  } catch (err) {
    console.error('schedule create failed', err)
    res.status(503).json({ message: 'رویداد ذخیره نشد' })
  }
})

router.put('/:id', authRequired, allow('schedule'), async (req, res) => {
  const { data, error } = cleanScheduleInput(req.body)
  if (error) return res.status(400).json({ message: error })
  try {
    const updated = await prisma.scheduledEvent.update({ where: { id: Number(req.params.id) }, data })
    forget()
    res.json(updated)
  } catch {
    res.status(404).json({ message: 'رویداد یافت نشد' })
  }
})

router.delete('/:id', authRequired, allow('schedule'), async (req, res) => {
  try {
    await prisma.scheduledEvent.delete({ where: { id: Number(req.params.id) } })
    forget()
    res.json({ ok: true })
  } catch {
    res.status(404).json({ message: 'رویداد یافت نشد' })
  }
})

export default router
