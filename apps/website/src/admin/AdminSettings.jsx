'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api.js'
import {
  FiSliders,
  FiGlobe,
  FiPhone,
  FiCreditCard,
  FiMessageSquare,
  FiShield,
  FiKey,
  FiCheck,
  FiTrash2,
  FiCopy,
  FiPlus,
  FiUpload,
  FiInfo,
  FiHardDrive,
  FiX,
  FiRefreshCw,
  FiClipboard,
  FiSend,
} from 'react-icons/fi'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import FaqField from '@/admin/FaqField.jsx'
import { parsePickerSettings } from '@/components/instructors/labels.js'

// Addresses, keys and SDK errors read left to right in a fixed-width font; Persian text does not.
const isLatin = (text) => /^[\x20-\x7E]*$/.test(String(text || ''))

export default function AdminSettings() {
  const [activeTab, setActiveTab] = useState('general')
  const [settings, setSettings] = useState({})
  // The settings as last read from the server: a save sends only what differs from
  // it, so it never writes back a value someone changed elsewhere meanwhile (the
  // questionnaire SMS switch in the questionnaire table, say).
  const [loaded, setLoaded] = useState({})
  const [myIp, setMyIp] = useState('')
  const [tokens, setTokens] = useState([])
  const [newTokenName, setNewTokenName] = useState('')
  const [newTokenDesc, setNewTokenDesc] = useState('')
  const [createdToken, setCreatedToken] = useState(null)
  const [msg, setMsg] = useState({ text: '', type: '' })
  const [saving, setSaving] = useState(false)
  const [copySuccess, setCopySuccess] = useState('')
  const [storage, setStorage] = useState(null)
  const [storageTest, setStorageTest] = useState(null)
  const [testingStorage, setTestingStorage] = useState(false)
  const [smsTestPhone, setSmsTestPhone] = useState('')
  const [smsTest, setSmsTest] = useState({ text: '', type: '' })
  const [testingSms, setTestingSms] = useState(false)

  useEffect(() => {
    // Load all settings
    api.get('/settings/admin/all').then((s) => { setSettings(s); setLoaded(s) }).catch(() => {})
    // Load IP info
    api.get('/auth/my-ip').then((res) => setMyIp(res.ip || '')).catch(() => {})
    // Load API tokens
    loadTokens()
    // Upload storage settings (from .env on the API server)
    api.get('/settings/storage').then(setStorage).catch(() => {})
  }, [])

  async function runStorageTest() {
    setTestingStorage(true)
    setStorageTest(null)
    try {
      setStorageTest(await api.post('/settings/storage/test', {}))
    } catch (err) {
      setStorageTest({ ok: false, steps: [], error: err.message })
    } finally {
      setTestingStorage(false)
    }
  }

  // The questionnaire SMS as saved (server lib/questionnaire-sms.js), sent to one number.
  async function sendQuestionnaireSmsTest() {
    setTestingSms(true)
    setSmsTest({ text: '', type: '' })
    try {
      await api.post('/questionnaire/admin/sms-test', { phone: smsTestPhone })
      setSmsTest({ text: 'پیامک آزمایشی ارسال شد.', type: 'ok' })
    } catch (err) {
      setSmsTest({ text: err.message, type: 'error' })
    } finally {
      setTestingSms(false)
    }
  }

  async function loadTokens() {
    api.get('/tokens').then(setTokens).catch(() => {})
  }

  async function saveSettings(e) {
    e.preventDefault()
    setSaving(true)
    setMsg({ text: '', type: '' })
    try {
      const changed = Object.fromEntries(Object.entries(settings).filter(([k, v]) => v !== loaded[k]))
      // The server returns every setting as stored, cleaned (a typed address lower-cased),
      // including any changed elsewhere since this page was opened.
      const saved = await api.put('/settings', changed)
      setSettings(saved)
      setLoaded(saved)
      setMsg({ text: 'تنظیمات با موفقیت ذخیره شد.', type: 'ok' })
    } catch (err) {
      setMsg({ text: err.message, type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  async function handleCreateToken(e) {
    e.preventDefault()
    if (!newTokenName.trim()) return
    try {
      const res = await api.post('/tokens', { name: newTokenName, description: newTokenDesc })
      setCreatedToken(res.token)
      setNewTokenName('')
      setNewTokenDesc('')
      loadTokens()
    } catch (err) {
      alert(err.message)
    }
  }

  async function handleDeleteToken(id) {
    if (!confirm('آیا از ابطال این توکن API اطمینان دارید؟')) return
    try {
      await api.del(`/tokens/${id}`)
      loadTokens()
    } catch (err) {
      alert(err.message)
    }
  }

  function addCurrentIpToWhitelist() {
    if (!myIp) return
    const current = settings.allowedIps || ''
    const lines = current.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
    if (!lines.includes(myIp)) {
      const updated = lines.length ? `${lines.join('\n')}\n${myIp}` : myIp
      setSettings({ ...settings, allowedIps: updated })
    }
  }

  // «الان وقتشه» picker settings: one JSON value (server lib/picker-settings.js).
  const picker = parsePickerSettings(settings.instructorPicker, { keepIncomplete: true })
  const setPicker = (patch) => setSettings({ ...settings, instructorPicker: JSON.stringify({ ...picker, ...patch }) })

  function copyToClipboard(text) {
    navigator.clipboard.writeText(text)
    setCopySuccess('کپی شد!')
    setTimeout(() => setCopySuccess(''), 2500)
  }

  const tabs = [
    { id: 'general', label: 'عمومی و سئو', Icon: FiGlobe },
    { id: 'contact', label: 'اطلاعات تماس', Icon: FiPhone },
    { id: 'picker', label: 'بخش انتخاب مدرس', Icon: FiSliders },
    { id: 'payment', label: 'درگاه پرداخت زیبال', Icon: FiCreditCard },
    { id: 'sms', label: 'سامانه پیامک و OTP', Icon: FiMessageSquare },
    { id: 'questionnaireSms', label: 'پیامک پرسشنامه', Icon: FiClipboard },
    { id: 'security', label: 'امنیت و IP مجاز', Icon: FiShield },
    { id: 'tokens', label: 'توکن‌های API', Icon: FiKey },
    { id: 'storage', label: 'فضای ذخیره‌سازی (S3)', Icon: FiHardDrive },
  ]

  return (
    <>
      <div className="row-between mb-2">
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>تنظیمات پنل مدیریت</h2>
      </div>

      {msg.text && (
        <div className={`alert ${msg.type === 'ok' ? 'alert-ok' : 'alert-error'}`}>
          {msg.text}
        </div>
      )}

      {/* Settings Navigation Tabs */}
      <div
        style={{
          display: 'flex',
          gap: 8,
          marginBottom: 24,
          flexWrap: 'wrap',
          borderBottom: '1px solid var(--border)',
          paddingBottom: 12,
        }}
      >
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setActiveTab(id)
              setMsg({ text: '', type: '' })
            }}
            className={`btn btn-sm ${activeTab === id ? 'btn-gold' : 'btn-outline'}`}
            style={{ borderRadius: 8 }}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {/* TAB 1: GENERAL & SEO */}
      {activeTab === 'general' && (
        <form onSubmit={saveSettings} className="card" style={{ maxWidth: 640, textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 17, color: 'var(--gold)' }}>اطلاعات پایه و سئو</h3>

          <div className="field">
            <label>نام سایت</label>
            <Input
              value={settings.siteName || ''}
              onChange={(e) => setSettings({ ...settings, siteName: e.target.value })}
              placeholder="موسسه آموزشی کیاوش"
            />
          </div>

          <div className="field">
            <label>شعار سایت (Tagline)</label>
            <Input
              value={settings.siteTagline || ''}
              onChange={(e) => setSettings({ ...settings, siteTagline: e.target.value })}
              placeholder="مهندسی ذهن یک معامله‌گر برنده"
            />
          </div>

          <div className="field">
            <label>آدرس فایل لوگو (تصویر یا SVG)</label>
            <div style={{ display: 'flex', gap: 10 }}>
              <Input
                value={settings.logoUrl || ''}
                onChange={(e) => setSettings({ ...settings, logoUrl: e.target.value })}
                placeholder="/uploads/logo.svg یا URL دلخواه"
              />
              <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>
                <FiUpload /> آپلود لوگو
                <Input
                  type="file"
                  accept="image/*,.svg"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    if (e.target.files[0]) {
                      const res = await api.upload(e.target.files[0])
                      setSettings({ ...settings, logoUrl: res.url })
                    }
                  }}
                />
              </label>
            </div>
            {settings.logoUrl && (
              <div style={{ marginTop: 10, background: '#111', padding: 8, borderRadius: 8, display: 'inline-block', border: '1px solid var(--border)' }}>
                <img src={settings.logoUrl} alt="Logo" style={{ maxHeight: 40 }} />
              </div>
            )}
          </div>

          <div className="field">
            <label>توضیحات متای سئو (Meta Description)</label>
            <Textarea
              style={{ minHeight: 70 }}
              value={settings.metaDesc || ''}
              onChange={(e) => setSettings({ ...settings, metaDesc: e.target.value })}
              placeholder="توضیحاتی که در نتایج گوگل نمایش داده می‌شود..."
            />
          </div>

          <div className="field">
            <label>کلمات کلیدی سئو (با کاما جدا کنید)</label>
            <Input
              value={settings.metaKeywords || ''}
              onChange={(e) => setSettings({ ...settings, metaKeywords: e.target.value })}
              placeholder="آموزش فارکس, تحلیل تکنیکال, کیاوش, مدیریت سرمایه"
            />
          </div>

          <button className="btn btn-gold" disabled={saving}>
            <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
          </button>
        </form>
      )}

      {/* TAB 2: CONTACT & SOCIAL */}
      {activeTab === 'contact' && (
        <form onSubmit={saveSettings} className="card" style={{ maxWidth: 640, textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 17, color: 'var(--gold)' }}>اطلاعات تماس و شبکه‌های اجتماعی</h3>

          <div className="field-row">
            <div className="field">
              <label>شماره تماس</label>
              <Input
                value={settings.phone || ''}
                onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                placeholder="۰۲۱-۲۲۲۹۲۴۰۸"
              />
            </div>
            <div className="field">
              <label>ایمیل پشتیبانی</label>
              <Input
                type="email"
                value={settings.email || ''}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                placeholder="support@kiawosch.com"
              />
            </div>
          </div>

          <div className="field">
            <label>آدرس فیزیکی موسسه</label>
            <Input
              value={settings.address || ''}
              onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              placeholder="تهران، فرمانیه"
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label>کانال یا آیدی تلگرام</label>
              <Input
                value={settings.telegram || ''}
                onChange={(e) => setSettings({ ...settings, telegram: e.target.value })}
                placeholder="https://t.me/kiavosh"
              />
            </div>
            <div className="field">
              <label>پیج اینستاگرام</label>
              <Input
                value={settings.instagram || ''}
                onChange={(e) => setSettings({ ...settings, instagram: e.target.value })}
                placeholder="https://instagram.com/kiavosh"
              />
            </div>
          </div>

          <div className="field">
            <label>شماره یا لینک واتساپ</label>
            <Input
              value={settings.whatsapp || ''}
              onChange={(e) => setSettings({ ...settings, whatsapp: e.target.value })}
              placeholder="https://wa.me/989120000000"
            />
          </div>

          <button className="btn btn-gold" disabled={saving}>
            <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
          </button>
        </form>
      )}

      {/* «الان وقتشه» picker: texts, effects, sound, order and FAQ (AD-11, AD-05, LP-13) */}
      {activeTab === 'picker' && (
        <form onSubmit={saveSettings} className="card" style={{ maxWidth: 720, textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 17, color: 'var(--gold)' }}>بخش «الان وقتشه» در صفحه دوره</h3>

          <div className="field-row">
            <div className="field">
              <label>بالای عنوان</label>
              <Input value={picker.eyebrow} onChange={(e) => setPicker({ eyebrow: e.target.value })} placeholder="الان وقتشه" />
            </div>
            <div className="field">
              <label>عنوان</label>
              <Input value={picker.title} onChange={(e) => setPicker({ title: e.target.value })} placeholder="خالی: «۹ نگاه، یک متد» با تعداد مدرسین" />
            </div>
          </div>
          <div className="field">
            <label>زیرعنوان</label>
            <Input value={picker.subtitle} onChange={(e) => setPicker({ subtitle: e.target.value })} placeholder="مدرس خودت رو انتخاب کن" />
          </div>

          <div className="field">
            <label>ترتیب نمایش مدرسین</label>
            <select value={picker.order} onChange={(e) => setPicker({ order: e.target.value })} className="btn btn-outline btn-sm" style={{ width: '100%' }}>
              <option value="fixed">ثابت (ترتیب تعیین‌شده در صفحه مدرسین)</option>
              <option value="rotate">چرخشی (هر روز یک جایگاه جابه‌جا می‌شود تا هیچ مدرسی همیشه اول نباشد)</option>
            </select>
          </div>

          <Label htmlFor="picker-effects" className="row" style={{ gap: 10, fontSize: 14, marginBottom: 12, cursor: 'pointer' }}>
            <Checkbox id="picker-effects" checked={picker.effects} onCheckedChange={(v) => setPicker({ effects: v === true })} />
            افکت‌های حرکتی (خاموش = حالت ساده برای همه؛ تنظیم «کاهش حرکت» سیستم کاربر همیشه رعایت می‌شود)
          </Label>
          <Label htmlFor="picker-clips" className="row" style={{ gap: 10, fontSize: 14, marginBottom: 12, cursor: 'pointer' }}>
            <Checkbox id="picker-clips" checked={picker.entryClips} onCheckedChange={(v) => setPicker({ entryClips: v === true })} />
            پخش کلیپ کوتاه ورود مدرس منتخب (بی‌صدا؛ فقط برای مدرسی که کلیپ دارد)
          </Label>
          <Label htmlFor="picker-sound" className="row" style={{ gap: 10, fontSize: 14, marginBottom: 18, cursor: 'pointer' }}>
            <Checkbox id="picker-sound" checked={picker.sound} onCheckedChange={(v) => setPicker({ sound: v === true })} />
            نمایش دکمه صدا (صدا همیشه خاموش شروع می‌شود و فقط با انتخاب کاربر روشن می‌شود)
          </Label>

          <FaqField
            label="پرسش‌های متداول انتخاب مدرس"
            value={picker.faqs}
            onChange={(faqs) => setPicker({ faqs })}
            hint="زیر بخش انتخاب مدرس در صفحه دوره نمایش داده می‌شود؛ فقط پاسخ‌های تأییدشده وارد شود."
          />

          <button className="btn btn-gold" disabled={saving}>
            <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
          </button>
        </form>
      )}

      {/* TAB 3: PAYMENT (ZIBAL) */}
      {activeTab === 'payment' && (
        <form onSubmit={saveSettings} className="card" style={{ maxWidth: 640, textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 17, color: 'var(--gold)' }}>تنظیمات درگاه پرداخت زیبال</h3>

          <div className="field">
            <label>مرچنت کد زیبال (Merchant ID)</label>
            <Input
              value={settings.zibalMerchant || ''}
              onChange={(e) => setSettings({ ...settings, zibalMerchant: e.target.value })}
              placeholder="zibal (برای حالت تستی سندباکس) یا مرچنت اختصاصی"
            />
          </div>

          <div className="card mb-2" style={{ background: '#111', fontSize: 13.5, lineHeight: 1.8 }}>
            <p style={{ color: 'var(--gold)', fontWeight: 700 }}>
              <FiInfo style={{ verticalAlign: -2 }} /> راهنمای حالت تستی و عملیاتی:
            </p>
            <p className="muted mt-1">
              • برای حالت تست (بدون نیاز به ثبت‌نام)، مقدار مرچنت را برابر <code>zibal</code> بگذارید.
            </p>
            <p className="muted">
              • برای دریافت مبالغ واقعی، مرچنت کد دریافت‌شده از پنل <code>zibal.ir</code> را در کادر بالا وارد کنید.
            </p>
          </div>

          <h3 style={{ margin: '24px 0 8px', fontSize: 16, color: 'var(--gold)' }}>نمادهای اعتماد در فوتر سایت</h3>
          <p className="muted" style={{ fontSize: 13, marginBottom: 14, lineHeight: 1.9 }}>
            صفحه‌ای که با کلیک روی نماد اینماد و نماد زیبال در فوتر سایت باز می‌شود. خالی بماند، نشانی پیش‌فرض به کار می‌رود. تغییر تا چند دقیقه بعد در سایت دیده می‌شود.
          </p>
          <div className="field">
            <label>لینک اینماد</label>
            <Input
              dir="ltr"
              value={settings.enamadUrl || ''}
              onChange={(e) => setSettings({ ...settings, enamadUrl: e.target.value })}
              placeholder="https://trustseal.enamad.ir/?id=...&Code=..."
            />
          </div>
          <div className="field">
            <label>لینک نماد زیبال</label>
            <Input
              dir="ltr"
              value={settings.zibalTrustUrl || ''}
              onChange={(e) => setSettings({ ...settings, zibalTrustUrl: e.target.value })}
              placeholder="https://zibal.ir/trust/..."
            />
          </div>

          <button className="btn btn-gold" disabled={saving}>
            <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
          </button>
        </form>
      )}

      {/* TAB 4: SMS & OTP */}
      {activeTab === 'sms' && (
        <form onSubmit={saveSettings} className="card" style={{ maxWidth: 640, textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 17, color: 'var(--gold)' }}>تنظیمات سامانه پیامک و احراز هویت OTP</h3>

          <div className="field">
            <label>کلید API سامانه پیامک (کاوه‌نگار / فراز اس‌ام‌اس)</label>
            <Input
              type="password"
              value={settings.smsApiKey || ''}
              onChange={(e) => setSettings({ ...settings, smsApiKey: e.target.value })}
              placeholder="API Key پنل پیامک شما"
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label>شماره خط ارسال‌کننده (Sender)</label>
              <Input
                value={settings.smsSender || ''}
                onChange={(e) => setSettings({ ...settings, smsSender: e.target.value })}
                placeholder="10008663"
              />
            </div>
            <div className="field">
              <label>نام الگوی پترن OTP (در صورت استفاده از پترن)</label>
              <Input
                value={settings.smsPattern || ''}
                onChange={(e) => setSettings({ ...settings, smsPattern: e.target.value })}
                placeholder="verify"
              />
            </div>
          </div>

          <div className="card mb-2" style={{ background: '#111', fontSize: 13.5, lineHeight: 1.8 }}>
            <p style={{ color: 'var(--gold)', fontWeight: 700 }}>
              <FiInfo style={{ verticalAlign: -2 }} /> نکته حالت تستی OTP:
            </p>
            <p className="muted mt-1">
              اگر فیلد API Key خالی باشد، کدهای ورود ۶ رقمی در کنسول سرور لاگ می‌شوند تا بتوانید بدون هزینه سامانه پیامک را تست نمایید.
            </p>
          </div>

          <button className="btn btn-gold" disabled={saving}>
            <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
          </button>
        </form>
      )}

      {/* The SMS sent to whoever completes the questionnaire */}
      {activeTab === 'questionnaireSms' && (
        <form onSubmit={saveSettings} className="card" style={{ maxWidth: 640, textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 17, color: 'var(--gold)' }}>پیامک پس از تکمیل پرسشنامه</h3>

          <Label htmlFor="questionnaire-sms-enabled" className="row" style={{ gap: 10, fontSize: 14, marginBottom: 18, cursor: 'pointer' }}>
            <Checkbox
              id="questionnaire-sms-enabled"
              checked={settings.questionnaireSmsEnabled === 'true'}
              onCheckedChange={(v) => setSettings({ ...settings, questionnaireSmsEnabled: v === true ? 'true' : 'false' })}
            />
            ارسال پیامک به هر کسی که پرسشنامه را کامل کند
          </Label>

          <div className="field">
            <label>لینک</label>
            <Input
              dir="ltr"
              value={settings.questionnaireSmsLink || ''}
              onChange={(e) => setSettings({ ...settings, questionnaireSmsLink: e.target.value })}
              placeholder="https://kiawosch.com/..."
            />
          </div>

          <div className="field">
            <label>متن پیامک</label>
            <Textarea
              rows={5}
              value={settings.questionnaireSmsText || ''}
              onChange={(e) => setSettings({ ...settings, questionnaireSmsText: e.target.value })}
              placeholder={'{name} عزیز، ممنون که پرسشنامه را کامل کردید.\n{link}'}
            />
            <p className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>
              <span dir="ltr">{'{name}'}</span> با نام شخص و <span dir="ltr">{'{link}'}</span> با لینک بالا جایگزین می‌شود. هر نفر فقط یک بار، همان لحظه‌ی تکمیل، پیامک می‌گیرد.
            </p>
          </div>

          <button className="btn btn-gold mb-2" disabled={saving}>
            <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
          </button>

          <div className="card" style={{ background: '#111', fontSize: 13.5 }}>
            <p style={{ fontWeight: 700, marginBottom: 8 }}>ارسال آزمایشی (متن ذخیره‌شده)</p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <Input dir="ltr" value={smsTestPhone} onChange={(e) => setSmsTestPhone(e.target.value)} placeholder="09120000000" style={{ maxWidth: 220 }} />
              <button type="button" className="btn btn-outline btn-sm" disabled={testingSms || !smsTestPhone.trim()} onClick={sendQuestionnaireSmsTest}>
                <FiSend /> {testingSms ? 'در حال ارسال...' : 'ارسال آزمایشی'}
              </button>
            </div>
            {smsTest.text && <div className={`alert ${smsTest.type === 'ok' ? 'alert-ok' : 'alert-error'} mt-1`}>{smsTest.text}</div>}
          </div>
        </form>
      )}

      {/* TAB 5: IP WHITELIST & SECURITY */}
      {activeTab === 'security' && (
        <form onSubmit={saveSettings} className="card" style={{ maxWidth: 640, textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 17, color: 'var(--gold)' }}>امنیت و محدودیت ورود با IP مجاز (IP Whitelist)</h3>

          <Label htmlFor="ip-whitelist-enabled" className="row" style={{ gap: 10, fontSize: 14.5, marginBottom: 20, cursor: 'pointer' }}>
            <Checkbox
              id="ip-whitelist-enabled"
              checked={settings.ipWhitelistEnabled === 'true'}
              onCheckedChange={(v) => setSettings({ ...settings, ipWhitelistEnabled: v === true ? 'true' : 'false' })}
            />
            <strong>فعال‌سازی محدودیت دسترسی پنل فقط به IPهای مجاز</strong>
          </Label>

          <div className="field">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <label style={{ margin: 0 }}>لیست IPهای مجاز (هر IP در یک خط)</label>
              {myIp && (
                <button
                  type="button"
                  onClick={addCurrentIpToWhitelist}
                  className="btn btn-outline btn-sm"
                  style={{ padding: '3px 10px', fontSize: 12 }}
                >
                  + افزودن IP فعلی من ({myIp})
                </button>
              )}
            </div>
            <Textarea
              style={{ minHeight: 120, fontFamily: 'monospace', direction: 'ltr', textAlign: 'left' }}
              value={settings.allowedIps || ''}
              onChange={(e) => setSettings({ ...settings, allowedIps: e.target.value })}
              placeholder={`192.168.1.1\n5.120.44.18\n127.0.0.1`}
            />
          </div>

          <div className="card mb-2" style={{ background: '#111', fontSize: 13.5, lineHeight: 1.8 }}>
            <p className="muted">
              • در صورت فعال بودن، تلاش برای ورود یا دسترسی به APIهای پنل از سایر IPها مسدود می‌شود.
            </p>
            <p className="muted">
              • آدرس‌های <code>127.0.0.1</code> و <code>localhost</code> همواره مجاز در نظر گرفته می‌شوند.
            </p>
          </div>

          <button className="btn btn-gold" disabled={saving}>
            <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
          </button>
        </form>
      )}

      {/* TAB 6: API TOKENS */}
      {activeTab === 'tokens' && (
        <div style={{ maxWidth: 760, textAlign: 'right' }}>
          <div className="card mb-2">
            <h3 style={{ marginBottom: 14, fontSize: 17, color: 'var(--gold)' }}>ایجاد توکن دسترسی API جدید</h3>
            <p className="muted" style={{ fontSize: 13.5, marginBottom: 18 }}>
              با ایجاد توکن API می‌توانید از خارج از سایت (ربات‌ها، نرم‌افزارها یا سرورهای خارجی) با هدر <code>X-API-Key</code> یا <code>Authorization: Bearer api_...</code> به سرویس‌ها دسترسی ادمین داشته باشید.
            </p>

            <form onSubmit={handleCreateToken}>
              <div className="field-row">
                <div className="field">
                  <label>نام توکن *</label>
                  <Input
                    value={newTokenName}
                    onChange={(e) => setNewTokenName(e.target.value)}
                    placeholder="مثلا: ربات تلگرام یا نرم‌افزار حسابداری"
                    required
                  />
                </div>
                <div className="field">
                  <label>توضیحات (اختیاری)</label>
                  <Input
                    value={newTokenDesc}
                    onChange={(e) => setNewTokenDesc(e.target.value)}
                    placeholder="مورد استفاده برای خواندن دوره‌ها"
                  />
                </div>
              </div>
              <button className="btn btn-gold btn-sm">
                <FiPlus /> صدور توکن API
              </button>
            </form>

            {createdToken && (
              <div
                className="card mt-2"
                style={{
                  background: 'rgba(47, 191, 143, 0.08)',
                  borderColor: 'rgba(47, 191, 143, 0.3)',
                }}
              >
                <div className="row-between">
                  <strong style={{ color: 'var(--green)' }}>توکن جدید با موفقیت ایجاد شد:</strong>
                  <button
                    onClick={() => copyToClipboard(createdToken)}
                    className="btn btn-sm btn-outline"
                  >
                    <FiCopy /> {copySuccess || 'کپی توکن'}
                  </button>
                </div>
                <div
                  style={{
                    marginTop: 10,
                    padding: 10,
                    background: 'var(--bg-2)',
                    borderRadius: 8,
                    fontFamily: 'monospace',
                    direction: 'ltr',
                    textAlign: 'left',
                    color: 'var(--gold)',
                    wordBreak: 'break-all',
                    fontSize: 13,
                  }}
                >
                  {createdToken}
                </div>
                <p className="muted mt-1" style={{ fontSize: 12 }}>
                  این توکن را ذخیره کنید؛ پس از بستن صفحه دیگر نمایش داده نخواهد شد.
                </p>
              </div>
            )}
          </div>

          <div className="card">
            <h3 style={{ marginBottom: 16, fontSize: 16 }}>توکن‌های فعال API ({tokens.length})</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>نام</th>
                    <th>پیش‌نمایش کلید</th>
                    <th>آخرین استفاده</th>
                    <th>تاریخ ایجاد</th>
                    <th>عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((t) => (
                    <tr key={t.id}>
                      <td><strong>{t.name}</strong></td>
                      <td dir="ltr" style={{ fontFamily: 'monospace', color: 'var(--gold)', fontSize: 12 }}>
                        {t.token.slice(0, 10)}...{t.token.slice(-6)}
                      </td>
                      <td>{t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleDateString('fa-IR') : 'هرگز'}</td>
                      <td>{new Date(t.createdAt).toLocaleDateString('fa-IR')}</td>
                      <td>
                        <button
                          onClick={() => handleDeleteToken(t.id)}
                          className="btn btn-danger btn-sm"
                          style={{ padding: '4px 10px' }}
                        >
                          <FiTrash2 /> ابطال
                        </button>
                      </td>
                    </tr>
                  ))}
                  {tokens.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)', padding: 30 }}>
                        هنوز توکن API ساخته نشده است.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {/* TAB 7: UPLOAD STORAGE (S3) */}
      {activeTab === 'storage' && (
        <div className="card" style={{ maxWidth: 640, textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 17, color: 'var(--gold)' }}>فضای ذخیره‌سازی فایل‌ها (S3)</h3>

          {!storage ? (
            <p className="muted">در حال دریافت تنظیمات...</p>
          ) : (
            <>
              <p style={{ marginBottom: 14, fontSize: 14 }}>
                وضعیت:{' '}
                <strong style={{ color: storage.enabled ? 'var(--green)' : 'var(--muted)' }}>
                  {storage.enabled ? 'فایل‌های آپلودی در باکت S3 ذخیره می‌شوند' : 'فایل‌های آپلودی روی دیسک سرور ذخیره می‌شوند'}
                </strong>
              </p>

              <div className="table-wrap mb-2">
                <table>
                  <tbody>
                    {[
                      ['آدرس سرور (S3_ENDPOINT)', storage.endpoint],
                      ['باکت (S3_BUCKET)', storage.bucket],
                      ['پوشه داخل باکت (S3_PREFIX)', storage.prefix],
                      ['ریجن (S3_REGION)', storage.region],
                      ['آدرس‌دهی مسیری (S3_FORCE_PATH_STYLE)', storage.forcePathStyle ? 'true' : 'false'],
                      ['کلید دسترسی (S3_ACCESS_KEY)', storage.accessKey],
                      ['کلید مخفی (S3_SECRET_KEY)', storage.hasSecret ? 'تنظیم شده' : ''],
                    ].map(([label, value]) => (
                      <tr key={label}>
                        <td style={{ fontSize: 13 }}>{label}</td>
                        <td dir={isLatin(value) ? 'ltr' : 'rtl'} style={{ ...(isLatin(value) ? { fontFamily: 'monospace' } : {}), fontSize: 12.5, textAlign: 'left' }}>
                          {value || <span className="muted">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <button type="button" className="btn btn-gold" onClick={runStorageTest} disabled={testingStorage || !storage.enabled}>
                <FiRefreshCw /> {testingStorage ? 'در حال آزمایش...' : 'آزمایش اتصال به S3'}
              </button>

              {storageTest && (
                <div className={`alert mt-2 ${storageTest.ok ? 'alert-ok' : 'alert-error'}`} style={{ textAlign: 'right' }}>
                  <strong>{storageTest.ok ? 'اتصال به فضای ذخیره‌سازی سالم است.' : 'آزمایش ناموفق بود.'}</strong>
                  {storageTest.error && <p style={{ marginTop: 6 }}>{storageTest.error}</p>}
                  {storageTest.steps?.length > 0 && (
                    <ul style={{ marginTop: 8, listStyle: 'none', padding: 0, fontSize: 13.5, lineHeight: 2 }}>
                      {storageTest.steps.map((st) => (
                        <li key={st.id} style={{ marginBottom: 6 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            {st.ok ? <FiCheck /> : <FiX />}
                            <span>{st.label}</span>
                            <span className="muted" style={{ fontSize: 12 }} dir="ltr">{st.ms} ms</span>
                            {st.detail && (
                              <span
                                dir={isLatin(st.detail) ? 'ltr' : 'rtl'}
                                style={{ ...(isLatin(st.detail) ? { fontFamily: 'monospace' } : {}), fontSize: 12, opacity: 0.85, marginInlineStart: 'auto' }}
                              >
                                {st.detail}
                              </span>
                            )}
                          </div>
                          {st.hint && <div style={{ fontSize: 13, marginInlineStart: 22 }}>{st.hint}</div>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}

          <div className="card mt-2" style={{ background: '#111', fontSize: 13.5, lineHeight: 1.8 }}>
            <p style={{ color: 'var(--gold)', fontWeight: 700 }}>
              <FiInfo style={{ verticalAlign: -2 }} /> نحوه تنظیم:
            </p>
            <p className="muted mt-1">
              • این مقادیر در فایل <code>.env</code> سرور API (یا Environment در Dokploy) تنظیم می‌شوند و پس از تغییر، سرویس <code>api</code> باید دوباره راه‌اندازی شود.
            </p>
            <p className="muted">
              • آزمایش یک فایل کوچک در باکت می‌نویسد، آن را می‌خواند و سپس حذف می‌کند؛ اگر مرحله‌ای ناموفق باشد، علت آن نمایش داده می‌شود.
            </p>
          </div>
        </div>
      )}
    </>
  )
}
