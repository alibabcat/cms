'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { needsConsent, consentChoice, setConsent, CONSENT_EVENT } from '@/lib/consent.js'
import { captureAttribution } from '@/lib/attribution.js'
import { UNTRACKED } from '@/lib/ga.js'

/**
 * Asks a visitor in the EU, the EEA, the UK or Switzerland (lib/consent.js) before
 * Google Analytics and the site's own analytics run; everyone else never sees it.
 * Shown until they choose, and again after the footer's «تنظیمات کوکی». Rendered
 * only after mount, so the prerendered HTML is the same for every visitor.
 */
export default function ConsentBanner() {
  const pathname = usePathname() || ''
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const sync = () => setOpen(needsConsent() && consentChoice() === null)
    sync()
    addEventListener(CONSENT_EVENT, sync)
    return () => removeEventListener(CONSENT_EVENT, sync)
  }, [])

  if (!open || UNTRACKED.test(pathname)) return null

  function choose(choice) {
    setConsent(choice)
    // The campaign of this visit, not stored while they had not chosen.
    if (choice === 'granted') captureAttribution()
  }

  return (
    <div className="consent-banner" role="dialog" aria-live="polite" aria-label="رضایت برای کوکی‌ها">
      <p className="consent-banner-text">
        ما برای اندازه‌گیری بازدید سایت از Google Analytics و آمار داخلی خودمان استفاده می‌کنیم و برای آن یک شناسه
        در مرورگر شما ذخیره می‌شود. اگر بپذیرید، این آمار روشن می‌شود؛ اگر نپذیرید، سایت بدون آن کار می‌کند.
        <span dir="ltr" lang="en" className="consent-banner-en">
          We use Google Analytics and our own analytics, which store an identifier in your browser. Accept to turn them on; the site works without them.
        </span>
      </p>
      <div className="consent-banner-actions">
        <button type="button" className="btn btn-gold btn-sm" onClick={() => choose('granted')}>
          قبول · Accept
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => choose('denied')}>
          رد · Decline
        </button>
      </div>
    </div>
  )
}

/** The footer's link to answer again; shown only to a visitor who is asked. */
export function ConsentSettingsLink() {
  const [shown, setShown] = useState(false)
  useEffect(() => setShown(needsConsent()), [])
  if (!shown) return null
  return (
    <button type="button" className="consent-settings-link" onClick={() => setConsent(null)}>
      تنظیمات کوکی · Cookie settings
    </button>
  )
}
