'use client'

import { useEffect, useState } from 'react'
import Link from '@/components/HoverPrefetchLink.jsx'
import { useRouter } from 'next/navigation'
import { api, toman, signOut } from '@/lib/api.js'
import { USER_PANEL_ENTRY } from '@/lib/userPanel.js'
import PsychologyFlowBackground from '@/components/PsychologyFlowBackground.jsx'
import { formatEventDate, formatEventTime } from '@/lib/events.js'
import {
  FiGrid,
  FiBookOpen,
  FiShoppingBag,
  FiUser,
  FiShield,
  FiHeadphones,
  FiLogOut,
  FiCheckCircle,
  FiClock,
  FiCalendar,
  FiCopy,
  FiCheck,
  FiMapPin,
  FiArrowLeft,
  FiLayers,
  FiMessageSquare,
  FiSend,
  FiSmartphone,
} from 'react-icons/fi'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const statusMap = {
  PAID: { label: 'پرداخت موفق', cls: 'badge', icon: FiCheckCircle },
  PENDING: { label: 'در انتظار پرداخت', cls: 'badge-gold', icon: FiClock },
  FAILED: { label: 'پرداخت ناموفق', cls: 'badge-fail', icon: FiClock },
  CANCELED: { label: 'لغو شده', cls: 'badge-fail', icon: FiClock },
}


