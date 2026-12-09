import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, adminOnly } from '../middleware/auth.js'
import { cleanInstructor, publicInstructor, teachesCourse, byDisplayOrder } from '../lib/instructors.js'

// «الان وقتشه» instructors: public reads for the course page and /instructors/<slug>,
// and the admin CRUD behind /admin/instructors.

const router = Router()

const VIDEOS = { include: { student: true } }

function prismaError(res, e) {
  if (e?.code === 'P2002') return res.status(400).json({ message: 'این نامک برای مدرس دیگری ثبت شده است' })
  if (e?.code === 'P2025') return res.status(404).json({ message: 'مدرس یافت نشد' })
  throw e
}

// ---------- Public ----------

// Published instructors, mentors first then teachers in the admin's order.
// `?course=<erpProductId>` keeps only those shown on that course.
router.get('/', async (req, res) => {
  const rows = await prisma.instructor.findMany({ where: { published: true } })
  const course = req.query.course
  const list = (course ? rows.filter((r) => teachesCourse(r, course)) : rows)
    .sort((a, b) => (a.type === 'MENTOR' ? 0 : 1) - (b.type === 'MENTOR' ? 0 : 1) || byDisplayOrder(a, b))
  res.json(list.map(publicInstructor))
})

// One published instructor with their published student videos.
router.get('/:slug', async (req, res, next) => {
  if (req.params.slug === 'admin') return next()
  const row = await prisma.instructor.findFirst({
    where: { slug: String(req.params.slug).toLowerCase(), published: true },
    include: { videos: VIDEOS },
  })
  if (!row) return res.status(404).json({ message: 'مدرس یافت نشد' })
  res.json(publicInstructor(row))
})

// ---------- Admin ----------

router.get('/admin/all', authRequired, adminOnly, async (req, res) => {
  const rows = await prisma.instructor.findMany({
    orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
    include: { _count: { select: { videos: true } } },
  })
  res.json(rows)
})

router.post('/', authRequired, adminOnly, async (req, res) => {
  const { data, error } = cleanInstructor(req.body)
  if (error) return res.status(400).json({ message: error })
  try {
    res.status(201).json(await prisma.instructor.create({ data }))
  } catch (e) {
    prismaError(res, e)
  }
})

router.put('/:id', authRequired, adminOnly, async (req, res) => {
  const { data, error } = cleanInstructor(req.body, { partial: true })
  if (error) return res.status(400).json({ message: error })
  try {
    res.json(await prisma.instructor.update({ where: { id: Number(req.params.id) }, data }))
  } catch (e) {
    prismaError(res, e)
  }
})

// Their student videos stay, unattributed (onDelete: SetNull).
router.delete('/:id', authRequired, adminOnly, async (req, res) => {
  try {
    await prisma.instructor.delete({ where: { id: Number(req.params.id) } })
    res.json({ ok: true })
  } catch (e) {
    prismaError(res, e)
  }
})

export default router
