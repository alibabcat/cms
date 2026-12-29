'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api.js'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { FiX, FiSearch, FiLink, FiUserPlus } from 'react-icons/fi'

/**
 * Link one local user to a KiaWosch SSO account — the CMS counterpart of the
 * LiveKit dashboard's "add to SSO". The search starts from the user's phone and
 * lists who the SSO already knows; pick one to link, or let the server link by
 * phone and create the SSO account when there is none.
 */
export default function SsoLinkModal({ user, onClose, onLinked }) {
  const [q, setQ] = useState(user.phone || user.name || '')
  const [accounts, setAccounts] = useState(null)
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  // Debounced: the SSO is asked once typing pauses, not on every key.
  useEffect(() => {
    const term = q.trim()
    if (term.length < 3) {
      setAccounts(null)
      return
    }
    let live = true
    setSearching(true)
    const t = setTimeout(() => {
      api
        .get(`/users/admin/sso-search?q=${encodeURIComponent(term)}`)
        .then((res) => live && setAccounts(res.accounts))
        .catch((e) => live && setError(e.message))
        .finally(() => live && setSearching(false))
    }, 350)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q])

  async function link(sub) {
    setError('')
    setBusy(sub || 'auto')
    try {
      const res = await api.post(`/users/admin/${user.id}/sso-link`, sub ? { sub } : {})
      onLinked(res.ssoId, res.outcome)
    } catch (e) {
      setError(e.message)
      setBusy('')
    }
  }

  return (
    <div className="liquid-modal-overlay">
      <div onClick={onClose} className="liquid-modal-backdrop" />
      <div className="liquid-glass-card" style={{ direction: 'rtl', textAlign: 'start', maxWidth: 560 }}>
        <div className="row-between mb-2" style={{ position: 'relative', zIndex: 3 }}>
          <strong style={{ fontSize: 16 }}>افزودن به SSO — {user.name || `کاربر #${user.id}`}</strong>
          <button type="button" onClick={onClose} className="btn-icon" style={{ width: 34, height: 34, fontSize: 16, borderRadius: 10 }} aria-label="بستن">
            <FiX />
          </button>
        </div>

        <div style={{ position: 'relative', zIndex: 3, fontSize: 13.5, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
          <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.9, margin: 0 }}>
            اگر این شخص در SSO حساب دارد، آن را انتخاب کنید. در غیر این صورت «اتصال خودکار» حساب هم‌شماره را
            پیدا می‌کند و اگر نبود، با نام و شماره موبایل همین کاربر حساب جدید می‌سازد.
          </p>

          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <FiSearch className="muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="نام، موبایل یا کد ملی در SSO" />
          </div>

          <ScrollArea style={{ maxHeight: 280 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8, paddingInlineEnd: 12 }}>
              {searching && <div className="muted" style={{ fontSize: 12.5 }}>در حال جستجو در SSO...</div>}
              {!searching && accounts && accounts.length === 0 && (
                <div className="muted" style={{ fontSize: 12.5 }}>کسی با این مشخصات در SSO نیست.</div>
              )}
              {!searching &&
                accounts?.map((a) => {
                  const takenByOther = a.linkedTo && a.linkedTo.id !== user.id
                  return (
                    <div key={a.sub} className="card" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong>{a.name}</strong>
                        <div className="muted" style={{ fontSize: 12, overflowWrap: 'anywhere' }} dir="ltr">
                          {[a.phone, a.nationalId, a.email].filter(Boolean).join(' · ') || '—'}
                        </div>
                        {takenByOther && (
                          <div style={{ fontSize: 11.5, color: 'var(--gold)' }}>
                            متصل به کاربر «{a.linkedTo.name}» (#{a.linkedTo.id})
                          </div>
                        )}
                      </div>
                      <button type="button" className="btn btn-outline btn-sm" disabled={Boolean(busy) || takenByOther} onClick={() => link(a.sub)}>
                        <FiLink /> {busy === a.sub ? '...' : 'اتصال'}
                      </button>
                    </div>
                  )
                })}
            </div>
          </ScrollArea>

          {error && <div className="alert alert-error" style={{ margin: 0 }}>{error}</div>}

          <button type="button" className="btn btn-gold btn-sm" style={{ justifyContent: 'center' }} disabled={Boolean(busy)} onClick={() => link()}>
            <FiUserPlus /> {busy === 'auto' ? 'در حال اتصال...' : 'اتصال خودکار (یافتن با موبایل یا ساخت حساب)'}
          </button>
        </div>
      </div>
    </div>
  )
}
