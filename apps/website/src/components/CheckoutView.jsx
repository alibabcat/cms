'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from '@/components/HoverPrefetchLink.jsx'
import { USER_PANEL_ENTRY } from '@/lib/userPanel.js'
import { useSearchParams } from 'next/navigation'
import ChosenInstructorNote from '@/components/instructors/ChosenInstructorNote.jsx'
import { readChoice } from '@/components/instructors/labels.js'
import { api, toman, depositWords, announceAuthChange, clearSession } from '@/lib/api.js'
import { formatEventDate, isClosed, isSoldOutNow, NEWCOMERS_NOTICE } from '@/lib/events.js'
import {
  FiShield,
  FiEdit2,
  FiCheckCircle,
  FiLoader,
} from 'react-icons/fi'
import VpnGuardModal from '@/components/VpnGuardModal.jsx'
import ConsultButton from '@/components/ConsultButton.jsx'
import CheckoutPhoneSignIn from '@/components/CheckoutPhoneSignIn.jsx'
import ConsultationCalendar from '@/components/ConsultationCalendar.jsx'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { JalaliDateInput } from '@/components/ui/jalali-date-input'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { isValidNationalCode } from '@/lib/validators.js'
import { getAttribution } from '@/lib/attribution.js'
import iranLocations from '@/data/iran-locations.json'

const IRAN_PROVINCES = Object.keys(iranLocations)

// Field order on the page — the error summary lists problems in this order.
const FIELD_LABELS = {
  customerName: 'نام و نام خانوادگی',
  fatherName: 'نام پدر',
  nationalCode: 'کد ملی',
  birthDate: 'تاریخ تولد',
  province: 'استان',
  city: 'شهر',
  customerEmail: 'ایمیل',
  address: 'آدرس دقیق',
}

const toLatinDigits = (v) =>
  String(v || '').replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))

/**
 * Every problem on the form at once, keyed by field, in Persian. The browser's
 * own `required` bubbles are switched off (`noValidate`): they speak English,
 * stop at the first empty field and point at it from wherever it happens to be
 * — the buyer looking at the pay button never sees them.
 */
function validateCheckout(form, { nameLocked }) {
  const errors = {}
  const blank = (k) => !String(form[k] || '').trim()

  if (!nameLocked && blank('customerName')) errors.customerName = 'نام و نام خانوادگی را وارد کنید'
  if (!blank('customerEmail') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.customerEmail.trim())) {
    errors.customerEmail = 'ایمیل وارد شده معتبر نیست (یا خالی بگذارید)'
  }
  if (blank('fatherName')) errors.fatherName = 'نام پدر را وارد کنید'
  if (blank('nationalCode')) errors.nationalCode = 'کد ملی را وارد کنید'
  else if (!/^\d{10}$/.test(toLatinDigits(form.nationalCode).trim())) errors.nationalCode = 'کد ملی باید ۱۰ رقم باشد'
  else if (!isValidNationalCode(form.nationalCode)) errors.nationalCode = 'کد ملی وارد شده معتبر نیست'
  if (blank('birthDate')) errors.birthDate = 'تاریخ تولد را از تقویم انتخاب کنید'
  if (blank('province')) errors.province = 'استان را انتخاب کنید'
  if (blank('city')) errors.city = form.province ? 'شهر را انتخاب کنید' : 'ابتدا استان و سپس شهر را انتخاب کنید'
  if (blank('address')) errors.address = 'آدرس را وارد کنید'
  return errors
}

/**
 * Tell the server about a checkout failure it cannot see itself (the request never
 * reached it, a proxy answered, validation or the VPN guard stopped the buyer), so
 * admin › خطاهای پرداخت shows why someone could not pay. Never throws.
 */
function reportCheckoutError(stage, err, detail = {}) {
  api
    .post('/orders/client-error', {
      stage,
      status: err?.status,
      message: err?.message || String(err || ''),
      detail: { ...detail, page: window.location.pathname + window.location.search, online: navigator.onLine },
    })
    .catch(() => {})
}

// The API's own refusals carry a JSON message and were already logged server-side.
const reachedApi = (err) => Boolean(err?.status && err?.data?.message)

function FieldError({ message }) {
  if (!message) return null
  return (
    <span className="field-error" role="alert">
      {message}
    </span>
  )
}

// Extended identity fields, empty until the user types them, /auth/me returns
// a saved profile, or a trade-platform lookup fills the blanks in.
const EXTRA_FIELDS = ['nationalCode', 'fatherName', 'birthDate', 'province', 'city', 'address']

function extraFieldsFrom(source) {
  const out = {}
  for (const key of EXTRA_FIELDS) out[key] = source?.[key] || ''
  return out
}

/**
 * Checkout for a buyer signed in through the SSO, whose number the SSO verified.
 *
 * The page is two stages. First who is buying: signed out, the phone and SMS-code
 * card (CheckoutPhoneSignIn), which signs in as the SSO account holding the number
 * without leaving the page; signed in, the number, shown green once verified.
 * Only then do the order details below come out of their disabled state.
 *
 * The server enforces the same rule (POST /orders answers `needsOtp` signed out
 * and `needsPhoneVerification` unproven), so this is the pleasant path to it.
 */

