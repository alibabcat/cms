'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api.js'
import {
  FiShield,
  FiAlertTriangle,
  FiCheckCircle,
  FiRefreshCw,
  FiX,
  FiExternalLink,
  FiGlobe,
  FiWifiOff,
} from 'react-icons/fi'

/**
 * VpnGuardModal:
 * Verifies an Iranian IP before opening Enamad, Zibal, or sending the buyer to
 * the bank gateway, and asks them to turn the VPN off if it finds a foreign one.
 *
 * `initialCheck` is a `/auth/check-vpn` answer the caller already has (checkout
 * only opens this after detecting a VPN). With it the modal opens straight in
 * its red "VPN is on" state instead of a neutral one that only turned red after
 * a second check — which is what left people unsure what was wrong.
 *
 * On phones the card is a bottom sheet that scrolls inside itself, so the
 * buttons can't fall off the bottom of a short screen.
 */
export default function VpnGuardModal({ isOpen, onClose, targetUrl, targetTitle, onSuccess, initialCheck }) {
  const [checking, setChecking] = useState(false)
  const [vpnDetected, setVpnDetected] = useState(false)
  const [ipInfo, setIpInfo] = useState(null)
  const [stillOn, setStillOn] = useState(false)

  // Every opening starts from the caller's knowledge, not from whatever the
  // previous opening ended on.
  useEffect(() => {
    if (!isOpen) return
    setChecking(false)
    setStillOn(false)
    setIpInfo(initialCheck || null)
    setVpnDetected(Boolean(initialCheck?.isVpn))
  }, [isOpen, initialCheck])

  // Esc closes; the page behind must not scroll under the sheet.
  useEffect(() => {
    if (!isOpen) return
    const onKey = (e) => e.key === 'Escape' && onClose?.()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  function proceed() {
    if (onSuccess) {
      onSuccess()
    } else if (targetUrl) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer')
      onClose()
    }
  }

  async function checkIpAndProceed() {
    setChecking(true)
    try {
      const res = await api.get('/auth/check-vpn')
      setIpInfo(res)
      if (res.isVpn) {
        // A second "still on" is the moment people give up — say so plainly.
        setStillOn(vpnDetected)
        setVpnDetected(true)
      } else {
        setVpnDetected(false)
        proceed()
      }
    } catch {
      // The check itself failed; don't trap the buyer behind it.
      proceed()
    } finally {
      setChecking(false)
    }
  }

  const where = ipInfo ? [ipInfo.countryName || 'خارج از کشور', ipInfo.ip].filter(Boolean).join(' — ') : ''
  const destination = targetTitle || 'درگاه پرداخت شاپرک زیبال'

  return (
    <div className="liquid-modal-overlay vpn-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="vpn-modal-title">
      <div onClick={onClose} className="liquid-modal-backdrop" />

      <div className={`liquid-glass-card vpn-modal${vpnDetected ? ' is-error' : ''}`} style={{ direction: 'rtl' }}>
        <div className="liquid-orb liquid-orb-gold" />
        <div className="liquid-orb liquid-orb-cyan" />

        {/* Header */}
        <div className="vpn-modal-head">
          <span className="vpn-modal-badge">{vpnDetected ? <FiAlertTriangle /> : <FiShield />}</span>
          <strong className="vpn-modal-kicker">بررسی اتصال قبل از پرداخت</strong>
          <button type="button" onClick={onClose} className="btn-icon vpn-modal-close" aria-label="بستن">
            <FiX />
          </button>
        </div>

        <div className="vpn-modal-body">
          <div className="vpn-modal-icon">{vpnDetected ? <FiWifiOff /> : <FiGlobe />}</div>

          <h3 id="vpn-modal-title" className="vpn-modal-title">
            {vpnDetected ? 'فیلترشکن (VPN) شما روشن است' : `انتقال امن به ${destination}`}
          </h3>

          {vpnDetected ? (
            <>
              <p className="vpn-modal-text">
                {destination} فقط با <strong>IP ایران</strong> باز می‌شود و با فیلترشکن روشن، پرداخت انجام نمی‌شود.
              </p>
              {where && (
                <div className="vpn-modal-ip">
                  IP فعلی شما: <strong dir="ltr">{where}</strong>
                </div>
              )}
              <ol className="vpn-modal-steps">
                <li>فیلترشکن یا VPN گوشی/کامپیوتر را کامل خاموش کنید.</li>
                <li>دکمه «خاموش کردم، دوباره بررسی کن» را بزنید.</li>
              </ol>
              {stillOn && (
                <div className="alert alert-error vpn-modal-alert" role="alert">
                  <FiAlertTriangle /> هنوز IP خارج از ایران دیده می‌شود. فیلترشکن را دوباره بررسی کنید و چند ثانیه بعد امتحان کنید.
                </div>
              )}
            </>
          ) : (
            <p className="vpn-modal-text">
              طبق ضوابط شاپرک و اینماد، درگاه پرداخت و نماد اعتماد فقط با <strong>IP داخل ایران</strong> در دسترس است.
              اگر فیلترشکن روشن است، پیش از ادامه آن را خاموش کنید.
            </p>
          )}
        </div>

        <div className="vpn-modal-actions">
          <button type="button" onClick={checkIpAndProceed} className="btn btn-gold" disabled={checking}>
            {checking ? (
              <>
                <FiRefreshCw className="spin" /> در حال بررسی اتصال...
              </>
            ) : vpnDetected ? (
              <>
                <FiRefreshCw /> خاموش کردم، دوباره بررسی کن
              </>
            ) : (
              <>
                <FiCheckCircle /> بررسی و ادامه
              </>
            )}
          </button>

          <button type="button" onClick={proceed} className="btn btn-outline btn-sm">
            ادامه بدون بررسی <FiExternalLink />
          </button>
        </div>
      </div>
    </div>
  )
}
