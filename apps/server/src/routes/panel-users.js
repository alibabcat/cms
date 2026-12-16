import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, adminOnly } from '../middleware/auth.js'
import { PERMISSIONS, cleanPermissions } from '../lib/roles.js'
import { lookupSsoAccount } from '../services/sso.js'
import { withIdentity } from '../lib/sso-account.js'
import { audit } from '../lib/audit.js'
import { localUserFor } from './sso.js'

/**
 * «کاربران پنل», admin-only: people picked from the KiaWosch SSO and given access to
 * chosen /admin sections (lib/roles.js PERMISSIONS), one checkbox each.
 *
 *   GET    /api/panel-users       → { users, permissions }   the catalogue for the checkboxes
 *   POST   /api/panel-users       { sub, permissions }       add someone from the SSO
 *   PUT    /api/panel-users/:id   { permissions }            change what they may open
 *   DELETE /api/panel-users/:id                              take their access away
 *
 * A panel user is the same local row the SSO sign-in finds (routes/sso.js localUserFor),
 * so a student keeps their orders; only the `permissions` column changes. They sign in
 * with «ورود با حساب کیاوش» on /admin/login, and a change here applies on their next
 * request (middleware/auth.js reloads the row every time). The person is picked with
 * /api/users/admin/sso-search.
 */
const router = Router()
router.use(authRequired, adminOnly)

const fail = (status, message) => Object.assign(new Error(message), { status })

const label = (keys) => keys.map((k) => PERMISSIONS.find((p) => p.key === k)?.label || k).join('، ')

async function shape(row) {
  const who = await withIdentity(row)
  return { id: row.id, ssoId: row.ssoId, name: who.name, phone: who.phone, email: who.email, permissions: cleanPermissions(row.permissions), createdAt: row.createdAt }
}

/** At least one known permission, else a 400. */
function wanted(body) {
  const permissions = cleanPermissions(body?.permissions)
  if (!permissions.length) throw fail(400, 'دست‌کم یک دسترسی را انتخاب کنید')
  return permissions
}

/** A panel user by id: an SSO-linked USER holding permissions. */
async function panelUser(id) {
  const row = await prisma.user.findUnique({ where: { id: Number(id) } })
  if (!row || row.role !== 'USER' || !row.ssoId || !row.permissions?.length) throw fail(404, 'کاربر پنل یافت نشد')
  return row
}

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res)
  } catch (e) {
    if (!e.status) console.error('[panel-users]', e)
    res.status(e.status || 503).json({ message: e.status ? e.message : 'ارتباط با سامانه هویت برقرار نشد؛ دوباره تلاش کنید' })
  }
}

router.get('/', handle(async (req, res) => {
  const rows = await prisma.user.findMany({
    where: { role: 'USER', ssoId: { not: null }, NOT: { permissions: { isEmpty: true } } },
    orderBy: { id: 'asc' },
  })
  res.json({ users: await Promise.all(rows.map(shape)), permissions: PERMISSIONS })
}))

router.post('/', handle(async (req, res) => {
  const sub = typeof req.body?.sub === 'string' ? req.body.sub.trim() : ''
  if (!sub) throw fail(400, 'شخص را از SSO انتخاب کنید')
  const permissions = wanted(req.body)

  const account = await lookupSsoAccount({ sub })
  if (!account) throw fail(404, 'این حساب در SSO یافت نشد')
  // The row their SSO sign-in will find: by subject, else an unlinked one with that phone, else new.
  const row = await localUserFor({ sub: account.id, phoneNumber: account.phoneNumber })
  if (row.role !== 'USER') throw fail(400, 'این حساب خودش حساب مدیریتی پنل است')
  if (row.permissions?.length) throw fail(409, 'این شخص از قبل کاربر پنل است؛ دسترسی‌هایش را ویرایش کنید')

  const user = await prisma.user.update({ where: { id: row.id }, data: { permissions } })
  await audit(req, 'panel-user.create', 'panel-user', user.id, `${account.name || account.phoneNumber || sub}: ${label(permissions)}`)
  res.status(201).json(await shape(user))
}))

router.put('/:id', handle(async (req, res) => {
  const row = await panelUser(req.params.id)
  const permissions = wanted(req.body)
  const user = await prisma.user.update({ where: { id: row.id }, data: { permissions } })
  await audit(req, 'panel-user.update', 'panel-user', user.id, label(permissions))
  res.json(await shape(user))
}))

router.delete('/:id', handle(async (req, res) => {
  const row = await panelUser(req.params.id)
  await prisma.user.update({ where: { id: row.id }, data: { permissions: [] } })
  await audit(req, 'panel-user.remove', 'panel-user', row.id, label(cleanPermissions(row.permissions)))
  res.json({ ok: true })
}))

export default router
