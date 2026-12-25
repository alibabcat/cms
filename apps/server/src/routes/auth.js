import { Router } from 'express'
import { createHash, timingSafeEqual } from 'node:crypto'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import { STAFF_ROLES } from '../lib/roles.js'
import { prisma, JWT_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_ACCOUNT_EMAIL } from '../config.js'
import { authRequired, allow, panelPermissions, isIpAllowed, getClientIp, sessionUser } from '../middleware/auth.js'
import { lookupTradeProfile } from '../services/tradeProfile.js'
import { isValidNationalCode } from '../lib/validators.js'
import { publicUser, setSessionCookies, clearSessionCookies, readCookie, SESSION_COOKIE } from '../lib/session.js'
import { createSignInTicket, signInTicketUrl } from '../services/sso.js'
import { saveProfile } from '../services/panel.js'
import { withIdentity, syncSsoName } from '../lib/sso-account.js'

/**
 * Accounts and the site admin's sign-in.
 *
 * Students no longer sign in here: the KiaWosch SSO does it, by SMS code, and
 * routes/sso.js turns its answer into this site's session. What is left is the
 * /admin password login, the signed-in user's own profile, and a few helpers.
 */

const router = Router()

/**
 * Constant-time string comparison. Digesting first keeps the comparison itself
 * fixed-width, so a wrong guess leaks neither the length of the real value nor
 * how many leading characters happened to match.
 */
function secretEquals(a, b) {
  const ha = createHash('sha256').update(String(a)).digest()
  const hb = createHash('sha256').update(String(b)).digest()
  return timingSafeEqual(ha, hb)
}

// A password can be guessed, unlike a code that expires in three minutes, so
// failures are counted per IP and the endpoint closes for a while once there
// have been too many. In memory on purpose: a restart clearing it is fine, and
// it keeps a brute force from writing unbounded rows to the database.
const ADMIN_LOGIN_MAX_ATTEMPTS = 8
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000
const adminLoginAttempts = new Map()

function loginBlockedFor(ip) {
  const entry = adminLoginAttempts.get(ip)
  if (!entry) return 0
  if (Date.now() > entry.until) {
    adminLoginAttempts.delete(ip)
    return 0
  }
  return entry.count >= ADMIN_LOGIN_MAX_ATTEMPTS
    ? Math.ceil((entry.until - Date.now()) / 1000)
    : 0
}

function noteFailedLogin(ip) {
  const entry = adminLoginAttempts.get(ip)
  if (!entry || Date.now() > entry.until) {
    adminLoginAttempts.set(ip, { count: 1, until: Date.now() + ADMIN_LOGIN_WINDOW_MS })
    return
  }
  entry.count += 1
  entry.until = Date.now() + ADMIN_LOGIN_WINDOW_MS
}

