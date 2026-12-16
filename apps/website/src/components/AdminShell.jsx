'use client'

import { useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { PanelRoleContext } from '@/admin/PanelRole.jsx'
import { api, clearSession } from '@/lib/api.js'
import NavLink from '@/components/NavLink.jsx'
import {
  FiGrid,
  FiTrendingUp,
  FiFileText,
  FiShoppingBag,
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
  FiBarChart2,
  FiUserCheck,
  FiLink,
  FiPieChart,
} from 'react-icons/fi'

// Each page and who may open it (server lib/roles.js): an editor works on content, an
// analyst reads the «الان وقتشه» report; the admin sees everything.
const NAV = [
  { href: '/admin', exact: true, Icon: FiGrid, label: 'داشبورد', roles: ['ADMIN'] },
  { href: '/admin/articles', Icon: FiFileText, label: 'مقالات', roles: ['ADMIN'] },
  { href: '/admin/orders', Icon: FiShoppingBag, label: 'سفارش‌ها', roles: ['ADMIN'] },
  { href: '/admin/checkout-errors', Icon: FiAlertTriangle, label: 'خطاهای پرداخت', roles: ['ADMIN'] },
  { href: '/admin/messages', Icon: FiMessageSquare, label: 'پیام‌ها', roles: ['ADMIN'] },
  { href: '/admin/notifications', Icon: FiBell, label: 'اطلاعیه‌ها', roles: ['ADMIN'] },
  { href: '/admin/instructors', Icon: FiAward, label: 'مدرسین', roles: ['ADMIN', 'EDITOR'] },
  { href: '/admin/students', Icon: FiVideo, label: 'دانشجویان', roles: ['ADMIN', 'EDITOR'] },
  { href: '/admin/instructor-report', Icon: FiBarChart2, label: 'گزارش الان وقتشه', roles: ['ADMIN', 'ANALYST'] },
  { href: '/admin/page-report', Icon: FiTrendingUp, label: 'بازدید صفحات و کمپین‌ها', roles: ['ADMIN', 'ANALYST'] },
  { href: '/admin/links', Icon: FiLink, label: 'لینک‌های کوتاه', roles: ['ADMIN', 'ANALYST'] },
  { href: '/admin/link-report', Icon: FiPieChart, label: 'گزارش لینک‌های کوتاه', roles: ['ADMIN', 'ANALYST'] },
  { href: '/admin/questionnaires', Icon: FiClipboard, label: 'پرسشنامه‌ها', roles: ['ADMIN'] },
  { href: '/admin/users', Icon: FiUsers, label: 'کاربران', roles: ['ADMIN'] },
  { href: '/admin/staff', Icon: FiUserCheck, label: 'همکاران و تاریخچه', roles: ['ADMIN'] },
  { href: '/admin/coupons', Icon: FiTag, label: 'کدهای تخفیف', roles: ['ADMIN'] },
  { href: '/admin/settings', Icon: FiSettings, label: 'تنظیمات', roles: ['ADMIN'] },
]
const PANEL_ROLES = ['ADMIN', 'EDITOR', 'ANALYST']

/** Whether `role` may open `path`: the most specific nav entry that covers it decides. */
function mayOpen(role, path) {
  const entry = NAV.filter((n) => (n.exact ? path === n.href : path === n.href || path.startsWith(`${n.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]
  return !entry || entry.roles.includes(role)
}

export default function AdminShell({ children }) {
  const router = useRouter()
  const pathname = usePathname()
  const [role, setRole] = useState(null)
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
        if (PANEL_ROLES.includes(me.role)) {
          setRole(me.role)
          setAuthed(true)
          return
        }
        // Signed in, just not an admin (a student's SSO session): the admin login,
        // whose password sign-in replaces that session.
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

  // A staff account that lands on a page it may not use goes to its first page.
  useEffect(() => {
    if (!role || mayOpen(role, pathname)) return
    const first = NAV.find((n) => n.roles.includes(role))
    if (first) router.replace(first.href)
  }, [role, pathname, router])

  const links = NAV.filter((n) => role && n.roles.includes(role))

  async function logout() {
    await clearSession()
    router.replace('/admin/login')
  }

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

            {links.map(({ href, exact, Icon, label }) => (
              <NavLink key={href} href={href} exact={exact} onClick={() => setMobileOpen(false)}>
                <Icon /> {label}
              </NavLink>
            ))}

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
        {links.map(({ href, exact, Icon, label }) => (
          <NavLink key={href} href={href} exact={exact}>
            <Icon /> {label}
          </NavLink>
        ))}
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
        <PanelRoleContext.Provider value={role}>
          {mayOpen(role, pathname) ? children : null}
        </PanelRoleContext.Provider>
      </div>
    </div>
  )
}
