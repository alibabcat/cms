'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from '@/components/HoverPrefetchLink.jsx'
import { usePathname } from 'next/navigation'
import NavLink from './NavLink.jsx'
import { api, AUTH_EVENT } from '@/lib/api.js'
import { USER_PANEL_ENTRY } from '@/lib/userPanel.js'
import { FiSun, FiMoon, FiMenu, FiX, FiUser, FiLogIn, FiUsers } from 'react-icons/fi'

const links = [
  { href: '/', label: 'خانه' },
  { href: '/gatherings', label: 'دورهمی' },
  { href: '/courses', label: 'دوره‌ها' },
  { href: '/articles', label: 'مقالات' },
  { href: '/about', label: 'درباره ما' },
  { href: '/contact', label: 'تماس با ما' },
]

const SILENT_TRIED_KEY = 'sso:silentTried'

/**
 * Signed out here but maybe signed in at the SSO (the panel, another site): one hop
 * through it with prompt=none brings the visitor back signed in, or back as they were
 * if not. Once per tab, so a visitor with no SSO session is never bounced again.
 */
function trySilentSignIn() {
  if (window.location.pathname.startsWith('/login')) return
  try {
    if (sessionStorage.getItem(SILENT_TRIED_KEY)) return
    sessionStorage.setItem(SILENT_TRIED_KEY, '1')
  } catch {
    return // no storage, no loop guard: don't try
  }
  const next = window.location.pathname + window.location.search
  window.location.replace(`/api/auth/sso/start?prompt=none&next=${encodeURIComponent(next)}`)
}

/** `ctaHref`: the featured course, from the site layout (the course list lives in the ERP). */
export default function Header({ ctaHref = '/courses' }) {
  const [open, setOpen] = useState(false)
  const [logoUrl, setLogoUrl] = useState('/uploads/kiawosch.png')
  const [user, setUser] = useState(null)
  // Starts at the server-rendered default (light); public/theme-bootstrap.js
  // has already applied a stored choice to <html> before paint, and the effect
  // below syncs this state to it after hydration.
  const [theme, setTheme] = useState('light')
  const pathname = usePathname()
  // «ورود» brings the visitor back to the page they were on once signed in.
  const loginHref = pathname && pathname !== '/' && !pathname.startsWith('/login') ? `/login?redirect=${encodeURIComponent(pathname)}` : '/login'

  useEffect(() => {
    let stored = null
    try {
      stored = localStorage.getItem('theme-choice')
    } catch {}
    if (stored === 'dark') setTheme('dark')
  }, [])

  // Close mobile menu on page change
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  // The session is an HttpOnly cookie, so only the API can say who is signed in.
  const syncUser = useCallback(() => {
    api.get('/auth/me')
      .then((u) => setUser(u))
      .catch((err) => {
        setUser(null)
        if (err.status === 401) trySilentSignIn()
      })
  }, [])

  useEffect(() => {
    api.get('/settings').then((s) => {
      if (s.logoUrl) setLogoUrl(s.logoUrl)
    }).catch(() => {})

    syncUser()
  }, [pathname, syncUser])

  // Signing in without navigating — checkout proving a phone number in place —
  // changes no route, so the effect above never re-runs. `storage` covers the
  // same person signing in or out in another tab.
  useEffect(() => {
    window.addEventListener(AUTH_EVENT, syncUser)
    window.addEventListener('storage', syncUser)
    return () => {
      window.removeEventListener(AUTH_EVENT, syncUser)
      window.removeEventListener('storage', syncUser)
    }
  }, [syncUser])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  // Only a real press is remembered — see theme-bootstrap.js for why.
  function toggleTheme() {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark'
      try {
        localStorage.setItem('theme-choice', next)
      } catch {}
      return next
    })
  }

  return (
    <>
      <header
        className="header"
        style={{ backdropFilter: 'blur(28px) saturate(210%)', WebkitBackdropFilter: 'blur(28px) saturate(210%)' }}
      >
      <div className="container header-inner">
        {/* Right side: Logo */}
        <div className="header-right">
          <Link href="/" className="logo">
            <img
              src={logoUrl || '/uploads/kiawosch.png'}
              alt="لوگو کیاوش"
              className="logo-img"
              onError={(e) => {
                e.currentTarget.style.display = 'none'
                if (e.currentTarget.nextElementSibling) {
                  e.currentTarget.nextElementSibling.style.display = 'grid'
                }
              }}
            />
            <span className="logo-badge" style={{ display: 'none' }}>ک</span>
          </Link>
        </div>

        {/* Center: Desktop Navigation Links */}
        <div className="header-center">
          <nav className="nav">
            {links.map((l) => (
              <NavLink
                key={l.href}
                href={l.href}
                exact={l.href === '/'}
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Left side: User Profile, Theme Switcher & Actions */}
        <div className="header-left">
          <button
            type="button"
            onClick={toggleTheme}
            className="btn-icon"
            title={theme === 'dark' ? 'تغییر به حالت روز' : 'تغییر به حالت شب'}
            aria-label="Toggle Theme"
          >
            {theme === 'dark' ? <FiSun /> : <FiMoon />}
          </button>

          {user ? (
            <a href={USER_PANEL_ENTRY} className="btn btn-outline btn-sm desktop-only-btn">
              <FiUser /> {user.name?.split(' ')[0] || 'حساب کاربری'}
            </a>
          ) : (
            <Link href={loginHref} className="btn btn-outline btn-sm desktop-only-btn">
              <FiLogIn /> ورود / عضویت
            </Link>
          )}

          <Link href={ctaHref} className="btn btn-gold btn-sm desktop-only-btn">
            ثبت‌نام دوره
          </Link>

          <button
            type="button"
            className="menu-btn"
            onClick={() => setOpen(!open)}
            aria-label="Toggle Menu"
            aria-expanded={open}
          >
            {open ? <FiX size={22} /> : <FiMenu size={22} />}
          </button>
        </div>
      </div>
      </header>

      {/* Mobile Slide-down Menu Dropdown */}
      {open && (
        <div className="mobile-menu-wrap">
          <div
            className="mobile-menu-backdrop"
            onClick={() => setOpen(false)}
          />
          <nav
            className="mobile-menu container"
            style={{ backdropFilter: 'blur(28px) saturate(150%)', WebkitBackdropFilter: 'blur(28px) saturate(150%)' }}
          >
            <div className="mobile-menu-links">
              {links.map((l) => (
                <NavLink
                  key={l.href}
                  href={l.href}
                  exact={l.href === '/'}
                  className="mobile-nav-link"
                  onClick={() => setOpen(false)}
                >
                  {l.label}
                </NavLink>
              ))}
            </div>

            <div className="mobile-menu-footer">
              {user ? (
                <a
                  href={USER_PANEL_ENTRY}
                  className="btn btn-outline btn-sm"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => setOpen(false)}
                >
                  <FiUser /> پنل کاربری ({user.name?.split(' ')[0] || 'دانشجو'})
                </a>
              ) : (
                <Link
                  href={loginHref}
                  className="btn btn-outline btn-sm"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => setOpen(false)}
                >
                  <FiLogIn /> ورود به حساب / عضویت
                </Link>
              )}

              <Link
                href={ctaHref}
                className="btn btn-gold btn-sm"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => setOpen(false)}
              >
                <FiUsers /> ثبت‌نام دوره
              </Link>
            </div>
          </nav>
        </div>
      )}
    </>
  )
}
