import jwt from 'jsonwebtoken'
import { prisma, JWT_SECRET } from '../config.js'
import { SESSION_COOKIE, readCookie, ssoSignInAlive, clearSessionCookies } from '../lib/session.js'
import { withIdentity } from '../lib/sso-account.js'
import { permissionsOf } from '../lib/roles.js'

export function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for']
  if (forwarded) {
    return forwarded.split(',')[0].trim()
  }
  return req.socket?.remoteAddress || req.ip || ''
}

export async function isIpAllowed(req) {
  try {
    const enabledSetting = await prisma.setting.findUnique({ where: { key: 'ipWhitelistEnabled' } })
    if (enabledSetting?.value !== 'true' && enabledSetting?.value !== '1') {
      return true // Whitelist is disabled, all IPs allowed
    }

    const whitelistSetting = await prisma.setting.findUnique({ where: { key: 'allowedIps' } })
    if (!whitelistSetting?.value?.trim()) {
      return true
    }

    const clientIp = getClientIp(req).replace(/^::ffff:/, '')
    const allowed = whitelistSetting.value
      .split(/[\n,;]+/)
      .map((s) => s.trim().replace(/^::ffff:/, ''))
      .filter(Boolean)

    // Localhost always allowed
    if (['127.0.0.1', '::1', 'localhost'].includes(clientIp)) {
      return true
    }

    return allowed.includes(clientIp)
  } catch {
    return true
  }
}

/**
 * The user behind this browser's session cookie, if it still counts (see
 * ssoSignInAlive), else null, with its live identity (lib/sso-account.js). For
 * routes open to everyone that act differently for someone signed in.
 */
export async function sessionUser(req) {
  const token = readCookie(req, SESSION_COOKIE)
  if (!token) return null
  try {
    const payload = jwt.verify(token, JWT_SECRET)
    const user = await prisma.user.findUnique({ where: { id: payload.id } })
    return user && (await ssoSignInAlive(req, user, payload)) ? await withIdentity(user) : null
  } catch {
    return null
  }
}

export async function authRequired(req, res, next) {
  const header = req.headers.authorization || ''
  const apiKey = req.headers['x-api-key']

  // 1. Check API Key
  if (apiKey) {
    const record = await prisma.apiToken.findUnique({ where: { token: apiKey } })
    if (record) {
      await prisma.apiToken.update({ where: { id: record.id }, data: { lastUsedAt: new Date() } }).catch(() => {})
      req.user = { id: 0, name: `API: ${record.name}`, email: 'api@system', role: 'ADMIN', isApiToken: true }
      return next()
    }
  }

  // 2. Bearer token (an API token, or a JWT held by a script), else the
  // browser's HttpOnly session cookie (lib/session.js).
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : null
  const fromCookie = !bearer ? readCookie(req, SESSION_COOKIE) : null
  const token = bearer || fromCookie
  if (!token) {
    return res.status(401).json({ message: 'ابتدا وارد حساب خود شوید' })
  }

  // The browser sends the cookie by itself, so a state-changing request riding
  // on it must prove it came from this site's own scripts: a custom header,
  // which a cross-site form cannot add and a cross-origin script cannot send
  // without passing CORS. SameSite=Lax already stops cross-SITE posts; this
  // also covers sibling subdomains, which count as the same site.
  if (fromCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers['x-requested-with'] !== 'kiawosch') {
    return res.status(403).json({ message: 'درخواست نامعتبر' })
  }

  // If token starts with "api_", try API Token table
  if (token.startsWith('api_')) {
    const record = await prisma.apiToken.findUnique({ where: { token } })
    if (record) {
      await prisma.apiToken.update({ where: { id: record.id }, data: { lastUsedAt: new Date() } }).catch(() => {})
      req.user = { id: 0, name: `API: ${record.name}`, email: 'api@system', role: 'ADMIN', isApiToken: true }
      return next()
    }
    return res.status(401).json({ message: 'توکن API نامعتبر است' })
  }

  // Otherwise verify JWT
  try {
    const payload = jwt.verify(token, JWT_SECRET)
    const user = await prisma.user.findUnique({ where: { id: payload.id } })
    if (!user) return res.status(401).json({ message: 'کاربر یافت نشد' })
    // A browser session lasts only as long as the SSO sign-in behind it.
    if (fromCookie && !(await ssoSignInAlive(req, user, payload))) {
      clearSessionCookies(res)
      return res.status(401).json({ message: 'از سامانه هویت خارج شده‌اید؛ دوباره وارد شوید' })
    }
    // Name, phone and profile come live from the SSO and the portal, never from the row.
    req.user = await withIdentity(user)
    // How this session was made: 'otp' for checkout's SMS-code sign-in (lib/session.js).
    req.authVia = payload.via || null
    next()
  } catch {
    return res.status(401).json({ message: 'نشست شما منقضی شده است' })
  }
}

export function adminOnly(req, res, next) {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ message: 'دسترسی فقط برای مدیر سایت امکان‌پذیر است' })
  }
  next()
}

/**
 * What this request may do in /admin (lib/roles.js), worked out once per request.
 * A «کاربر پنل» (an SSO-linked USER with ticked permissions) gets them only on a
 * session made through the SSO, never checkout's SMS-code one, and only from an
 * address the panel's IP whitelist allows: the password sign-in checks it at the
 * door, the SSO sign-in cannot, as the same person may sign in as a student anywhere.
 */
export async function panelPermissions(req) {
  if (req.panelPermissions) return req.panelPermissions
  const user = req.user
  let perms = permissionsOf(user)
  if (perms.length && user.role === 'USER' && (req.authVia === 'otp' || !(await isIpAllowed(req)))) perms = []
  req.panelPermissions = perms
  return perms
}

/** Whether this request holds `key`; after allow() or panelPermissions() has run. */
export const hasPermission = (req, key) => Boolean(req.panelPermissions?.includes(key))

/**
 * Lets through any account holding one of the permissions given (lib/roles.js
 * PERMISSIONS); the admin holds them all. Used after authRequired.
 */
export function allow(...keys) {
  return async (req, res, next) => {
    try {
      const perms = await panelPermissions(req)
      if (keys.some((k) => perms.includes(k))) return next()
      return res.status(403).json({ message: 'دسترسی به این بخش برای حساب شما مجاز نیست' })
    } catch (e) {
      next(e)
    }
  }
}
