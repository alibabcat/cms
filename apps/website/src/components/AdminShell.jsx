'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api, clearSession } from '@/lib/api.js'
import NavLink from '@/components/NavLink.jsx'
import {
  FiGrid,
  FiFileText,
  FiShoppingBag,
  FiUsers,
  FiTag,
  FiSettings,
  FiArrowRight,
  FiLogOut,
  FiMenu,
  FiX,
  FiHeadphones,
  FiMessageSquare,
  FiBell,
  FiAward,
  FiVideo,
  FiAlertTriangle,
  FiClipboard,
} from 'react-icons/fi'

export default function AdminShell({ children }) {
  const router = useRouter()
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
        if (me.role === 'ADMIN') {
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

            <NavLink href="/admin" exact onClick={() => setMobileOpen(false)}>
              <FiGrid /> داشبورد
            </NavLink>
            <NavLink href="/admin/articles" onClick={() => setMobileOpen(false)}>
              <FiFileText /> مقالات
            </NavLink>
            <NavLink href="/admin/orders" onClick={() => setMobileOpen(false)}>
              <FiShoppingBag /> سفارش‌ها
            </NavLink>
            <NavLink href="/admin/checkout-errors" onClick={() => setMobileOpen(false)}>
              <FiAlertTriangle /> خطاهای پرداخت
            </NavLink>
            <NavLink href="/admin/tickets" onClick={() => setMobileOpen(false)}>
              <FiHeadphones /> تیکت‌ها
            </NavLink>
            <NavLink href="/admin/messages" onClick={() => setMobileOpen(false)}>
              <FiMessageSquare /> پیام‌ها
            </NavLink>
            <NavLink href="/admin/notifications" onClick={() => setMobileOpen(false)}>
              <FiBell /> اطلاعیه‌ها
            </NavLink>
            <NavLink href="/admin/instructors" onClick={() => setMobileOpen(false)}>
              <FiAward /> مدرسین
            </NavLink>
            <NavLink href="/admin/students" onClick={() => setMobileOpen(false)}>
              <FiVideo /> دانشجویان
            </NavLink>
            <NavLink href="/admin/questionnaires" onClick={() => setMobileOpen(false)}>
              <FiClipboard /> پرسشنامه‌ها
            </NavLink>
            <NavLink href="/admin/users" onClick={() => setMobileOpen(false)}>
              <FiUsers /> کاربران
            </NavLink>
            <NavLink href="/admin/coupons" onClick={() => setMobileOpen(false)}>
              <FiTag /> کدهای تخفیف
            </NavLink>
            <NavLink href="/admin/settings" onClick={() => setMobileOpen(false)}>
              <FiSettings /> تنظیمات
            </NavLink>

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
        <NavLink href="/admin" exact>
          <FiGrid /> داشبورد
        </NavLink>
        <NavLink href="/admin/articles">
          <FiFileText /> مقالات
        </NavLink>
        <NavLink href="/admin/orders">
          <FiShoppingBag /> سفارش‌ها
        </NavLink>
        <NavLink href="/admin/checkout-errors">
          <FiAlertTriangle /> خطاهای پرداخت
        </NavLink>
        <NavLink href="/admin/tickets">
          <FiHeadphones /> تیکت‌ها
        </NavLink>
        <NavLink href="/admin/messages">
          <FiMessageSquare /> پیام‌ها
        </NavLink>
        <NavLink href="/admin/notifications">
          <FiBell /> اطلاعیه‌ها
        </NavLink>
        <NavLink href="/admin/instructors">
          <FiAward /> مدرسین
        </NavLink>
        <NavLink href="/admin/students">
          <FiVideo /> دانشجویان
        </NavLink>
        <NavLink href="/admin/questionnaires">
          <FiClipboard /> پرسشنامه‌ها
        </NavLink>
        <NavLink href="/admin/users">
          <FiUsers /> کاربران
        </NavLink>
        <NavLink href="/admin/coupons">
          <FiTag /> کدهای تخفیف
        </NavLink>
        <NavLink href="/admin/settings">
          <FiSettings /> تنظیمات
        </NavLink>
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
        {children}
      </div>
    </div>
  )
}
