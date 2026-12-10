import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { prisma } from '../config.js'
import { authRequired, adminOnly } from '../middleware/auth.js'
import { STAFF_ROLES, ROLE_LABEL } from '../lib/roles.js'
import { audit } from '../lib/audit.js'
import { toCsv, sendCsv } from '../lib/csv.js'

// Staff accounts for /admin (AD-15) and the activity log (AD-16), both admin-only.
// A staff account is a User row: `email` holds its username, `password` a bcrypt hash,
// `role` EDITOR or ANALYST. Taking an account away sets its role back to USER and
// clears the password, so it can no longer sign in while its log lines keep their name.

const router = Router()
router.use(authRequired, adminOnly)

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/
const MIN_PASSWORD = 10

const shape = (u) => ({ id: u.id, username: u.email, name: u.name, role: u.role, roleLabel: ROLE_LABEL[u.role] || u.role, createdAt: u.createdAt })

function cleanRole(v) {
  const role = String(v || '').toUpperCase()
  return STAFF_ROLES.includes(role) ? role : null
}

router.get('/', async (req, res) => {
  const rows = await prisma.user.findMany({ where: { role: { in: STAFF_ROLES } }, orderBy: { id: 'asc' } })
  res.json(rows.map(shape))
})

router.post('/', async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase()
  const name = String(req.body?.name || '').trim()
  const password = String(req.body?.password || '')
  const role = cleanRole(req.body?.role)
  if (!USERNAME_RE.test(username)) return res.status(400).json({ message: 'نام کاربری ۳ تا ۳۲ حرف انگلیسی کوچک، عدد، نقطه یا خط تیره باشد' })
  if (!name) return res.status(400).json({ message: 'نام الزامی است' })
  if (!role) return res.status(400).json({ message: 'نقش نامعتبر است' })
  if (password.length < MIN_PASSWORD) return res.status(400).json({ message: `رمز عبور حداقل ${MIN_PASSWORD} کاراکتر باشد` })

  const existing = await prisma.user.findUnique({ where: { email: username } })
  // Reusing a taken-away staff account brings it back; any other row with that email is someone else.
  if (existing && !(existing.role === 'USER' && !existing.ssoId && !existing.phone)) {
    return res.status(400).json({ message: 'این نام کاربری قبلاً استفاده شده است' })
  }
  const data = { name, role, password: await bcrypt.hash(password, 12) }
  const user = existing
    ? await prisma.user.update({ where: { id: existing.id }, data })
    : await prisma.user.create({ data: { ...data, email: username } })
  await audit(req, 'staff.create', 'staff', user.id, `${username} (${ROLE_LABEL[role]})`)
  res.status(201).json(shape(user))
})

router.put('/:id', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: Number(req.params.id) } })
  if (!user || !STAFF_ROLES.includes(user.role)) return res.status(404).json({ message: 'حساب یافت نشد' })
  const data = {}
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim()
    if (!name) return res.status(400).json({ message: 'نام الزامی است' })
    data.name = name
  }
  if (req.body?.role !== undefined) {
    const role = cleanRole(req.body.role)
    if (!role) return res.status(400).json({ message: 'نقش نامعتبر است' })
    data.role = role
  }
  if (req.body?.password) {
    const password = String(req.body.password)
    if (password.length < MIN_PASSWORD) return res.status(400).json({ message: `رمز عبور حداقل ${MIN_PASSWORD} کاراکتر باشد` })
    data.password = await bcrypt.hash(password, 12)
  }
  const updated = await prisma.user.update({ where: { id: user.id }, data })
  await audit(req, 'staff.update', 'staff', user.id, `${user.email}: ${Object.keys(data).map((k) => (k === 'password' ? 'رمز عبور' : k)).join('، ')}`)
  res.json(shape(updated))
})

// Sessions already issued end at their next request: authRequired reloads the row, and
// the panel only lets panel roles in.
router.delete('/:id', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: Number(req.params.id) } })
  if (!user || !STAFF_ROLES.includes(user.role)) return res.status(404).json({ message: 'حساب یافت نشد' })
  await prisma.user.update({ where: { id: user.id }, data: { role: 'USER', password: null } })
  await audit(req, 'staff.remove', 'staff', user.id, user.email)
  res.json({ ok: true })
})

// ---------- Activity log ----------

function logWhere(q) {
  const where = {}
  if (q.entity) where.entity = String(q.entity)
  if (q.actor) where.actorName = { contains: String(q.actor), mode: 'insensitive' }
  const createdAt = {}
  if (q.from && !Number.isNaN(Date.parse(q.from))) createdAt.gte = new Date(q.from)
  if (q.to && !Number.isNaN(Date.parse(q.to))) createdAt.lt = new Date(Date.parse(q.to) + 24 * 3600 * 1000)
  if (Object.keys(createdAt).length) where.createdAt = createdAt
  return where
}

router.get('/audit', async (req, res) => {
  const take = Math.min(500, Math.max(1, Number(req.query.limit) || 200))
  res.json(await prisma.auditLog.findMany({ where: logWhere(req.query), orderBy: { id: 'desc' }, take }))
})

router.get('/audit/export', async (req, res) => {
  const rows = await prisma.auditLog.findMany({ where: logWhere(req.query), orderBy: { id: 'desc' }, take: 20000 })
  await audit(req, 'audit.export', 'audit', '', `${rows.length} ردیف`)
  sendCsv(res, 'activity-log', toCsv([
    ['زمان', (r) => r.createdAt],
    ['کاربر', (r) => r.actorName],
    ['عملیات', (r) => r.action],
    ['موجودیت', (r) => r.entity],
    ['شناسه', (r) => r.entityId],
    ['شرح', (r) => r.summary],
  ], rows))
})

export default router