export default function CheckoutView({ events = [] }) {
  const params = useSearchParams()
  const eventId = params.get('event')
  // ?course= is an ERP product id: this checkout registers for it, no payment and no
  // plan to pick; the server chooses the ERP plan (routes/orders.js).
  const courseId = eventId ? null : params.get('course')

  // The page passes every gathering (the ERP's), so ?event= is a
  // plain lookup. Seats are only known to the server, which answers 409 in
  // POST /orders once they run out.
  const event = eventId ? events.find((e) => String(e.id) === eventId) || null : null

  const [user, setUser] = useState(null)
  // { course, canRegister } from GET /orders/course-plans/:id, signed in or not.
  const [courseOffer, setCourseOffer] = useState(null)
  const [courseLoadError, setCourseLoadError] = useState('')
  useEffect(() => {
    if (!courseId) return
    let live = true
    api
      .get(`/orders/course-plans/${encodeURIComponent(courseId)}`)
      .then((offer) => {
        if (!live) return
        setCourseOffer(offer)
        setCourseLoadError('')
      })
      .catch((err) => live && setCourseLoadError(err.message))
    return () => {
      live = false
    }
  }, [courseId, user?.id])
  const course = courseOffer
    ? {
        title: courseOffer.course.name,
        // A pre-registration charges its fixed deposit; an ordinary course its plan's بیعانه (0 = no gateway).
        price: courseOffer.preRegistration ? Number(courseOffer.amount) || 0 : Math.max(0, Number(courseOffer.course.deposit) || 0),
        planName: courseOffer.preRegistration ? '' : courseOffer.course.planName || '',
        preRegistration: courseOffer.preRegistration === true,
        soldOut: courseOffer.course.salesEnded,
      }
    : null
  // The consultation day a pre-registration buyer picked ('YYYY-MM-DD', one of courseOffer.days).
  const [consultationDay, setConsultationDay] = useState('')
  useEffect(() => setConsultationDay(''), [courseId])
  const item = event || course
  const [form, setForm] = useState({
    customerName: '',
    customerEmail: '',
    nationalCode: '',
    fatherName: '',
    birthDate: '',
    province: '',
    city: '',
    address: '',
  })
  // Runs the trade-platform prefill lookup at most once per sign-in.
  const tradePrefillDone = useRef(false)

  // ---- Identity: the SSO's, read from /auth/me; this page never asks for a number ----
  // False until /auth/me has answered, so a signed-in buyer never sees «ورود» flash.
  const [authChecked, setAuthChecked] = useState(false)

  const [error, setError] = useState('')
  // Per-field problems from the last submit. Cleared field by field as the
  // buyer fixes them, so the red goes away under their fingers.
  const [fieldErrors, setFieldErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  // Set when a newcomer-only gathering refuses this phone (it belongs to a
  // student of the class platform). Replaces the form with the explanation.
  const [studentBlock, setStudentBlock] = useState('')

  // VPN Modal State
  const [vpnModal, setVpnModal] = useState({
    isOpen: false,
    targetUrl: '',
    targetTitle: '',
    onSuccess: null,
  })

  useEffect(() => {
    // Back from the gateway, the browser may restore this page as it was left: spinning.
    const onShow = (e) => e.persisted && setLoading(false)
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])

  // The session is an HttpOnly cookie: ask the API who, if anyone, is signed in.
  // Name, phone and profile come from the SSO and the portal, live. Run on load and
  // again right after the SMS-code sign-in on this page.
  const meRequest = useRef(0)
  const loadMe = useCallback(async () => {
    // StrictMode fires the effect twice; only the latest request adopts its answer.
    const n = ++meRequest.current
    try {
      const u = await api.get('/auth/me')
      if (n !== meRequest.current) return
      setUser(u)
      setForm((prev) => ({
        ...prev,
        customerName: u.name || prev.customerName,
        customerEmail: u.email || prev.customerEmail,
        ...Object.fromEntries(EXTRA_FIELDS.map((k) => [k, u[k] || prev[k]])),
      }))
    } catch {
      // Signed out: the phone/code card shows.
    } finally {
      if (n === meRequest.current) setAuthChecked(true)
    }
  }, [])
  useEffect(() => {
    loadMe()
    return () => {
      meRequest.current++
    }
  }, [loadMe])

  // Whether the details are open for editing. Decided once per sign-in: a profile
  // that is already complete shows as a short summary with «ویرایش».
  const [editing, setEditing] = useState(null)

  // After the SMS-code sign-in: this page and the header both read /auth/me again.
  async function signedInHere() {
    await loadMe()
    announceAuthChange()
  }

  async function signOutHere() {
    // The header tries a silent SSO sign-in when it finds nobody signed in; here that
    // would sign the previous person back in, so it counts as already tried.
    try {
      sessionStorage.setItem('sso:silentTried', '1')
    } catch {}
    await clearSession()
    meRequest.current++
    setUser(null)
    setEditing(null)
    setFieldErrors({})
    setError('')
    tradePrefillDone.current = false
    setForm({ customerName: '', customerEmail: '', nationalCode: '', fatherName: '', birthDate: '', province: '', city: '', address: '' })
  }

  // Once identity is proven, try a one-time pull from the trade platform by the
  // same phone number and fill in only whatever the form still has blank — a
  // saved profile or anything the buyer already typed always wins.
  useEffect(() => {
    if (!user || tradePrefillDone.current) return
    tradePrefillDone.current = true
    api
      .get('/auth/trade-profile')
      .then((res) => {
        const profile = res?.profile
        if (!profile) return
        setForm((prev) => ({
          ...prev,
          nationalCode: prev.nationalCode || profile.nationalCode || '',
          fatherName: prev.fatherName || profile.fatherName || '',
          birthDate: prev.birthDate || profile.birthDate || '',
          city: prev.city || profile.city || '',
          address: prev.address || profile.address || '',
        }))
      })
      .catch(() => {})
  }, [user])

  // Newcomer-only gathering: ask the server as soon as the phone is proven, so
  // a student learns this one isn't for them before typing the whole form.
  // POST /orders runs the same check; this is only the early warning.
  useEffect(() => {
    setStudentBlock('')
    if (!user || !event?.newcomersOnly) return
    let live = true
    api
      .get(`/events/${event.id}/eligibility`)
      .catch((err) => (err.data?.isStudent ? { eligible: false, message: err.message } : null))
      .then((res) => {
        if (live && res && res.eligible === false) setStudentBlock(res.message)
      })
    return () => {
      live = false
    }
  }, [user, event?.id, event?.newcomersOnly])

  // A gathering's price is the whole total; a course's is the server's one course-level
  // بیعانه. The server prices the order again either way. A free gathering
  // still short-circuits the gateway below.
  // A discount code, for a paid gathering only (a course registration takes no payment here).
  // The codes are the CRM's. { code, discount } once POST /orders/coupon accepted it; the server applies it again on the order.
  const [couponInput, setCouponInput] = useState('')
  const [coupon, setCoupon] = useState(null)
  const [couponError, setCouponError] = useState('')
  const [couponLoading, setCouponLoading] = useState(false)
  const finalPrice = item ? Math.max(0, item.price - (coupon?.discount || 0)) : 0

  async function applyCoupon() {
    setCouponError('')
    setCouponLoading(true)
    try {
      setCoupon(await api.post('/orders/coupon', { code: couponInput.trim(), eventId: event.id }))
    } catch (err) {
      setCouponError(err.message)
    } finally {
      setCouponLoading(false)
    }
  }

  function setField(key, value, extra = {}) {
    setForm((prev) => ({ ...prev, [key]: value, ...extra }))
    setFieldErrors((prev) => {
      if (!prev[key] && !Object.keys(extra).some((k) => prev[k])) return prev
      const next = { ...prev }
      delete next[key]
      for (const k of Object.keys(extra)) delete next[k]
      if (Object.keys(next).length === 0) setError('')
      return next
    })
  }

  // The account already carries a name, so it is shown but not editable here —
  // an empty one means the SSO has none yet and this form collects it.
  const nameLocked = Boolean(user?.name)
  // The panel lets a student fill each profile detail once and then locks it; a detail
  // it already holds is shown here the same way: filled in and not editable.
  const locked = (key) => Boolean(user?.[key])
  const anyLocked = nameLocked || EXTRA_FIELDS.some(locked)
  // Live colour per field: green once it holds a valid value, orange while it is
  // still missing or wrong, red after a submit flagged it. An empty optional field stays plain.
  const liveErrors = validateCheckout(form, { nameLocked })
  const fieldClass = (k) =>
    `field ${fieldErrors[k] ? 'has-error' : liveErrors[k] ? 'is-empty' : String(form[k] || '').trim() ? 'is-filled' : ''}`
  // Signed in is not enough: the SSO must have verified the number.
  const phoneProven = Boolean(user?.phoneVerified)
  const detailsDisabled = !user || !phoneProven
  const profileComplete = Object.keys(liveErrors).length === 0
  useEffect(() => {
    if (user && phoneProven && editing === null) setEditing(!profileComplete)
    // Decided once, when the signed-in buyer's profile has arrived.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, phoneProven])
  const showSummary = Boolean(user && phoneProven && editing === false)

  // Trigger Payment after VPN Check
  async function executePaymentOrder() {
    setError('')
    setLoading(true)
    try {
      // «الان وقتشه»: the teacher chosen on the course page (the link's, else the one remembered
      // for this course). The server refuses it when that class filled up; the ERP seats it on payment.
      const saved = readChoice()
      const teacherSlug = params.get('instructor') || (saved && String(saved.courseId) === String(courseOffer?.course?.id) ? saved.slug : '')
      const res = await api.post('/orders', {
        ...form,
        items: [event ? { eventId: event.id } : { erpProductId: courseOffer.course.id, ...(course.preRegistration ? { consultationDay } : {}), ...(teacherSlug ? { teacherSlug } : {}) }],
        couponCode: coupon?.code,
        // The campaign that brought the buyer, so the payment is credited to it.
        attribution: getAttribution(),
      })
      if (!res?.payUrl) throw Object.assign(new Error('آدرس درگاه پرداخت دریافت نشد'), { noPayUrl: true, res })
      // Loading stays on until the browser has left for the gateway.
      window.location.href = res.payUrl
    } catch (err) {
      setLoading(false)
      if (!reachedApi(err)) {
        reportCheckoutError(err.noPayUrl ? 'no-pay-url' : 'network', err, { response: err.data ?? err.res, finalPrice })
        // fetch's own errors are English ("Failed to fetch"): say it in Persian.
        if (!err.status && !err.noPayUrl) {
          setError('ارتباط با سرور برقرار نشد. اتصال اینترنت خود را بررسی کرده و دوباره تلاش کنید.')
          return
        }
      }
      // Signed out, or the SSO no longer vouches for the number, since the page
      // loaded: back to the sign-in block above instead of a dead end.
      if (err.data?.needsPhoneVerification) {
        setUser((prev) => (prev ? { ...prev, phoneVerified: false } : prev))
        setError(err.message)
        return
      }
      if (err.data?.needsOtp) {
        setUser(null)
        setEditing(null)
        return
      }
      if (err.data?.isStudent) {
        setStudentBlock(err.message)
        return
      }
      setError(err.message)
    }
  }

  // Everything after identity is settled: the VPN guard, then the order.
  async function continueToPayment() {
    // A free gathering never reaches the gateway, so skip the VPN check with it
    setLoading(true)
    if (finalPrice === 0) {
      executePaymentOrder()
      return
    }

    // Check IP & VPN
    try {
      const vpnCheck = await api.get('/auth/check-vpn')
      if (vpnCheck.isVpn) {
        setLoading(false)
        reportCheckoutError('vpn', { message: 'VPN detected before payment' }, { vpnCheck })
        setVpnModal({
          isOpen: true,
          targetUrl: '',
          targetTitle: 'درگاه پرداخت شاپرک زیبال',
          // Opens the modal already in its red "VPN is on" state.
          initialCheck: vpnCheck,
          onSuccess: () => {
            setVpnModal({ isOpen: false, targetUrl: '', targetTitle: '', onSuccess: null })
            executePaymentOrder()
          },
        })
        return
      }
    } catch (err) {
      // Continue if check fails
      reportCheckoutError('vpn-check', err)
    }

    executePaymentOrder()
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (!user) return
    if (course && !courseOffer.canRegister) {
      setError(course.soldOut ? 'ثبت‌نام این دوره بسته شده است.' : 'ثبت‌نام این دوره هنوز باز نشده است.')
      reportCheckoutError('course-closed', { message: course.soldOut ? 'sales ended' : 'not open yet' }, { courseId })
      return
    }

    if (course?.preRegistration && !consultationDay) {
      setError('یک روز برای جلسه مشاوره انتخاب کنید.')
      return
    }

    const errors = validateCheckout(form, { nameLocked })
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) {
      // A collapsed profile summary opens, so the flagged fields are visible.
      setEditing(true)
      // The summary sits right above the pay button, where the buyer is
      // looking; each field also turns red with its own message.
      setError('برای ادامه، این موارد را تکمیل یا اصلاح کنید:')
      // Which fields and what was wrong; never the values themselves.
      reportCheckoutError('validation', { message: Object.keys(errors).join(', ') }, { errors })
      return
    }

    // These details are saved to the buyer's account and cannot be changed by
    // them afterwards, so they are shown for review before anything is saved.
    setReviewOpen(true)
  }

  async function confirmAndPay() {
    setReviewOpen(false)
    // On from here: the profile save and the VPN check below both take a moment.
    setLoading(true)
    // Fill in a name the SSO account lacks, plus the identity fields collected
    // here, at the SSO and the portal, so the profile carries them for next time. Best effort
    // on purpose: the order already carries the typed values, so a failed
    // profile write must not cost the buyer their checkout.
    try {
      const updated = await api.put('/auth/me', {
        ...(!nameLocked && form.customerName.trim() ? { name: form.customerName.trim() } : {}),
        ...extraFieldsFrom(form),
      })
      setUser((prev) => ({ ...prev, ...updated }))
    } catch (err) {
      // Not shown to the buyer — see above — but recorded.
      reportCheckoutError('profile', err, { response: err.data })
    }

    continueToPayment()
  }

  if (courseId && !courseOffer) {
    return (
      <section className="section">
        <div className="container">
          <div className="empty">
            {courseLoadError ? (
              <>{courseLoadError} <Link href="/courses" style={{ color: 'var(--green)' }}>مشاهده دوره‌ها</Link></>
            ) : 'در حال بارگذاری دوره…'}
          </div>
        </div>
      </section>
    )
  }

  // No ?event= / ?course=, or an id that is not in the catalogue.
  if (!item) {
    return (
      <section className="section">
        <div className="container">
          <div className="empty">
            موردی برای ثبت‌نام انتخاب نشده است. <Link href="/gatherings" style={{ color: 'var(--green)' }}>مشاهده دورهمی‌ها</Link>
          </div>
        </div>
      </section>
    )
  }

  // A stale link, or an item closed by hand, full, or (for a gathering) past
  // its deadline, lands here. The server enforces the same rules in
  // POST /orders, so this is the pleasant path to them, not the rule.
  // (`isClosed` reads the clock, which is safe here: this page is
  // client-rendered behind a Suspense boundary.)
  const pastDeadline = event ? isClosed(event) : false
  if ((event ? isSoldOutNow(event) : item.soldOut) || pastDeadline) {
    const listHref = event ? '/gatherings' : '/courses'
    return (
      <section className="section">
        <div className="container">
          <div className="empty">
            {pastDeadline ? <>مهلت ثبت‌نام «{item.title}» به پایان رسیده است.</> : <>ظرفیت «{item.title}» تکمیل شده است.</>}{' '}
            <Link href={listHref} style={{ color: 'var(--green)' }}>{event ? 'مشاهده دورهمی‌ها' : 'مشاهده دوره‌ها'}</Link>
          </div>
        </div>
      </section>
    )
  }

  return (
    <>
      <section className="section">
        <div className="container">
          <div className="card form-card" style={{ maxWidth: 620, textAlign: 'start' }}>
            <h2 style={{ marginBottom: 6 }}>
              {event ? 'تکمیل ثبت‌نام و پرداخت دورهمی' : course?.price > 0 ? 'تکمیل ثبت‌نام و پرداخت بیعانه دوره' : 'ثبت‌نام دوره'}
            </h2>
            <p className="muted" style={{ marginBottom: 20, fontSize: 13.5 }}>
              {event || course?.price > 0
                ? 'اطلاعات خود را وارد کرده و جهت پرداخت امن به درگاه شاپرکی زیبال منتقل شوید.'
                : 'اطلاعات خود را وارد کنید تا ثبت‌نام شما انجام شود.'}
            </p>
            {courseId && <ChosenInstructorNote courseId={courseId} slug={params.get('instructor')} />}

            {/* ---- Stage 1: who is buying — the SSO account, its number verified there ---- */}
            {!authChecked ? null : user && phoneProven ? (
              <div
                className="card mb-2"
                style={{
                  background: 'rgba(47, 191, 143, 0.08)',
                  borderColor: 'rgba(47, 191, 143, 0.35)',
                  padding: '12px 16px',
                  fontSize: 13.5,
                }}
              >
                <div className="row-between">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <FiCheckCircle style={{ color: 'var(--green)', flexShrink: 0 }} />
                    <span>
                      شماره <strong dir="ltr">{user.phone}</strong> تایید شد
                      {user.name ? <> — خوش آمدید، <strong>{user.name}</strong></> : null}
                    </span>
                  </span>
                  {/* Someone else buying on this device: sign out here and start again. */}
                  <button
                    type="button"
                    onClick={signOutHere}
                    className="btn btn-outline btn-sm"
                    style={{ padding: '4px 12px', fontSize: 12.5, flexShrink: 0 }}
                  >
                    ورود با شماره‌ی دیگر
                  </button>
                </div>
              </div>
            ) : (
              <CheckoutPhoneSignIn
                key={user ? 'unverified' : 'signed-out'}
                initialPhone={user?.phone || ''}
                intro={
                  user
                    ? user.phone
                      ? 'شماره همراه حساب شما هنوز تأیید نشده است. با کد پیامکی تأییدش کنید.'
                      : 'اطلاعات حساب شما از سامانه هویت دریافت نشد. با شماره همراه خود وارد شوید.'
                    : undefined
                }
                onSignedIn={signedInHere}
              />
            )}

            {studentBlock && (
              <div className="card mb-2" style={{ borderColor: 'var(--green)', padding: 18, fontSize: 14, lineHeight: 2 }}>
                <strong style={{ color: 'var(--green)', display: 'block', marginBottom: 6 }}>دانشجوی عزیز کیاوش</strong>
                {studentBlock}
                <div style={{ marginTop: 12 }}>
                  <a href={USER_PANEL_ENTRY} className="btn btn-outline btn-sm">ورود به پنل کاربری</a>
                </div>
              </div>
            )}

            {/* Item Summary Card */}
            <div className="card mb-2" style={{ background: 'var(--bg-2)', padding: 18 }}>
              <div className="row-between">
                <div>
                  <span className="badge badge-gold">{event ? 'دورهمی' : course.preRegistration ? 'پیش‌ثبت‌نام' : 'ثبت‌نام دوره'}</span>
                  <h4 style={{ fontSize: 16, fontWeight: 800, marginTop: 6 }}>{item.title}</h4>
                  {event && (
                    <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
                      {[formatEventDate(event.startsAt), event.city].filter(Boolean).join(' — ')}
                    </div>
                  )}
                  {event?.newcomersOnly && (
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--green)', marginTop: 4 }}>
                      {NEWCOMERS_NOTICE}
                    </div>
                  )}
                </div>
                {(event || (course && course.price > 0)) && (
                  <div style={{ textAlign: 'end' }}>
                    {course && (
                      <div className="muted" style={{ fontSize: 11.5, marginBottom: 2 }}>
                        بیعانه ثبت‌نام
                      </div>
                    )}
                    <div className="price" style={{ fontSize: 18 }}>
                      {item.price > 0 ? `${toman(item.price)} تومان` : 'رایگان'}
                    </div>
                  </div>
                )}
              </div>

              {course && !courseOffer.canRegister && (
                <div style={{ borderTop: '1px solid var(--border)', marginTop: 14, paddingTop: 12 }}>
                  <p className="muted" style={{ fontSize: 13 }}>
                    {course.soldOut ? 'ثبت‌نام این دوره بسته شده است.' : 'ثبت‌نام این دوره هنوز باز نشده است.'}
                  </p>
                </div>
              )}
            </div>

            {/* ---- Stage 2: the order itself, greyed out until stage 1 passes ---- */}
            {!studentBlock && (
            <fieldset
              disabled={detailsDisabled}
              style={{
                border: 0,
                margin: 0,
                padding: 0,
                minInlineSize: 0,
                opacity: detailsDisabled ? 0.45 : 1,
                filter: detailsDisabled ? 'grayscale(0.7)' : 'none',
                transition: 'opacity 0.25s ease, filter 0.25s ease',
              }}
            >
              {detailsDisabled && (
                <p className="muted" style={{ fontSize: 12.5, marginBottom: 12 }}>
                  برای تکمیل اطلاعات و پرداخت، ابتدا شماره موبایل خود را تایید کنید.
                </p>
              )}

              {course && course.price > 0 && (
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginBottom: 20, fontSize: 14 }}>
                  <div className="row-between" style={{ fontSize: 17, fontWeight: 900 }}>
                    <span>مبلغ بیعانه قابل پرداخت:</span>
                    <span style={{ color: 'var(--green)' }}>{toman(finalPrice)} تومان</span>
                  </div>
                </div>
              )}

              {event && (
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginBottom: 20, fontSize: 14 }}>
                  {event.price > 0 && (
                    <div className="field" style={{ marginBottom: 14 }}>
                      <label htmlFor="coupon-code">کد تخفیف</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <Input
                          id="coupon-code"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                          // Enter applies the code; this field sits outside the order form.
                          onKeyDown={(e) => { if (e.key === 'Enter' && couponInput.trim() && !coupon) applyCoupon() }}
                          placeholder="اگر کد تخفیف دارید وارد کنید"
                          style={{ flex: 1 }}
                          disabled={!!coupon}
                          aria-invalid={!!couponError}
                        />
                        {coupon ? (
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => { setCoupon(null); setCouponInput('') }}>
                            حذف کد
                          </button>
                        ) : (
                          <button type="button" className="btn btn-outline btn-sm" onClick={applyCoupon} disabled={couponLoading || !couponInput.trim()}>
                            {couponLoading ? '...' : 'اعمال کد'}
                          </button>
                        )}
                      </div>
                      <FieldError message={couponError} />
                    </div>
                  )}
                  {coupon && (
                    <>
                      <div className="row-between muted" style={{ marginBottom: 6 }}>
                        <span>مبلغ دورهمی:</span>
                        <span>{toman(event.price)} تومان</span>
                      </div>
                      <div className="row-between" style={{ marginBottom: 10, color: 'var(--green)' }}>
                        <span>تخفیف ({coupon.code}):</span>
                        <span>{toman(coupon.discount)}− تومان</span>
                      </div>
                    </>
                  )}
                  <div className="row-between" style={{ fontSize: 17, fontWeight: 900 }}>
                    <span>مبلغ نهایی قابل پرداخت:</span>
                    <span style={{ color: 'var(--green)' }}>{toman(finalPrice)} تومان</span>
                  </div>
                </div>
              )}

              {/* Customer Details Form */}
              <form onSubmit={submit} noValidate>
                {course?.preRegistration && courseOffer.canRegister && (
                  <div className="field" style={{ marginBottom: 18 }}>
                    <label>روز جلسه مشاوره</label>
                    {Array.isArray(courseOffer.days) && courseOffer.days.length > 0 ? (
                      <ConsultationCalendar days={courseOffer.days} until={courseOffer.until || null} value={consultationDay} onChange={setConsultationDay} />
                    ) : (
                      <p className="muted" style={{ fontSize: 13 }}>
                        {Array.isArray(courseOffer.days) ? 'در حال حاضر روز خالی برای مشاوره وجود ندارد.' : 'روزهای مشاوره اکنون در دسترس نیست؛ کمی بعد دوباره تلاش کنید.'}
                      </p>
                    )}
                    {/* The calendar's own note says this once `until` is known. */}
                    {!(Array.isArray(courseOffer.days) && courseOffer.days.length > 0 && courseOffer.until) && (
                      <p className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>
                        ساعت دقیق جلسه را کارشناس ما هماهنگ می‌کند و با پیامک برایتان می‌فرستد.
                      </p>
                    )}
                  </div>
                )}

                {showSummary ? (
                  <div className="card mb-2" style={{ padding: '12px 16px', fontSize: 13.5 }}>
                    <div className="row-between" style={{ marginBottom: 8 }}>
                      <strong>اطلاعات ثبت‌نام‌کننده</strong>
                      {/* The panel locks a detail once it is saved; with all of them locked
                          there is nothing to edit here, so the button leads there instead. */}
                      {nameLocked && EXTRA_FIELDS.every(locked) ? (
                        <a href={USER_PANEL_ENTRY} className="btn btn-outline btn-sm" style={{ padding: '4px 12px', fontSize: 12.5 }}>
                          <FiEdit2 /> تغییر در پنل کاربری
                        </a>
                      ) : (
                        <button type="button" className="btn btn-outline btn-sm" style={{ padding: '4px 12px', fontSize: 12.5 }} onClick={() => setEditing(true)}>
                          <FiEdit2 /> ویرایش
                        </button>
                      )}
                    </div>
                    <dl className="checkout-summary" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', margin: 0 }}>
                      {[
                        ['نام', user.name || form.customerName],
                        ['کد ملی', form.nationalCode],
                        ['تاریخ تولد', form.birthDate],
                        ['شهر', [form.province, form.city].filter(Boolean).join('، ')],
                      ].map(([label, value]) => (
                        <div key={label} style={{ display: 'contents' }}>
                          <dt className="muted">{label}</dt>
                          <dd style={{ margin: 0 }}>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : (
                <>
                {anyLocked && (
                  <p className="muted" style={{ fontSize: 12, marginBottom: 12 }}>
                    اطلاعات ثبت‌شده در حساب شما قابل ویرایش نیست؛ برای تغییر به پنل کاربری مراجعه کنید.
                  </p>
                )}
                <div className="field-row">
                  <div className={fieldClass('customerName')}>
                    <label>نام و نام خانوادگی *</label>
                    <Input
                      value={form.customerName}
                      onChange={(e) => setField('customerName', e.target.value)}
                      aria-invalid={!!fieldErrors.customerName}
                      placeholder="مثلا: علی محمدی"
                      required
                      disabled={nameLocked}
                    />
                    <FieldError message={fieldErrors.customerName} />
                  </div>
                  <div className={fieldClass('fatherName')}>
                    <label>نام پدر *</label>
                    <Input
                      value={form.fatherName}
                      onChange={(e) => setField('fatherName', e.target.value)}
                      aria-invalid={!!fieldErrors.fatherName}
                      placeholder="مثلا: حسن"
                      required
                      disabled={locked('fatherName')}
                    />
                    <FieldError message={fieldErrors.fatherName} />
                  </div>
                </div>
                <div className="field-row">
                  <div className={fieldClass('nationalCode')}>
                    <label>کد ملی *</label>
                    <Input
                      value={form.nationalCode}
                      onChange={(e) => setField('nationalCode', e.target.value)}
                      aria-invalid={!!fieldErrors.nationalCode}
                      placeholder="۱۲۳۴۵۶۷۸۹۰"
                      dir="ltr"
                      className="text-end"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      disabled={locked('nationalCode')}
                    />
                    <FieldError message={fieldErrors.nationalCode} />
                  </div>
                  <div className={fieldClass('birthDate')}>
                    <label>تاریخ تولد (شمسی) *</label>
                    <JalaliDateInput
                      value={form.birthDate}
                      onChange={(v) => setField('birthDate', v)}
                      aria-invalid={!!fieldErrors.birthDate}
                      required
                      disabled={locked('birthDate')}
                    />
                    <FieldError message={fieldErrors.birthDate} />
                  </div>
                </div>
                <div className="field-row">
                  <div className={fieldClass('province')}>
                    <label>استان *</label>
                    <Select
                      value={form.province}
                      onValueChange={(v) => setField('province', v, { city: '' })}
                      disabled={locked('province')}
                    >
                      <SelectTrigger style={{ width: '100%' }}>
                        <SelectValue placeholder="انتخاب استان" />
                      </SelectTrigger>
                      <SelectContent>
                        {IRAN_PROVINCES.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError message={fieldErrors.province} />
                  </div>
                  <div className={fieldClass('city')}>
                    <label>شهر *</label>
                    <Select
                      value={form.city}
                      onValueChange={(v) => setField('city', v)}
                      disabled={!form.province || locked('city')}
                    >
                      <SelectTrigger style={{ width: '100%' }}>
                        <SelectValue placeholder={form.province ? 'انتخاب شهر' : 'ابتدا استان'} />
                      </SelectTrigger>
                      <SelectContent>
                        {(iranLocations[form.province] || []).map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError message={fieldErrors.city} />
                  </div>
                </div>
                <div className={fieldClass('customerEmail')}>
                  <label>ایمیل (اختیاری)</label>
                  <Input
                    type="email"
                    inputMode="email"
                    dir="ltr"
                    className="text-end"
                    value={form.customerEmail}
                    onChange={(e) => setField('customerEmail', e.target.value)}
                    aria-invalid={!!fieldErrors.customerEmail}
                    placeholder="you@example.com"
                  />
                  <FieldError message={fieldErrors.customerEmail} />
                </div>
                <div className={fieldClass('address')}>
                  <label>آدرس دقیق *</label>
                  <Textarea
                    value={form.address}
                    onChange={(e) => setField('address', e.target.value)}
                    aria-invalid={!!fieldErrors.address}
                    placeholder="آدرس کامل پستی"
                    required
                    disabled={locked('address')}
                    // Two lines are enough for an address; the default box is twice as tall.
                    style={{ minHeight: 68 }}
                  />
                  <FieldError message={fieldErrors.address} />
                </div>
                </>
                )}
                {/* Every problem is restated right here, next to the button the
                    buyer just pressed — not at the top of the card. */}
                {error && (
                  <div className="alert alert-error checkout-error-summary" role="alert" aria-live="assertive">
                    {error}
                    {Object.keys(fieldErrors).length > 0 && (
                      <ul>
                        {Object.keys(FIELD_LABELS)
                          .filter((k) => fieldErrors[k])
                          .map((k) => (
                            <li key={k}>{FIELD_LABELS[k]}</li>
                          ))}
                      </ul>
                    )}
                  </div>
                )}

                <button className="btn btn-gold pay-btn" disabled={loading || (course?.preRegistration && !consultationDay)} aria-busy={loading}>
                  {loading ? <FiLoader className="spin" style={{ verticalAlign: -2 }} /> : <FiShield style={{ verticalAlign: -2 }} />}
                  {loading ? (
                    course && finalPrice === 0 ? 'در حال ثبت‌نام...' : 'در حال اتصال به درگاه...'
                  ) : course?.preRegistration ? (
                    <span>پرداخت {depositWords(course.price)} و ثبت روز</span>
                  ) : course ? (
                    finalPrice > 0 ? (
                      <>
                        <span>خرید</span>
                        <span className="pay-amount">({toman(finalPrice)} تومان بیعانه)</span>
                      </>
                    ) : (
                      <span>خرید</span>
                    )
                  ) : (
                    <>
                      <span>پرداخت و ثبت‌نام</span>
                      <span className="pay-amount">{toman(finalPrice)} تومان</span>
                    </>
                  )}
                </button>

                {course && (
                  <ConsultButton fullWidth style={{ marginTop: 10 }} />
                )}

                {/* Gateway & Security Official Badges — wrap onto two rows on
                    phones instead of squeezing three labels into one. */}
                <div className="checkout-badges">
                  {(event || finalPrice > 0) && <>
                  <div>
                    <span style={{ background: '#fff', borderRadius: 4, padding: '2px 4px', display: 'inline-flex', alignItems: 'center' }}>
                      <img src="/uploads/zibal.svg" alt="زیبال" style={{ height: 16, width: 'auto', objectFit: 'contain' }} />
                    </span>
                    <span>درگاه رسمی شاپرک زیبال</span>
                  </div>
                  <span className="sep">•</span>
                  </>}
                  <div>
                    <span style={{ background: '#fff', borderRadius: 4, padding: '2px 4px', display: 'inline-flex', alignItems: 'center' }}>
                      <img src="/uploads/enamad.svg" alt="اینماد" style={{ height: 16, width: 16, objectFit: 'contain' }} />
                    </span>
                    <span>نماد اعتماد الکترونیکی</span>
                  </div>
                  <span className="sep">•</span>
                  <span style={{ color: 'var(--green)' }}>
                    <FiCheckCircle /> ثبت‌نام آنی
                  </span>
                </div>
              </form>
            </fieldset>
            )}
          </div>
        </div>
      </section>

      {/* VPN Warning Modal */}
      <VpnGuardModal
        isOpen={vpnModal.isOpen}
        onClose={() => setVpnModal({ isOpen: false, targetUrl: '', targetTitle: '', onSuccess: null })}
        targetUrl={vpnModal.targetUrl}
        targetTitle={vpnModal.targetTitle}
        onSuccess={vpnModal.onSuccess}
        initialCheck={vpnModal.initialCheck}
      />

      {reviewOpen && (
        <ReviewDetailsModal
          rows={[
            ['نام و نام خانوادگی', nameLocked ? user?.name : form.customerName],
            ['ایمیل', form.customerEmail],
            ['نام پدر', form.fatherName],
            ['کد ملی', form.nationalCode],
            ['تاریخ تولد', form.birthDate],
            ['استان', form.province],
            ['شهر', form.city],
            ['آدرس', form.address],
          ]}
          onConfirm={confirmAndPay}
          onCancel={() => setReviewOpen(false)}
        />
      )}
    </>
  )
}

/**
 * The buyer's details, shown once more before they are saved: they go onto the
 * buyer's account (the SSO), where they are the buyer's to set once and only
 * support can change them after. Escape, the backdrop and «ویرایش» go back to
 * the form unchanged.
 */
function ReviewDetailsModal({ rows, onConfirm, onCancel }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  return (
    <div className="liquid-modal-overlay vpn-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="review-modal-title">
      <div onClick={onCancel} className="liquid-modal-backdrop" />
      <div className="liquid-glass-card vpn-modal" style={{ direction: 'rtl' }}>
        <div className="liquid-orb liquid-orb-gold" />
        <div className="vpn-modal-head">
          <span className="vpn-modal-badge"><FiShield /></span>
          <strong className="vpn-modal-kicker">بررسی اطلاعات پیش از پرداخت</strong>
        </div>
        <div className="vpn-modal-body" style={{ textAlign: 'start', paddingTop: 6 }}>
          <h3 id="review-modal-title" className="vpn-modal-title" style={{ textAlign: 'center' }}>
            اطلاعات زیر درست است؟
          </h3>
          <p className="vpn-modal-text" style={{ textAlign: 'center', marginBottom: 14 }}>
            این اطلاعات در حساب کاربری شما ثبت می‌شود و پس از ذخیره <strong style={{ color: 'var(--green)' }}>قابل تغییر نیست</strong>.
            لطفاً پیش از پرداخت از درستی آن مطمئن شوید.
          </p>
          <dl style={{ margin: 0, border: '1px solid var(--border)', borderRadius: 12, padding: '10px 14px', fontSize: 13.5 }}>
            {rows.filter(([, value]) => String(value ?? '').trim()).map(([label, value]) => (
              <div key={label} style={{ display: 'flex', gap: 12, padding: '5px 0' }}>
                <dt className="muted" style={{ width: 110, flexShrink: 0 }}>{label}</dt>
                <dd style={{ margin: 0, fontWeight: 700, minWidth: 0, overflowWrap: 'anywhere' }}>{String(value).trim()}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="vpn-modal-actions">
          <button type="button" onClick={onConfirm} className="btn btn-gold">
            <FiCheckCircle /> تأیید و پرداخت
          </button>
          {/* Focused first, so a stray Enter goes back to the form rather than paying. */}
          <button type="button" autoFocus onClick={onCancel} className="btn btn-outline btn-sm">
            <FiEdit2 /> ویرایش اطلاعات
          </button>
        </div>
      </div>
    </div>
  )
}