// ---------- Admin panel sign-in (username + password) ----------
// Deliberately separate from the OTP flow below: the panel is reached with
// credentials from the environment, not with a code sent to a phone.
router.post('/admin-login', async (req, res) => {
  const username = String(req.body?.username ?? '').trim()
  const password = String(req.body?.password ?? '')
  const ip = getClientIp(req)

  if (!ADMIN_PASSWORD) {
    return res.status(503).json({
      message: 'ورود با نام کاربری غیرفعال است. ADMIN_PASSWORD را در فایل .env تنظیم کنید.',
    })
  }
  if (!username || !password) {
    return res.status(400).json({ message: 'نام کاربری و رمز عبور الزامی است' })
  }

  const blockedFor = loginBlockedFor(ip)
  if (blockedFor) {
    return res.status(429).json({
      message: `تعداد تلاش‌های ناموفق زیاد بود. ${Math.ceil(blockedFor / 60)} دقیقه دیگر تلاش کنید.`,
    })
  }

  // The IP whitelist guards the panel however it is entered, so it is checked
  // before the credentials rather than after.
  if (!(await isIpAllowed(req))) {
    return res.status(403).json({
      message: `دسترسی از این IP (${ip}) مجاز نیست. لطفا IP خود را در لیست مجاز پنل ثبت کنید.`,
    })
  }

  // Both halves are always compared, so a valid username is not distinguishable
  // from an invalid one by how long the answer takes.
  const okUser = secretEquals(username, ADMIN_USERNAME)
  const okPass = secretEquals(password, ADMIN_PASSWORD)
  if (!okUser || !okPass) {
    // Not the .env admin: a staff account (routes/staff.js), by its username and bcrypt
    // password. A disabled account has its role taken back to USER, so it is not found.
    const staff = await prisma.user.findFirst({ where: { email: username.toLowerCase(), role: { in: STAFF_ROLES }, password: { not: null } } })
    if (staff && (await bcrypt.compare(password, staff.password))) {
      adminLoginAttempts.delete(ip)
      setSessionCookies(res, staff)
      return res.json({ user: publicUser(staff) })
    }
    noteFailedLogin(ip)
    return res.status(401).json({ message: 'نام کاربری یا رمز عبور اشتباه است' })
  }

  adminLoginAttempts.delete(ip)

  // The credentials live in the environment; this row only carries the id the
  // token is signed against. `upsert` also repairs a row that was demoted or
  // renamed, so the panel cannot lock itself out.
  const user = await prisma.user.upsert({
    where: { email: ADMIN_ACCOUNT_EMAIL },
    update: { role: 'ADMIN' },
    create: { name: username, email: ADMIN_ACCOUNT_EMAIL, role: 'ADMIN' },
  })

  setSessionCookies(res, user)
  res.json({ user: publicUser(user) })
})

// ---------- Sign out (this site only) ----------
// Checkout's «change number» uses this. A full sign-out, from the dashboard or
// /admin, is /api/auth/sso/logout, which ends the SSO session too.
router.post('/logout', (req, res) => {
  clearSessionCookies(res)
  res.json({ ok: true })
})

/**
 * The site's "my panel" link, a navigation, so it always redirects, never JSON.
 *  - not signed in: the panel itself;
 *  - signed in through the SSO: the panel's login, which continues the SSO session;
 *  - signed in by checkout's SMS code (no SSO session): a one-time SSO ticket opens
 *    the SSO session and lands on that same login, so there is no second sign-in;
 *  - anything that fails along the way: the panel's login page.
 *
 * The ticket always returns to PANEL_SIGN_IN, whatever NEXT_PUBLIC_USER_PANEL_URL
 * says: the SSO sends a ticket only back to an address registered there, and this is
 * the panel's own (its OAuth client's post-logout address).
 */
const PANEL_SIGN_IN = 'https://panel.kiawosch.com/login?sso=1'

router.get('/panel', async (req, res) => {
  const panel = (process.env.NEXT_PUBLIC_USER_PANEL_URL || 'https://panel.kiawosch.com').replace(/\/+$/, '')
  let user = null
  let via = null
  try {
    via = jwt.verify(readCookie(req, SESSION_COOKIE), JWT_SECRET).via
    user = await sessionUser(req)
  } catch {
    user = null
  }
  if (!user) return res.redirect(panel)
  if (via !== 'otp') return res.redirect(`${panel}/login?sso=1`)
  if (!user.ssoId) return res.redirect(`${panel}/login`)
  try {
    const ticket = await createSignInTicket(user.ssoId)
    return res.redirect(signInTicketUrl(ticket, PANEL_SIGN_IN))
  } catch (e) {
    console.warn('[sso] sign-in ticket not issued:', e.message)
    return res.redirect(`${panel}/login`)
  }
})

router.get('/me', authRequired, async (req, res) => {
  // req.user is already live: the SSO's name and phone, the portal's profile (lib/sso-account.js).
  // `permissions`: the /admin sections this session may open (lib/roles.js); empty for a student.
  res.json({
    ...publicUser(req.user),
    phoneVerified: Boolean(req.user.phoneVerified),
    permissions: await panelPermissions(req),
    clientIp: getClientIp(req),
  })
})

