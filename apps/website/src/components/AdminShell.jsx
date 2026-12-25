'use client'

import { useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { PanelRoleContext } from '@/admin/PanelRole.jsx'
import { api, signOut } from '@/lib/api.js'
import NavLink from '@/components/NavLink.jsx'
import { ScrollArea } from '@/components/ui/scroll-area.jsx'
import {
  FiGrid,
  FiTrendingUp,
  FiFileText,
  FiShoppingBag,
  FiUser,
  FiUsers,
  FiTag,
  FiSettings,
  FiArrowRight,
  FiLogOut,
  FiMenu,
  FiX,
  FiMessageSquare,
  FiBell,
  FiAward,
  FiVideo,
  FiAlertTriangle,
  FiClipboard,
  FiUserCheck,
  FiLink,
  FiShield,
  FiThermometer,
  FiSliders,
  FiList,
  FiCalendar,
} from 'react-icons/fi'

// Each page and the permission that opens it (server lib/roles.js PERMISSIONS); the
// admin holds them all. A list opens the page for any one of them. A page with no
// `perm` is the admin's alone.
const NAV = [
  { href: '/admin', exact: true, Icon: FiGrid, label: 'داشبورد', perm: 'dashboard' },
  { href: '/admin/articles', Icon: FiFileText, label: 'مقالات', perm: 'articles' },
  { href: '/admin/orders', Icon: FiShoppingBag, label: 'سفارش‌ها', perm: 'orders' },
  { href: '/admin/checkout-errors', Icon: FiAlertTriangle, label: 'خطاهای پرداخت', perm: 'checkout-errors' },
  { href: '/admin/messages', Icon: FiMessageSquare, label: 'پیام‌ها', perm: 'messages' },
  { href: '/admin/notifications', Icon: FiBell, label: 'اطلاعیه‌ها', perm: 'notifications' },
  { href: '/admin/instructors', Icon: FiAward, label: 'مدرسین', perm: 'instructors' },
  { href: '/admin/students', Icon: FiVideo, label: 'دانشجویان', perm: 'students' },
  // Page visits and short links, one tab each (admin/AdminReports.jsx).
  { href: '/admin/reports', Icon: FiTrendingUp, label: 'گزارش‌ها', perm: ['page-report', 'link-report'] },
  { href: '/admin/links', Icon: FiLink, label: 'لینک‌های کوتاه', perm: 'links' },
  // The public links page at /<address>, e.g. /kia-links (admin/AdminLinksPage.jsx).
  { href: '/admin/links-page', Icon: FiList, label: 'صفحه لینک‌ها' },
  { href: '/admin/questionnaires', Icon: FiClipboard, label: 'پرسشنامه‌ها', perm: 'questionnaires' },
  { href: '/admin/leads', Icon: FiThermometer, label: 'لیدهای داغ', perm: 'leads' },
  { href: '/admin/lead-scoring', Icon: FiSliders, label: 'تنظیمات امتیاز لید', perm: 'lead-scoring' },
  { href: '/admin/users', Icon: FiUsers, label: 'کاربران', perm: 'users' },
  { href: '/admin/panel-users', Icon: FiShield, label: 'کاربران پنل' },
  { href: '/admin/staff', Icon: FiUserCheck, label: 'همکاران و تاریخچه' },
  { href: '/admin/coupons', Icon: FiTag, label: 'کدهای تخفیف', perm: 'coupons' },
  { href: '/admin/schedule', Icon: FiCalendar, label: 'رویدادهای پیش‌رو', perm: 'schedule' },
  { href: '/admin/settings', Icon: FiSettings, label: 'تنظیمات' },
]

const allowed = (access, entry) =>
  entry.perm ? [].concat(entry.perm).some((p) => access.permissions.includes(p)) : access.role === 'ADMIN'

/** Whether `access` may open `path`: the most specific nav entry that covers it decides. */
function mayOpen(access, path) {
  const entry = NAV.filter((n) => (n.exact ? path === n.href : path === n.href || path.startsWith(`${n.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]
  return !entry || allowed(access, entry)
}

export default function AdminShell({ children }) {
  const router = useRouter()
  const pathname = usePathname()
  // { role, permissions } from /auth/me, once the server has answered.
  const [access, setAccess] = useState(null)
  // Who is signed in, for the menu. A staff account's email is its username.
  const [userName, setUserName] = useState('')
  // The address the server sees them on, the one the panel's IP whitelist checks.
  const [clientIp, setClientIp] = useState('')
  const [mobileOpen, setMobileOpen] = useState(false)
  // The session is an HttpOnly cookie the page cannot see, so the check runs
  // after mount; `authed` stays null until the server has answered.
  const [authed, setAuthed] = useState(null)

  // Only the server knows who the cookie belongs to. Ask it, and let it decide.
  useEffect(() => {
    let cancelled = false

    async function check() {
      try {
        const me = await api.get('/auth/me')
        if (cancelled) return
        if (me.permissions?.length) {
          setAccess({ role: me.role, permissions: me.permissions })
          setUserName(me.name || me.phone || me.email || '')
          setClientIp((me.clientIp || '').replace(/^::ffff:/, ''))
          setAuthed(true)
          return
        }
        // Signed in without panel access (a student's SSO session): the admin login,
        // which says so and offers the other sign-ins.
        router.replace('/admin/login')
      } catch {
        if (cancelled) return
        // Not signed in, expired, or demoted since sign-in.
        router.replace('/admin/login')
      }
    }

    check()
    return () => {
      cancelled = true
    }
  }, [router])

  // An account that lands on a page it may not use goes to its first page.
  useEffect(() => {
    if (!access || mayOpen(access, pathname)) return
    const first = NAV.find((n) => allowed(access, n))
    if (first) router.replace(first.href)
  }, [access, pathname, router])

  const links = access ? NAV.filter((n) => allowed(access, n)) : []

  // A «کاربر پنل» signs in through the SSO, so signing out must end that session too.
  const logout = () => signOut('/admin/login')

  const currentUser = (userName || clientIp) && (
    <div className="admin-user">
      <FiUser />
      <div className="admin-user-text">
        {userName && <bdi title={userName}>{userName}</bdi>}
        {clientIp && <small dir="ltr" title={clientIp}>IP: {clientIp}</small>}
      </div>
    </div>
  )

  if (!authed) return null

  return (
    <div className="admin-layout">
      {/* Mobile Top Header with Hamburger Button */}
      <header className="admin-mobile-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img
            src="/uploads/kiawosch.png"
            alt="کیاوش"
            style={{ width: 30, height: 30, objectFit: 'contain' }}
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
          <strong style={{ fontSize: 15 }}>پنل مدیریت کیاوش</strong>
        </div>
        <button
          type="button"
          className="btn-icon"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="منو مدیریت"
          style={{ width: 36, height: 36 }}
        >
          {mobileOpen ? <FiX size={18} /> : <FiMenu size={18} />}
        </button>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="admin-mobile-drawer">
          <div className="admin-mobile-backdrop" onClick={() => setMobileOpen(false)} />
          <nav className="admin-mobile-nav">
            <div className="row-between" style={{ marginBottom: 20, paddingBottom: 12, borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <img src="/uploads/kiawosch.png" alt="کیاوش" style={{ width: 28, height: 28, objectFit: 'contain' }} />
                <span style={{ fontSize: 15, fontWeight: 900 }}>منوی مدیریت</span>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setMobileOpen(false)}
                style={{ width: 30, height: 30 }}
              >
                <FiX size={16} />
              </button>
            </div>

            {currentUser}
            <ScrollArea className="admin-nav-scroll">
              <div className="admin-nav-links">
                {links.map(({ href, exact, Icon, label }) => (
                  <NavLink key={href} href={href} exact={exact} onClick={() => setMobileOpen(false)}>
                    <Icon /> {label}
                  </NavLink>
                ))}
              </div>
            </ScrollArea>

            <div style={{ marginTop: 'auto', paddingTop: 20, borderTop: '1px solid rgba(255, 255, 255, 0.1)' }}>
              <NavLink href="/" style={{ fontSize: 13 }} onClick={() => setMobileOpen(false)}>
                <FiArrowRight /> بازگشت به سایت
              </NavLink>
              <button onClick={logout} className="btn btn-danger btn-sm mt-2" style={{ width: '100%', justifyContent: 'center' }}>
                <FiLogOut /> خروج از حساب
              </button>
            </div>
          </nav>
        </div>
      )}

      {/* Desktop Navigation Sidebar */}
      <aside className="admin-side">
        <div className="logo" style={{ marginBottom: 26 }}>
          <img
            src="/uploads/kiawosch.png"
            alt="کیاوش"
            style={{ width: 34, height: 34, objectFit: 'contain' }}
            onError={(e) => {
              e.currentTarget.style.display = 'none'
              if (e.currentTarget.nextElementSibling) {
                e.currentTarget.nextElementSibling.style.display = 'grid'
              }
            }}
          />
          <span className="logo-badge" style={{ display: 'none' }}>ک</span>
          <span style={{ fontSize: 16 }}>پنل مدیریت</span>
        </div>
        {currentUser}
        <ScrollArea className="admin-nav-scroll">
          <div className="admin-nav-links">
            {links.map(({ href, exact, Icon, label }) => (
              <NavLink key={href} href={href} exact={exact}>
                <Icon /> {label}
              </NavLink>
            ))}
          </div>
        </ScrollArea>
        <div style={{ marginTop: 'auto', paddingTop: 20 }}>
          <NavLink href="/" style={{ fontSize: 13 }}>
            <FiArrowRight /> بازگشت به سایت
          </NavLink>
          <button onClick={logout} className="btn btn-danger btn-sm mt-2" style={{ width: '100%' }}>
            <FiLogOut /> خروج از حساب
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <PanelRoleContext.Provider value={access}>
          {mayOpen(access, pathname) ? children : null}
        </PanelRoleContext.Provider>
      </div>
    </div>
  )
}