export default function UserDashboardView() {
  const router = useRouter()
  const [tab, setTab] = useState('overview') // 'overview', 'registrations', 'orders', 'tickets', 'profile'
  const [user, setUser] = useState(null)
  // Gathering seats, plus any course bought before the site sold gatherings only.
  const [registrations, setRegistrations] = useState([])
  const [orders, setOrders] = useState([])
  const [tickets, setTickets] = useState([])
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [copiedTrackId, setCopiedTrackId] = useState(null)

  // Profile Form
  const [name, setName] = useState('')
  const [profileMsg, setProfileMsg] = useState({ text: '', type: '' })
  const [savingProfile, setSavingProfile] = useState(false)

  // Ticket Form
  const [ticketSubject, setTicketSubject] = useState('سوال درباره دورهمی')
  const [ticketMessage, setTicketMessage] = useState('')
  const [ticketMsg, setTicketMsg] = useState('')
  const [sendingTicket, setSendingTicket] = useState(false)
  const [replyTo, setReplyTo] = useState(null)
  const [replyText, setReplyText] = useState('')


  useEffect(() => {
    Promise.all([
      api.get('/auth/me'),
      api.get('/orders/my/registrations'),
      api.get('/orders/my/orders'),
      api.get('/tickets/my'),
      api.get('/notifications/my'),
    ])
      .then(([userData, registrationsData, ordersData, ticketsData, notifData]) => {
        setUser(userData)
        setName(userData.name || '')
        setRegistrations(registrationsData || [])
        setOrders(ordersData || [])
        setTickets(ticketsData || [])
        setNotifications(notifData || [])
      })
      .catch(() => router.push('/login?redirect=/dashboard'))
      .finally(() => setLoading(false))
  }, [router])

  function handleLogout() {
    signOut()
  }

  async function handleUpdateProfile(e) {
    e.preventDefault()
    setSavingProfile(true)
    setProfileMsg({ text: '', type: '' })
    try {
      const res = await api.put('/auth/me', { name })
      setUser((prev) => ({ ...prev, ...res }))
      setProfileMsg({ text: 'اطلاعات پروفایل شما با موفقیت بروزرسانی شد.', type: 'ok' })
    } catch (err) {
      setProfileMsg({ text: err.message || 'خطا در ذخیره اطلاعات', type: 'error' })
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleCreateTicket(e) {
    e.preventDefault()
    if (!ticketMessage.trim()) return
    setSendingTicket(true)
    setTicketMsg('')
    try {
      const newTicket = await api.post('/tickets', {
        subject: ticketSubject,
        message: ticketMessage,
      })
      setTickets((prev) => [newTicket, ...prev])
      setTicketMsg('تیکت شما با موفقیت ثبت شد. کارشناسان در اسرع وقت پاسخ خواهند داد.')
      setTicketMessage('')
    } catch (err) {
      setTicketMsg(err.message || 'خطا در ارسال تیکت. لطفا مجددا تلاش کنید.')
    } finally {
      setSendingTicket(false)
    }
  }

  async function handleReplyTicket(ticketId) {
    if (!replyText.trim()) return
    try {
      const reply = await api.post(`/tickets/${ticketId}/reply`, { message: replyText })
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId
            ? { ...t, status: 'OPEN', replies: [...(t.replies || []), reply] }
            : t
        )
      )
      setReplyText('')
      setReplyTo(null)
    } catch (err) {
      setTicketMsg(err.message || 'خطا در ارسال پاسخ')
    }
  }

  async function markNotificationRead(id) {
    try {
      await api.put(`/notifications/${id}/read`)
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
    } catch {}
  }

  async function markAllNotificationsRead() {
    try {
      await api.put('/notifications/my/read-all')
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    } catch {}
  }

  function copyCode(code) {
    navigator.clipboard.writeText(code)
    setCopiedTrackId(code)
    setTimeout(() => setCopiedTrackId(null), 2500)
  }

  // Calculate statistics
  const paidOrdersCount = orders.filter((o) => o.status === 'PAID').length
  const isStudent = registrations.length > 0 || paidOrdersCount > 0
  const userInitial = user?.name ? user.name.trim().charAt(0) : 'ک'
  // The next gathering they hold a seat for, else their most recent purchase.
  const upcoming = registrations
    .filter((r) => r.kind === 'event' && r.startsAt && Date.parse(r.startsAt) > Date.now())
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
  const latest = upcoming[0] || registrations[0] || null
  const unreadNotifs = notifications.filter((n) => !n.read).length

  if (loading) {
    return (
      <section className="section">
        <div className="container">
          <div className="loading" style={{ minHeight: '50vh', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
            <div className="dash-avatar" style={{ marginBottom: 16 }}>ک</div>
            <p>در حال بارگذاری اطلاعات پنل دانشجویی کیاوش...</p>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="section" style={{ position: 'relative', overflow: 'hidden', paddingTop: 24, paddingBottom: 70, minHeight: 'calc(100vh - 70px)' }}>
      {/* Psychology Golden Particle Flow Field (SimplexNoise) Background */}
      <PsychologyFlowBackground />

      <div className="container" style={{ position: 'relative', zIndex: 1 }}>
        
        {/* 1. Header Profile Banner */}
        <div className="dash-banner mb-2">
          <div className="row-between" style={{ alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
              <div className="dash-avatar">{userInitial}</div>
              <div>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <h2 style={{ fontSize: 'clamp(18px, 2.5vw, 22px)', fontWeight: 900 }}>{user?.name || 'کاربر کیاوش'}</h2>
                  <span className="badge badge-gold">
                    {user?.role === 'ADMIN' ? 'مدیر ارشد' : isStudent ? 'شرکت‌کننده' : 'کاربر'}
                  </span>
                </div>
                <div className="muted mt-1" style={{ fontSize: 13, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                  <span>ایمیل: {user?.email}</span>
                  {user?.phone && <span>موبایل: {user.phone}</span>}
                  {isStudent && <span>وضعیت: <strong style={{ color: 'var(--green)' }}>عضو فعال</strong></span>}
                </div>
              </div>
            </div>

            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              {user?.role === 'ADMIN' && (
                <Link href="/admin" className="btn btn-outline btn-sm" style={{ borderColor: 'var(--green)', color: 'var(--green)' }}>
                  ⚙️ پنل مدیریت
                </Link>
              )}
              <button onClick={handleLogout} className="btn btn-danger btn-sm">
                <FiLogOut /> خروج
              </button>
            </div>
          </div>
        </div>

        {/* 2. Top Metric Statistics Grid */}
        <div className="dash-stat-grid mb-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          <div className="dash-stat-card">
            <div className="dash-stat-icon"><FiBookOpen /></div>
            <div>
              <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--green)' }}>{registrations.length}</div>
              <div className="muted" style={{ fontSize: 12.5 }}>ثبت‌نام‌های شما</div>
            </div>
          </div>

          <div className="dash-stat-card">
            <div className="dash-stat-icon"><FiShoppingBag /></div>
            <div>
              <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--green)' }}>{paidOrdersCount}</div>
              <div className="muted" style={{ fontSize: 12.5 }}>فاکتورهای پرداخت‌شده</div>
            </div>
          </div>

          <div className="dash-stat-card">
            <div className="dash-stat-icon"><FiMessageSquare /></div>
            <div>
              <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--green)' }}>{unreadNotifs}</div>
              <div className="muted" style={{ fontSize: 12.5 }}>اطلاعیه‌های جدید</div>
            </div>
          </div>
        </div>

        {/* 3. Mobile Navigation Pills (Visible on Mobile/Tablet) */}
        <div className="dash-mobile-tabs">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`dash-mobile-tab-btn ${tab === 'overview' ? 'active' : ''}`}
          >
            <FiGrid /> نمای کلی
          </button>
          <button
            type="button"
            onClick={() => setTab('registrations')}
            className={`dash-mobile-tab-btn ${tab === 'registrations' ? 'active' : ''}`}
          >
            <FiBookOpen /> ثبت‌نام‌های من ({registrations.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`dash-mobile-tab-btn ${tab === 'orders' ? 'active' : ''}`}
          >
            <FiShoppingBag /> فاکتورها ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('tickets')}
            className={`dash-mobile-tab-btn ${tab === 'tickets' ? 'active' : ''}`}
          >
            <FiHeadphones /> تیکت‌ها ({tickets.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`dash-mobile-tab-btn ${tab === 'profile' ? 'active' : ''}`}
          >
            <FiShield /> مشخصات و امنیت
          </button>
        </div>

        {/* 4. Main Dashboard Layout: Desktop Sidebar + Tab Content */}
        <div className="grid dash-layout" style={{ gridTemplateColumns: '260px 1fr', gap: 24, alignItems: 'start' }}>
          
          {/* Desktop Dashboard Navigation Sidebar */}
          <aside className="card dash-sidebar-aside" style={{ padding: 16, textAlign: 'right', position: 'sticky', top: 88 }}>
            <div style={{ padding: '8px 12px 14px', borderBottom: '1px solid var(--border)', marginBottom: 12 }}>
              <div style={{ fontSize: 12, color: 'var(--green)', fontWeight: 800 }}>منوی داشبورد</div>
              <div style={{ fontSize: 14, fontWeight: 700, marginTop: 2 }}>پنل مدیریت یادگیری</div>
            </div>

            <button
              onClick={() => setTab('overview')}
              className={`dash-nav-btn ${tab === 'overview' ? 'active' : ''}`}
            >
              <span className="row" style={{ gap: 10 }}>
                <FiGrid /> نمای کلی
              </span>
            </button>

            <button
              onClick={() => setTab('registrations')}
              className={`dash-nav-btn ${tab === 'registrations' ? 'active' : ''}`}
            >
              <span className="row" style={{ gap: 10 }}>
                <FiBookOpen /> ثبت‌نام‌های من
              </span>
              <span className="dash-badge-count">{registrations.length}</span>
            </button>

            <button
              onClick={() => setTab('orders')}
              className={`dash-nav-btn ${tab === 'orders' ? 'active' : ''}`}
            >
              <span className="row" style={{ gap: 10 }}>
                <FiShoppingBag /> تاریخچه سفارش‌ها
              </span>
              <span className="dash-badge-count">{orders.length}</span>
            </button>

            <button
              onClick={() => setTab('tickets')}
              className={`dash-nav-btn ${tab === 'tickets' ? 'active' : ''}`}
            >
              <span className="row" style={{ gap: 10 }}>
                <FiHeadphones /> تیکت‌های پشتیبانی
              </span>
              <span className="dash-badge-count">{tickets.length}</span>
            </button>

            <button
              onClick={() => setTab('profile')}
              className={`dash-nav-btn ${tab === 'profile' ? 'active' : ''}`}
            >
              <span className="row" style={{ gap: 10 }}>
                <FiShield /> مشخصات و امنیت
              </span>
            </button>

            <div style={{ borderTop: '1px solid var(--border)', marginTop: 14, paddingTop: 14 }}>
              <Link
                href="/gatherings"
                className="btn btn-outline btn-sm"
                style={{ width: '100%', justifyContent: 'center', marginBottom: 8 }}
              >
                دورهمی کیاوش <FiArrowLeft />
              </Link>
            </div>
          </aside>

          {/* Tab Content Area */}
          <main style={{ minWidth: 0 }}>
            
            {/* TAB 1: OVERVIEW */}
            {tab === 'overview' && (
              <div className="grid" style={{ gap: 20 }}>
                {/* Spotlight: Continue Learning */}
                {latest ? (
                  <div className="spotlight-card">
                    <div className="row-between" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
                      <div>
                        <span className="badge badge-gold" style={{ marginBottom: 8 }}>
                          <FiCalendar style={{ verticalAlign: -2 }} />{' '}
                          {latest.kind === 'event' ? 'دورهمی شما' : 'آخرین خرید شما'}
                        </span>
                        <h3 style={{ fontSize: 18, fontWeight: 900, marginTop: 4 }}>
                          {latest.title}
                        </h3>
                        <p className="muted mt-1" style={{ fontSize: 13.5, maxWidth: 540 }}>
                          {latest.excerpt}
                        </p>
                      </div>

                      {latest.kind === 'event' && latest.slug && (
                        <Link href={`/gatherings/${latest.slug}`} className="btn btn-gold btn-sm">
                          جزئیات دورهمی <FiArrowLeft />
                        </Link>
                      )}
                    </div>

                    {latest.kind === 'event' && (
                      <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                        <RegistrationWhenWhere r={latest} />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="card empty" style={{ padding: 36 }}>
                    <div className="dash-stat-icon" style={{ margin: '0 auto 16px' }}><FiCalendar /></div>
                    <h3 style={{ fontSize: 18, fontWeight: 800 }}>هنوز در دورهمی‌ای ثبت‌نام نکرده‌اید</h3>
                    <p className="muted mt-1" style={{ fontSize: 14 }}>
                      در دورهمی کیاوش، استاد کیاوش را از نزدیک ببینید و با افراد هم‌مسیر آشنا شوید.
                    </p>
                    <Link href="/gatherings" className="btn btn-gold mt-2">
                      مشاهده و ثبت‌نام دورهمی
                    </Link>
                  </div>
                )}

                {/* Notice Board — backend-driven notifications */}
                <div className="card" style={{ textAlign: 'right', padding: 22 }}>
                  <div className="row-between mb-2">
                    <h4 style={{ fontSize: 15.5, fontWeight: 800, color: 'var(--green)' }}>
                      <FiMessageSquare style={{ verticalAlign: -2 }} /> اطلاعیه‌ها
                    </h4>
                    {unreadNotifs > 0 && (
                      <button onClick={markAllNotificationsRead} className="btn btn-outline btn-sm" style={{ fontSize: 12 }}>
                        علامت‌گذاری همه به‌عنوان خوانده‌شده
                      </button>
                    )}
                  </div>

                  {notifications.length === 0 ? (
                    <p className="muted" style={{ fontSize: 13.5, padding: '20px 0', textAlign: 'center' }}>
                      در حال حاضر اطلاعیه‌ای برای شما ثبت نشده است.
                    </p>
                  ) : (
                    <div className="grid" style={{ gap: 12 }}>
                      {notifications.slice(0, 5).map((n) => (
                        <div
                          key={n.id}
                          style={{
                            background: n.read ? 'var(--bg-2)' : 'linear-gradient(135deg, rgba(13, 109, 77, 0.08), var(--bg-2))',
                            padding: 14, borderRadius: 10,
                            border: n.read ? '1px solid var(--border)' : '1px solid rgba(13, 109, 77, 0.3)',
                          }}
                        >
                          <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
                            <strong>{n.title}</strong>
                            {!n.read && <span className="badge badge-gold" style={{ fontSize: 11 }}>جدید</span>}
                          </div>
                          <p className="muted mt-1" style={{ fontSize: 13 }}>{n.message}</p>
                          <div className="row-between" style={{ marginTop: 8, fontSize: 11 }}>
                            <span className="muted">{new Date(n.createdAt).toLocaleDateString('fa-IR')}</span>
                            {!n.read && (
                              <button onClick={() => markNotificationRead(n.id)} className="hero-link" style={{ fontSize: 12 }}>
                                خواندن
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3 Liquid Glass Shortcut Action Cards with Vibrant Glow Colors */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                  
                  {/* Card 1: My Registrations (Golden Liquid Glass) */}
                  <button
                    onClick={() => setTab('registrations')}
                    className="card"
                    style={{
                      padding: '20px 18px',
                      textAlign: 'right',
                      cursor: 'pointer',
                      background: 'linear-gradient(135deg, rgba(13, 109, 77, 0.12) 0%, var(--card) 100%)',
                      border: '1.5px solid rgba(13, 109, 77, 0.4)',
                      borderRadius: 14,
                      boxShadow: '0 8px 24px rgba(13, 109, 77, 0.12)',
                      transition: 'all 0.25s ease',
                    }}
                  >
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: 'linear-gradient(135deg, rgba(13, 109, 77, 0.25), rgba(7, 84, 58, 0.08))',
                        border: '1px solid var(--green)',
                        color: 'var(--green)',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: 20,
                        marginBottom: 12,
                      }}
                    >
                      <FiLayers />
                    </div>
                    <h5 style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>ثبت‌نام‌های من</h5>
                    <p className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>زمان و مکان دورهمی‌های شما</p>
                  </button>

                  {/* Card 2: Invoices (Emerald Green Liquid Glass) */}
                  <button
                    onClick={() => setTab('orders')}
                    className="card"
                    style={{
                      padding: '20px 18px',
                      textAlign: 'right',
                      cursor: 'pointer',
                      background: 'linear-gradient(135deg, rgba(47, 191, 143, 0.12) 0%, var(--card) 100%)',
                      border: '1.5px solid rgba(47, 191, 143, 0.4)',
                      borderRadius: 14,
                      boxShadow: '0 8px 24px rgba(47, 191, 143, 0.12)',
                      transition: 'all 0.25s ease',
                    }}
                  >
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: 'linear-gradient(135deg, rgba(47, 191, 143, 0.25), rgba(5, 150, 105, 0.08))',
                        border: '1px solid var(--green)',
                        color: 'var(--green)',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: 20,
                        marginBottom: 12,
                      }}
                    >
                      <FiShoppingBag />
                    </div>
                    <h5 style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>فاکتورها و سوابق</h5>
                    <p className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>کدهای رهگیری شاپرک و رسید زیبال</p>
                  </button>

                  {/* Card 3: Tickets (Dark Emerald Liquid Glass) */}
                  <button
                    onClick={() => setTab('tickets')}
                    className="card"
                    style={{
                      padding: '20px 18px',
                      textAlign: 'right',
                      cursor: 'pointer',
                      background: 'linear-gradient(135deg, rgba(13, 109, 77, 0.16) 0%, var(--card) 100%)',
                      border: '1.5px solid rgba(13, 109, 77, 0.48)',
                      borderRadius: 14,
                      boxShadow: '0 8px 24px rgba(13, 109, 77, 0.14)',
                      transition: 'all 0.25s ease',
                    }}
                  >
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: 'linear-gradient(135deg, rgba(13, 109, 77, 0.28), rgba(7, 84, 58, 0.1))',
                        border: '1px solid var(--green)',
                        color: 'var(--green)',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: 20,
                        marginBottom: 12,
                      }}
                    >
                      <FiHeadphones />
                    </div>
                    <h5 style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>تیکت‌های پشتیبانی</h5>
                    <p className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>ارسال سوال و پیگیری پاسخ کارشناسان</p>
                  </button>

                </div>
              </div>
            )}

            {/* TAB 2: MY REGISTRATIONS */}
            {tab === 'registrations' && (
              <div>
                <div className="row-between mb-2">
                  <h3 style={{ fontSize: 19, fontWeight: 900 }}>ثبت‌نام‌های شما ({registrations.length})</h3>
                  <Link href="/gatherings" className="btn btn-outline btn-sm">
                    دورهمی‌های پیش رو
                  </Link>
                </div>

                {registrations.length === 0 ? (
                  <div className="card empty" style={{ padding: 32 }}>
                    <p>شما در حال حاضر در دورهمی‌ای ثبت‌نام نکرده‌اید.</p>
                    <Link href="/gatherings" className="btn btn-gold mt-2">
                      مشاهده دورهمی‌ها
                    </Link>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 18 }}>
                    {registrations.map((r) => (
                      <div key={`${r.kind}-${r.id}`} className="card course-card">
                        <div className="course-thumb" style={{ height: 160 }}>
                          {r.image ? (
                            <img src={r.image} alt={r.title} />
                          ) : <FiBookOpen size={36} />}
                        </div>
                        <div className="course-body">
                          <div className="row-between mb-1">
                            <span className="badge badge-gold">
                              {r.kind === 'event' ? 'دورهمی' : 'دوره آموزشی'}
                            </span>
                            <span style={{ fontSize: 12, color: 'var(--green)' }}>
                              <FiCheckCircle style={{ verticalAlign: -2 }} /> پرداخت‌شده
                            </span>
                          </div>
                          <h4 style={{ fontSize: 15.5, fontWeight: 800, marginTop: 6 }}>{r.title}</h4>
                          <p className="excerpt muted" style={{ fontSize: 13, marginTop: 4 }}>
                            {r.excerpt}
                          </p>
                          {r.kind === 'course' && r.slug && (
                            <Link href={`/courses/${r.slug}`} className="btn btn-outline btn-sm mt-2" style={{ width: '100%', justifyContent: 'center' }}>
                              صفحه دوره <FiArrowLeft />
                            </Link>
                          )}
                          {r.kind === 'event' && (
                            <div className="mt-2" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                              <RegistrationWhenWhere r={r} />
                              {r.slug && (
                                <Link href={`/gatherings/${r.slug}`} className="btn btn-gold btn-sm mt-2" style={{ width: '100%', justifyContent: 'center' }}>
                                  جزئیات دورهمی <FiArrowLeft />
                                </Link>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: ORDERS & INVOICES */}
            {tab === 'orders' && (
              <div>
                <h3 style={{ fontSize: 19, fontWeight: 900, marginBottom: 18 }}>
                  سوابق سفارش‌ها و فاکتورهای زیبال ({orders.length})
                </h3>

                {orders.length === 0 ? (
                  <div className="card empty" style={{ padding: 32 }}>هنوز سفارشی برای حساب شما ثبت نشده است.</div>
                ) : (
                  <>
                    {/* Desktop Table View */}
                    <div className="table-wrap desktop-only-table">
                      <table>
                        <thead>
                          <tr>
                            <th>شماره</th>
                            <th>شرح سفارش</th>
                            <th>مبلغ کل</th>
                            <th>تخفیف</th>
                            <th>مبلغ نهایی</th>
                            <th>وضعیت</th>
                            <th>کد رهگیری شاپرک</th>
                            <th>تاریخ ثبت</th>
                          </tr>
                        </thead>
                        <tbody>
                          {orders.map((o) => {
                            const statusInfo = statusMap[o.status] || { label: o.status, cls: '', icon: FiClock }
                            const StatusIcon = statusInfo.icon
                            return (
                              <tr key={o.id}>
                                <td><strong>#{o.id}</strong></td>
                                <td>{o.items?.map((i) => i.title).join('، ') || 'ثبت‌نام'}</td>
                                <td>{toman(o.subtotal || o.total)} تومان</td>
                                <td style={{ color: o.discount > 0 ? 'var(--green)' : 'var(--muted)' }}>
                                  {o.discount > 0 ? `${toman(o.discount)} تومان (${o.couponCode})` : '—'}
                                </td>
                                <td style={{ color: 'var(--green)', fontWeight: 800 }}>
                                  {toman(o.total)} تومان
                                </td>
                                <td>
                                  <span className={`badge ${statusInfo.cls}`}>
                                    <StatusIcon style={{ verticalAlign: -2, marginInlineEnd: 4 }} />
                                    {statusInfo.label}
                                  </span>
                                </td>
                                <td>
                                  {o.refNumber ? (
                                    <div className="row" style={{ gap: 6 }}>
                                      <span dir="ltr" style={{ fontFamily: 'monospace', fontSize: 12 }}>
                                        {o.refNumber}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => copyCode(o.refNumber)}
                                        className="btn-icon"
                                        style={{ width: 24, height: 24, fontSize: 11 }}
                                        title="کپی کد رهگیری"
                                      >
                                        {copiedTrackId === o.refNumber ? <FiCheck style={{ color: 'var(--green)' }} /> : <FiCopy />}
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="muted">—</span>
                                  )}
                                </td>
                                <td>{new Date(o.createdAt).toLocaleDateString('fa-IR')}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Responsive Order Cards */}
                    <div className="mobile-only-orders" style={{ display: 'grid', gap: 12 }}>
                      {orders.map((o) => {
                        const statusInfo = statusMap[o.status] || { label: o.status, cls: '', icon: FiClock }
                        const StatusIcon = statusInfo.icon
                        return (
                          <div key={o.id} className="card" style={{ padding: 16, textAlign: 'right' }}>
                            <div className="row-between mb-1">
                              <strong>سفارش #{o.id}</strong>
                              <span className={`badge ${statusInfo.cls}`}>
                                <StatusIcon style={{ verticalAlign: -2, marginInlineEnd: 4 }} />
                                {statusInfo.label}
                              </span>
                            </div>
                            <div style={{ fontSize: 14, fontWeight: 700, margin: '6px 0' }}>
                              {o.items?.map((i) => i.title).join('، ') || 'ثبت‌نام'}
                            </div>
                            <div className="row-between" style={{ fontSize: 13, borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 8 }}>
                              <span className="muted">مبلغ پرداخت شده:</span>
                              <strong style={{ color: 'var(--green)' }}>{toman(o.total)} تومان</strong>
                            </div>
                            {o.refNumber && (
                              <div className="row-between" style={{ fontSize: 12, marginTop: 6 }}>
                                <span className="muted">کد رهگیری:</span>
                                <span dir="ltr" style={{ fontFamily: 'monospace' }}>{o.refNumber}</span>
                              </div>
                            )}
                            <div className="muted" style={{ fontSize: 11.5, marginTop: 6, textAlign: 'left' }}>
                              {new Date(o.createdAt).toLocaleDateString('fa-IR')}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 4: TICKETS */}
            {tab === 'tickets' && (
              <div className="grid" style={{ gap: 20 }}>
                {/* Create new ticket */}
                <div className="card" style={{ padding: 24, textAlign: 'right' }}>
                  <h3 style={{ fontSize: 18, fontWeight: 900, color: 'var(--green)', marginBottom: 8 }}>
                    <FiHeadphones style={{ verticalAlign: -2 }} /> ارسال تیکت جدید
                  </h3>
                  <p className="muted" style={{ fontSize: 13.5, marginBottom: 20 }}>
                    سوالات خود را ثبت کنید؛ کارشناسان در اسرع وقت پاسخ خواهند داد. تیکت‌های پیچیده به مدیر ارجاع داده می‌شوند.
                  </p>

                  {ticketMsg && (
                    <div className="alert alert-ok" style={{ fontSize: 13.5, marginBottom: 16 }}>
                      <FiCheckCircle style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
                      {ticketMsg}
                    </div>
                  )}

                  <form onSubmit={handleCreateTicket}>
                    <div className="field">
                      <label>موضوع تیکت</label>
                      <Select value={ticketSubject} onValueChange={setTicketSubject}>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="انتخاب موضوع" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="سوال درباره دورهمی">سوال درباره دورهمی (زمان، مکان، ثبت‌نام)</SelectItem>
                          <SelectItem value="زمان‌بندی کلاس‌ها">سوال درباره زمان‌بندی کلاس‌ها</SelectItem>
                          <SelectItem value="پشتیبانی فنی و دسترسی">مشکل در دسترسی به محتوا و ویدیوها</SelectItem>
                          <SelectItem value="سایر موارد">سایر امور</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="field">
                      <label>متن تیکت *</label>
                      <Textarea
                        value={ticketMessage}
                        onChange={(e) => setTicketMessage(e.target.value)}
                        placeholder="متن سوال یا درخواست خود را بنویسید..."
                        style={{ minHeight: 120 }}
                        required
                      />
                    </div>

                    <button className="btn btn-gold" disabled={sendingTicket}>
                      <FiSend style={{ verticalAlign: -2 }} />
                      {sendingTicket ? 'در حال ارسال...' : 'ثبت تیکت'}
                    </button>
                  </form>
                </div>

                {/* Ticket list */}
                <div>
                  <h3 style={{ fontSize: 17, fontWeight: 900, marginBottom: 14 }}>تیکت‌های شما ({tickets.length})</h3>

                  {tickets.length === 0 ? (
                    <div className="card empty" style={{ padding: 28 }}>
                      <FiMessageSquare size={32} style={{ color: 'var(--muted)', marginBottom: 10 }} />
                      <p>شما هنوز تیکتی ثبت نکرده‌اید.</p>
                    </div>
                  ) : (
                    <div className="grid" style={{ gap: 14 }}>
                      {tickets.map((t) => {
                        const statusInfo = {
                          OPEN: { label: 'باز', cls: 'badge-gold' },
                          ANSWERED: { label: 'پاسخ داده شده', cls: 'badge' },
                          ESCALATED: { label: 'ارجاع به مدیر', cls: 'badge-gold' },
                          CLOSED: { label: 'بسته شده', cls: 'badge' },
                        }[t.status] || { label: t.status, cls: '' }
                        return (
                          <div key={t.id} className="card" style={{ padding: 18, textAlign: 'right' }}>
                            <div className="row-between mb-1" style={{ flexWrap: 'wrap', gap: 8 }}>
                              <strong style={{ fontSize: 15 }}>{t.subject}</strong>
                              <span className={`badge ${statusInfo.cls}`}>{statusInfo.label}</span>
                            </div>
                            <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>{t.message}</p>
                            <div className="muted" style={{ fontSize: 11.5, marginTop: 6 }}>
                              {new Date(t.createdAt).toLocaleDateString('fa-IR')}
                            </div>

                            {/* Replies */}
                            {t.replies && t.replies.length > 0 && (
                              <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 14, display: 'grid', gap: 10 }}>
                                {t.replies.map((r) => (
                                  <div
                                    key={r.id}
                                    style={{
                                      padding: '10px 14px',
                                      borderRadius: 10,
                                      background: r.fromAdmin ? 'linear-gradient(135deg, rgba(13, 109, 77, 0.08), var(--bg-2))' : 'var(--bg-2)',
                                      border: r.fromAdmin ? '1px solid rgba(13, 109, 77, 0.25)' : '1px solid var(--border)',
                                    }}
                                  >
                                    <div className="row-between" style={{ fontSize: 12, marginBottom: 4 }}>
                                      <strong style={{ color: r.fromAdmin ? 'var(--green)' : 'var(--text)' }}>
                                        {r.fromAdmin ? `پشتیبانی (${r.authorName})` : 'شما'}
                                      </strong>
                                      <span className="muted" style={{ fontSize: 11 }}>{new Date(r.createdAt).toLocaleDateString('fa-IR')}</span>
                                    </div>
                                    <p style={{ fontSize: 13, lineHeight: 1.8 }}>{r.message}</p>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Reply box */}
                            {t.status !== 'CLOSED' && (
                              <div style={{ marginTop: 14 }}>
                                {replyTo === t.id ? (
                                  <div className="grid" style={{ gap: 8 }}>
                                    <Textarea
                                      value={replyText}
                                      onChange={(e) => setReplyText(e.target.value)}
                                      placeholder="پاسخ خود را بنویسید..."
                                      style={{ minHeight: 80 }}
                                    />
                                    <div className="row" style={{ gap: 8 }}>
                                      <button type="button" onClick={() => handleReplyTicket(t.id)} className="btn btn-gold btn-sm">
                                        <FiSend /> ارسال پاسخ
                                      </button>
                                      <button type="button" onClick={() => { setReplyTo(null); setReplyText('') }} className="btn btn-outline btn-sm">
                                        انصراف
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <button type="button" onClick={() => setReplyTo(t.id)} className="btn btn-outline btn-sm">
                                    <FiMessageSquare /> پاسخ به تیکت
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: PROFILE & SECURITY (With Password Change via Current Pass OR OTP) */}
            {tab === 'profile' && (
              <div className="grid" style={{ gap: 24, maxWidth: 640 }}>
                
                {/* 1. Profile Info Form */}
                <div className="card" style={{ textAlign: 'right', padding: 24 }}>
                  <h3 style={{ fontSize: 17, fontWeight: 900, marginBottom: 6, color: 'var(--green)' }}>
                    <FiUser style={{ verticalAlign: -2 }} /> مشخصات فردی و اطلاعات تماس
                  </h3>
                  <p className="muted" style={{ fontSize: 13, marginBottom: 18 }}>
                    اطلاعات هویتی خود را بروز نگه دارید تا در ارسال گواهی و پیامک‌های وبینار مشکلی ایجاد نشود.
                  </p>

                  {profileMsg.text && (
                    <div className={`alert ${profileMsg.type === 'ok' ? 'alert-ok' : 'alert-error'}`}>
                      {profileMsg.text}
                    </div>
                  )}

                  <form onSubmit={handleUpdateProfile}>
                    <div className="field">
                      <label>نام و نام خانوادگی *</label>
                      <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="نام کامل خود را وارد کنید"
                        required
                      />
                    </div>

                    <div className="field">
                      <label>شماره موبایل جهت دریافت پیامک‌های ورود و وبینار *</label>
                      {/* The SSO account's number: changed (and verified) in the panel only. */}
                      <Input
                        value={user?.phone || ''}
                        dir="ltr"
                        disabled
                        style={{ textAlign: 'right', opacity: 0.6, background: 'var(--bg-2)', cursor: 'not-allowed' }}
                      />
                      <span className="muted" style={{ fontSize: 12, marginTop: 5, display: 'block' }}>
                        تغییر شماره از <a href={USER_PANEL_ENTRY} style={{ color: 'var(--green)' }}>پنل کاربری</a>
                      </span>
                    </div>

                    <div className="field">
                      <label>آدرس ایمیل حساب کاربری (شناسه ورود)</label>
                      <Input
                        value={user?.email || ''}
                        disabled
                        style={{ opacity: 0.6, background: 'var(--bg-2)', cursor: 'not-allowed' }}
                      />
                    </div>

                    <button className="btn btn-gold" disabled={savingProfile}>
                      <FiCheck /> {savingProfile ? 'در حال ذخیره...' : 'ذخیره تغییرات مشخصات'}
                    </button>
                  </form>
                </div>

                {/* 2. Account security — sign-in is OTP-only, so there is no password to change. */}
                <div className="card" style={{ textAlign: 'right', padding: 24 }}>
                  <div className="row-between mb-2">
                    <h3 style={{ fontSize: 17, fontWeight: 900, color: 'var(--green)' }}>
                      <FiShield style={{ verticalAlign: -2 }} /> امنیت حساب
                    </h3>
                    <span className="badge badge-gold">ورود یکبار مصرف</span>
                  </div>

                  <p className="muted" style={{ fontSize: 13.5, marginBottom: 14 }}>
                    ورود به حساب فقط با <strong>کد یکبار مصرف پیامکی</strong> انجام می‌شود و هیچ کلمه عبوری
                    روی حساب شما ذخیره نمی‌شود؛ بنابراین چیزی برای فراموش‌شدن یا لو رفتن وجود ندارد.
                  </p>

                  <div className="row" style={{ gap: 8, alignItems: 'center', fontSize: 13.5 }}>
                    <FiSmartphone style={{ color: 'var(--green)' }} />
                    <span>شماره موبایل حساب:</span>
                    <strong dir="ltr">{user?.phone || '—'}</strong>
                  </div>

                  <p className="muted" style={{ fontSize: 12.5, marginTop: 12 }}>
                    شماره موبایل، شناسه ورود شماست و برای تغییر آن باید با پشتیبانی تماس بگیرید.
                  </p>
                </div>

              </div>
            )}

          </main>
        </div>
      </div>
    </section>
  )
}

/** Date, time and venue of a gathering the user holds a seat for. */
function RegistrationWhenWhere({ r }) {
  const date = r.startsAt ? formatEventDate(r.startsAt) : ''
  const time = r.timeLabel || (r.startsAt && !r.noTime ? `ساعت ${formatEventTime(r.startsAt)}` : '')
  return (
    <div className="grid" style={{ gap: 6, fontSize: 13 }}>
      {date && (
        <div><FiCalendar style={{ verticalAlign: -2, marginInlineEnd: 6, color: 'var(--green)' }} />{date}{time ? ` — ${time}` : ''}</div>
      )}
      {r.city && (
        <div><FiMapPin style={{ verticalAlign: -2, marginInlineEnd: 6, color: 'var(--green)' }} />{r.city}</div>
      )}
    </div>
  )
}
