'use client'

import { useState } from 'react'
import Link from '@/components/HoverPrefetchLink.jsx'
import { USER_PANEL_URL } from '@/lib/userPanel.js'
import {
  FiExternalLink,
  FiShield,
  FiLock,
  FiCheckCircle,
  FiGlobe,
  FiTrendingUp,
  FiPhone,
  FiMail,
  FiMapPin,
} from 'react-icons/fi'
import VpnGuardModal from './VpnGuardModal.jsx'
import { ConsentSettingsLink } from './ConsentBanner.jsx'

// The badges' pages come from /admin/settings (enamadUrl, zibalTrustUrl), passed in by
// the server layouts; the client error page has no settings and keeps these defaults.
const DEFAULT_ENAMAD_URL = process.env.NEXT_PUBLIC_ENAMAD_URL || 'https://trustseal.enamad.ir'
const DEFAULT_ZIBAL_TRUST_URL = process.env.NEXT_PUBLIC_ZIBAL_TRUST_URL || 'https://zibal.ir/trust'

export default function Footer({ enamadUrl, zibalTrustUrl } = {}) {
  const [vpnModal, setVpnModal] = useState({
    isOpen: false,
    targetUrl: '',
    targetTitle: '',
  })

  const ENAMAD_URL = enamadUrl || DEFAULT_ENAMAD_URL
  const ZIBAL_TRUST_URL = zibalTrustUrl || DEFAULT_ZIBAL_TRUST_URL

  function handleOpenTrustBadge(targetUrl, targetTitle) {
    setVpnModal({
      isOpen: true,
      targetUrl,
      targetTitle,
    })
  }

  return (
    <>
      <footer className="footer">
        <div className="container">
          {/* 1. Ecosystem & Network Banner (هدایت به ۲ سایت دیگر گروه کیاوش با لوگوی اختصاصی) */}
          <div className="footer-ecosystem-banner">
            <div className="footer-ecosystem-content">
              <div className="footer-ecosystem-text">
                <span className="badge badge-gold" style={{ marginBottom: 6 }}>
                  اکوسیستم و سامانه‌های رسمی کیاوش
                </span>
                <h4 style={{ fontSize: 17, fontWeight: 900, marginTop: 6, color: 'var(--text)' }}>
                  پورتال‌های تخصصی گروه آموزشی کیاوش
                </h4>
                <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                  برای ورود به پورتال اصلی یا پلتفرم معاملاتی، روی لوگوی هر سامانه کلیک کنید:
                </p>
              </div>

              {/* 2 Official Branded Logo Cards */}
              <div className="footer-ecosystem-cards">
                {/* Logo 1: kiawosch.com */}
                <a
                  href={USER_PANEL_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="footer-ecosystem-card"
                  title="ورود به وب‌سایت اصلی و سامانه جامع کیاوش (kiawosch.com)"
                >
                  <div
                    className="footer-ecosystem-logo-box"
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 10,
                      background: 'linear-gradient(135deg, rgba(13, 109, 77, 0.2), rgba(7, 84, 58, 0.05))',
                      border: '1.5px solid var(--green)',
                      display: 'grid',
                      placeItems: 'center',
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    <img
                      src="/uploads/kiawosch.png"
                      alt="لوگو سامانه کیاوش"
                      style={{ width: 32, height: 32, objectFit: 'contain' }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <strong style={{ fontSize: 13.5, color: 'var(--text)' }}>KIAWOSCH</strong>
                      <FiExternalLink size={12} style={{ color: 'var(--green)', flexShrink: 0 }} />
                    </div>
                    <span className="muted footer-ecosystem-subtext">
                      سامانه جامع کیاوش
                    </span>
                  </div>
                </a>

                {/* Logo 2: trade.kiawosch.com */}
                <a
                  href="https://trade.kiawosch.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="footer-ecosystem-card"
                  title="ورود به پلتفرم و آکادمی ترید کیاوش (trade.kiawosch.com)"
                >
                  <div
                    className="footer-ecosystem-logo-box"
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 10,
                      background: 'linear-gradient(135deg, rgba(47, 191, 143, 0.2), rgba(5, 150, 105, 0.05))',
                      border: '1.5px solid var(--green)',
                      display: 'grid',
                      placeItems: 'center',
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    <img
                      src="/uploads/kiawosch-trade.png"
                      alt="لوگو آکادمی ترید کیاوش"
                      style={{ width: 32, height: 32, objectFit: 'contain' }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <strong style={{ fontSize: 13.5, color: 'var(--text)' }}>TRADE</strong>
                      <FiExternalLink size={12} style={{ color: 'var(--green)', flexShrink: 0 }} />
                    </div>
                    <span className="muted footer-ecosystem-subtext">
                      پلتفرم و آکادمی ترید
                    </span>
                  </div>
                </a>
              </div>
            </div>
          </div>

          {/* 2. Main Footer Grid */}
          <div className="footer-grid">
            {/* Col 1: About & Info */}
            <div>
              <div className="logo" style={{ marginBottom: 12 }}>
                <img
                  src="/uploads/kiawosch.png"
                  alt="موسسه آموزشی کیاوش"
                  style={{ width: 36, height: 36, objectFit: 'contain' }}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
                <span>موسسه آموزشی کیاوش</span>
              </div>
              <p style={{ lineHeight: 2, fontSize: 13.5 }}>
                مهندسی ذهن یک معامله‌گر برنده؛ مسیر اصولی، علمی و عملیاتی معامله‌گری در بازارهای مالی بین‌المللی و طلای جهانی (XAUUSD) با منتورینگ و آموزش‌های تخصصی.
              </p>
            </div>

            {/* Col 2: Quick Links */}
            <div>
              <h4>دسترسی سریع</h4>
              <Link href="/gatherings">دورهمی کیاوش</Link>
              <Link href="/courses">دوره‌های آموزشی</Link>
              <Link href="/articles">مقالات و تحلیل‌ها</Link>
              <Link href="/about">درباره موسسه کیاوش</Link>
              <Link href="/contact">تماس و مشاوره رایگان</Link>
              <a href={USER_PANEL_URL}>ورود به پنل دانشجویی</a>
            </div>

            {/* Col 3: Contact Info */}
            <div>
              <h4>ارتباط با موسسه</h4>
              <p style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <FiMapPin style={{ color: 'var(--green)', flexShrink: 0 }} /> تهران، فرمانیه
              </p>
              <p dir="ltr" style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <FiPhone style={{ color: 'var(--green)', flexShrink: 0 }} /> ۰۲۱-۲۲۲۹۲۴۰۸
              </p>
              <p style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <FiMail style={{ color: 'var(--green)', flexShrink: 0 }} /> support@kiawosch.com
              </p>
            </div>

            {/* Col 4: Trust & Electronic Badges (Enamad & Zibal) */}
            <div>
              <h4>نمادهای اعتماد و پرداخت</h4>
              <p className="muted" style={{ fontSize: 12, marginBottom: 14 }}>
                پرداخت مطمئن از طریق شبکه شاپرک و درگاه زیبال با پروتکل امن SSL
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {/* Official Enamad Badge */}
                <div
                  onClick={() => handleOpenTrustBadge(ENAMAD_URL, 'نماد اعتماد الکترونیکی (اینماد)')}
                  className="card"
                  style={{
                    padding: '14px 10px',
                    cursor: 'pointer',
                    background: 'var(--card)',
                    border: '1px solid rgba(13, 109, 77, 0.35)',
                    borderRadius: 12,
                    textAlign: 'center',
                    transition: 'all 0.25s',
                    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.35)',
                  }}
                  title="استعلام نماد اعتماد الکترونیکی (نیازمند خاموش بودن VPN)"
                >
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 10,
                      background: '#ffffff',
                      border: '1px solid rgba(13, 109, 77, 0.3)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 8px',
                      overflow: 'hidden',
                      padding: 6,
                    }}
                  >
                    <img
                      src="/uploads/enamad.svg"
                      alt="نماد اعتماد الکترونیکی"
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      onError={(e) => {
                        e.target.style.display = 'none'
                        e.target.parentElement.innerHTML = '<span style="font-size: 18px; color: #111; font-weight: 900;">اینماد</span>'
                      }}
                    />
                  </div>
                  <strong style={{ fontSize: 12.5, display: 'block', color: 'var(--text)' }}>اینماد</strong>
                  <span style={{ fontSize: 10.5, color: 'var(--green)', display: 'block', marginTop: 2 }}>✓ نماد رسمی اعتماد</span>
                </div>

                {/* Official Zibal Badge */}
                <div
                  onClick={() => handleOpenTrustBadge(ZIBAL_TRUST_URL, 'درگاه پرداخت شاپرک زیبال')}
                  className="card"
                  style={{
                    padding: '14px 10px',
                    cursor: 'pointer',
                    background: 'var(--card)',
                    border: '1px solid rgba(47, 191, 143, 0.35)',
                    borderRadius: 12,
                    textAlign: 'center',
                    transition: 'all 0.25s',
                    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.35)',
                  }}
                  title="استعلام درگاه پرداخت معتمد زیبال (نیازمند خاموش بودن VPN)"
                >
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 10,
                      background: '#ffffff',
                      border: '1px solid rgba(47, 191, 143, 0.3)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 8px',
                      overflow: 'hidden',
                      padding: 6,
                    }}
                  >
                    <img
                      src="/uploads/zibal.svg"
                      alt="درگاه پرداخت زیبال"
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      onError={(e) => {
                        e.target.style.display = 'none'
                        e.target.parentElement.innerHTML = '<span style="font-size: 18px; color: #3A3AE4; font-weight: 900;">زیبال</span>'
                      }}
                    />
                  </div>
                  <strong style={{ fontSize: 12.5, display: 'block', color: 'var(--text)' }}>درگاه زیبال</strong>
                  <span style={{ fontSize: 10.5, color: 'var(--green)', display: 'block', marginTop: 2 }}>✓ پرداخت‌یار شاپرک</span>
                </div>
              </div>

              <div style={{ marginTop: 10, fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>
                <FiLock style={{ verticalAlign: -1, marginInlineEnd: 4 }} />
                جهت استعلام نمادها فیلترشکن را خاموش کنید
              </div>
            </div>
          </div>
        </div>

        {/* Bottom copyright */}
        <div className="footer-bottom">
          © ۱۴۰۴ موسسه آموزشی کیاوش — تمامی حقوق برای گروه آموزشی کیاوش محفوظ است.
          <ConsentSettingsLink />
        </div>
      </footer>

      {/* VPN & IP Detection Modal */}
      <VpnGuardModal
        isOpen={vpnModal.isOpen}
        onClose={() => setVpnModal({ isOpen: false, targetUrl: '', targetTitle: '' })}
        targetUrl={vpnModal.targetUrl}
        targetTitle={vpnModal.targetTitle}
      />
    </>
  )
}