// ---------- Update Profile ----------
// Nothing is stored here: the name goes to the SSO, the details to the portal,
// and the answer is read back from them. The phone is changed in the panel only.
router.put('/me', authRequired, async (req, res) => {
  const { name, nationalCode } = req.body || {}
  if (!req.user.ssoId) return res.status(400).json({ message: 'این حساب به سامانه هویت متصل نیست' })

  if (nationalCode !== undefined && nationalCode !== null && nationalCode !== '' && !isValidNationalCode(nationalCode)) {
    return res.status(400).json({ message: 'کد ملی وارد شده معتبر نیست' })
  }

  if (name) await syncSsoName(req.user.ssoId, String(name))
  // The portal keeps the one copy of these (services/panel.js); what it kept wins,
  // e.g. a national code already set there is not replaced from here.
  if (!(await saveProfile(req.user.ssoId, req.body))) {
    return res.status(503).json({ message: 'ذخیره‌ی اطلاعات در پنل ممکن نشد؛ دوباره تلاش کنید' })
  }
  const user = await withIdentity(req.user)
  res.json({ ...publicUser(user), phoneVerified: user.phoneVerified })
})

// ---------- Trade platform KYC prefill ----------
// Best-effort pull from trade.kiawosch.com by the caller's own phone, used only
// to prefill the checkout form client-side. Never persists anything here, and
// never fails the request — absence just means nothing to prefill.
router.get('/trade-profile', authRequired, async (req, res) => {
  const profile = await lookupTradeProfile(req.user.phone)
  res.json({ profile })
})

// ---------- Admin: List All Users / Students ----------
router.get('/admin/users', authRequired, allow('users'), async (req, res) => {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      createdAt: true,
      orders: {
        where: { status: 'PAID' },
        select: { id: true, total: true, createdAt: true },
      },
    },
  })

  const enriched = users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    createdAt: u.createdAt,
    paidOrdersCount: u.orders.length,
    totalSpent: u.orders.reduce((sum, o) => sum + o.total, 0),
  }))

  res.json(enriched)
})

// ---------- Public IP & VPN Detection Endpoint ----------
router.get('/my-ip', (req, res) => {
  res.json({ ip: getClientIp(req) })
})

router.get('/check-vpn', async (req, res) => {
  const clientIp = getClientIp(req).replace(/^::ffff:/, '').trim()
  const simVpn = req.query.simVpn === '1' || req.query.simVpn === 'true'

  // If simulation mode requested
  if (simVpn) {
    return res.json({
      isIran: false,
      isVpn: true,
      ip: clientIp || '54.36.12.98',
      country: 'DE',
      countryName: 'Germany (VPN Detected)',
      message: 'فیلترشکن شما روشن است. لطفاً آن را خاموش کنید.',
    })
  }

  // Localhost or private networks
  if (!clientIp || ['127.0.0.1', '::1', 'localhost'].includes(clientIp) || clientIp.startsWith('192.168.') || clientIp.startsWith('10.')) {
    return res.json({
      isIran: true,
      isVpn: false,
      ip: clientIp || '127.0.0.1',
      country: 'IR',
      countryName: 'Iran (Localhost/Dev)',
      message: 'اتصال مستقیم با IP ایران برقرار است.',
    })
  }

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 2500)
    const geoRes = await fetch(`http://ip-api.com/json/${clientIp}?fields=status,message,country,countryCode,query`, {
      signal: controller.signal,
    })
    clearTimeout(timeout)
    const geo = await geoRes.json()

    if (geo.status === 'success') {
      const isIran = geo.countryCode === 'IR'
      return res.json({
        isIran,
        isVpn: !isIran,
        ip: geo.query || clientIp,
        country: geo.countryCode,
        countryName: geo.country,
        message: isIran ? 'IP معتبر ایران شناسایی شد.' : 'فیلترشکن یا IP خارجی شناسایی شد.',
      })
    }
  } catch (err) {
    // Fallback if geo API is unreachable
  }

  // Default fallback
  res.json({
    isIran: true,
    isVpn: false,
    ip: clientIp,
    country: 'IR',
    countryName: 'Iran',
    message: 'اتصال برقرار است.',
  })
})

export default router
