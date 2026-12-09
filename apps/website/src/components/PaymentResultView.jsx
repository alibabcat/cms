'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from '@/components/HoverPrefetchLink.jsx'
import { USER_PANEL_ENTRY } from '@/lib/userPanel.js'
import { useSearchParams } from 'next/navigation'
import { api, toman } from '@/lib/api.js'
import {
  FiCheckCircle,
  FiXCircle,
  FiArrowRight,
  FiUser,
  FiCopy,
  FiCheck,
  FiX,
  FiFileText,
} from 'react-icons/fi'

/**
 * The receipt line worth keeping: Zibal's `refNumber` is what a bank will ask
 * for if a payment is ever disputed, so it is shown on its own, in a dialog
 * that opens by itself once a successful order has loaded, and can be copied
 * in one tap. `trackId` is Zibal's own handle for the attempt and is listed
 * underneath for support to quote.
 */
export default function PaymentResultView() {
  const params = useSearchParams()
  const status = params.get('status')
  const orderId = params.get('orderId')
  const [order, setOrder] = useState(null)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (orderId) api.get(`/orders/${orderId}`).then(setOrder).catch(() => {})
  }, [orderId])

  const ok = status === 'success'
  // A course registration: nothing was paid, so no "payment" wording.
  const registration = Boolean(order?.proformaId) && order.total === 0

  // Open once the order has actually arrived — the transaction number is the
  // whole point of the dialog, so there is nothing to show before then.
  useEffect(() => {
    if (ok && order?.refNumber) setReceiptOpen(true)
  }, [ok, order])

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])

  const copyRef = useCallback(async () => {
    if (!order?.refNumber) return
    try {
      await navigator.clipboard.writeText(String(order.refNumber))
      setCopied(true)
    } catch {
      // Clipboard blocked (insecure origin, or the browser said no). The number
      // is on screen and selectable, so there is nothing to recover from.
    }
  }, [order])

  const paidAt = order?.paidAt ? new Date(order.paidAt) : null

  return (
    <>
      <section className="section">
        <div className="container">
          <div className={`card result-box ${ok ? 'ok' : 'fail'}`}>
            <div className="result-icon">{ok ? <FiCheckCircle /> : <FiXCircle />}</div>
            <h2 style={{ marginBottom: 10 }}>
              {ok ? (registration ? 'ثبت‌نام با موفقیت انجام شد!' : 'پرداخت با موفقیت انجام شد!') : 'پرداخت ناموفق بود'}
            </h2>
            {ok ? (
              <p className="muted">
                {order?.items?.some((i) => i.eventId || i.erpEventId)
                  ? 'ثبت‌نام شما در دورهمی تکمیل شد. آدرس دقیق و جزئیات ورود از طریق پیامک و پنل کاربری برای شما ارسال می‌شود.'
                  : order?.total > 0
                    ? 'پرداخت بیعانه و ثبت‌نام شما در دوره تکمیل شد. همکاران ما در اسرع وقت برای هماهنگی کلاس با شما تماس می‌گیرند.'
                    : 'ثبت‌نام شما در دوره تکمیل شد. همکاران ما در اسرع وقت برای هماهنگی کلاس با شما تماس می‌گیرند.'}
              </p>
            ) : (
              <p className="muted">
                در صورت کسر وجه، مبلغ حداکثر تا ۷۲ ساعت به حساب شما بازمی‌گردد.
              </p>
            )}
            {order && (
              <div className="mt-2" style={{ textAlign: 'start', fontSize: 14 }}>
                <p>شماره سفارش: <strong>{toman(order.id)}</strong></p>
                {order.refNumber && (
                  <p>شماره تراکنش: <strong dir="ltr">{order.refNumber}</strong></p>
                )}
                {order.items?.map((i) => (
                  <p key={i.id} className="muted">{i.eventId || i.erpEventId ? 'دورهمی' : 'دوره'}: {i.title}</p>
                ))}
              </div>
            )}
            <div className="row mt-3" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
              {order?.refNumber && (
                <button type="button" onClick={() => setReceiptOpen(true)} className="btn btn-outline">
                  <FiFileText style={{ verticalAlign: -2 }} /> مشاهده رسید
                </button>
              )}
              <Link href="/" className="btn btn-outline">
                <FiArrowRight style={{ verticalAlign: -2 }} /> بازگشت به خانه
              </Link>
              <a href={USER_PANEL_ENTRY} className="btn btn-gold">
                <FiUser style={{ verticalAlign: -2 }} /> پنل کاربری
              </a>
            </div>
          </div>
        </div>
      </section>

      {receiptOpen && order && (
        <div className="liquid-modal-overlay">
          <div onClick={() => setReceiptOpen(false)} className="liquid-modal-backdrop" />

          <div className="liquid-glass-card" style={{ direction: 'rtl', textAlign: 'start' }}>
            {/* Ambient Liquid Glow Orbs */}
            <div className="liquid-orb liquid-orb-gold" />
            <div className="liquid-orb liquid-orb-cyan" />

            {/* Top Liquid Specular Light Reflection Bar */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: '10%',
                right: '10%',
                height: '1px',
                background:
                  'linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.6), rgba(13, 109, 77, 0.5), transparent)',
                pointerEvents: 'none',
              }}
            />

            <div className="row-between mb-2" style={{ position: 'relative', zIndex: 3 }}>
              <div className="row" style={{ gap: 8 }}>
                <span
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 12,
                    background: ok ? 'rgba(47, 191, 143, 0.14)' : 'rgba(248, 113, 113, 0.14)',
                    border: `1px solid ${ok ? 'rgba(47, 191, 143, 0.45)' : 'rgba(248, 113, 113, 0.45)'}`,
                    color: ok ? 'var(--green)' : 'var(--red)',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 18,
                  }}
                >
                  {ok ? <FiCheckCircle /> : <FiXCircle />}
                </span>
                <strong style={{ fontSize: 16 }}>
                  {ok ? 'رسید پرداخت' : 'اطلاعات تراکنش ناموفق'}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => setReceiptOpen(false)}
                className="btn-icon"
                style={{ width: 34, height: 34, fontSize: 16, borderRadius: 10 }}
                aria-label="بستن"
              >
                <FiX />
              </button>
            </div>

            <div style={{ position: 'relative', zIndex: 3 }}>
              {/* The number itself, given the room it deserves */}
              <div className="liquid-glass-pill" style={{ padding: 16, marginBottom: 16 }}>
                <div className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}>
                  شماره تراکنش {ok ? '(کد رهگیری بانکی)' : '(برای پیگیری)'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <strong
                    dir="ltr"
                    style={{
                      flex: 1,
                      fontSize: 20,
                      fontWeight: 900,
                      letterSpacing: 0.5,
                      color: 'var(--green)',
                      wordBreak: 'break-all',
                      textAlign: 'start',
                    }}
                  >
                    {order.refNumber}
                  </strong>
                  <button
                    type="button"
                    onClick={copyRef}
                    className="btn btn-outline btn-sm"
                    style={{ flexShrink: 0 }}
                  >
                    {copied ? (
                      <>
                        <FiCheck style={{ color: 'var(--green)' }} /> کپی شد
                      </>
                    ) : (
                      <>
                        <FiCopy /> کپی
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div style={{ fontSize: 13.5, display: 'grid', gap: 10 }}>
                <div className="row-between">
                  <span className="muted">شماره سفارش:</span>
                  <strong>{toman(order.id)}</strong>
                </div>
                {order.trackId && (
                  <div className="row-between">
                    <span className="muted">شناسه پیگیری زیبال:</span>
                    <strong dir="ltr">{order.trackId}</strong>
                  </div>
                )}
                <div className="row-between">
                  <span className="muted">{ok ? 'مبلغ پرداخت‌شده:' : 'مبلغ سفارش:'}</span>
                  <strong style={{ color: 'var(--green)' }}>{toman(order.total)} تومان</strong>
                </div>
                {order.cardNumber && (
                  <div className="row-between">
                    <span className="muted">کارت پرداخت:</span>
                    <strong dir="ltr">{order.cardNumber}</strong>
                  </div>
                )}
                {paidAt && (
                  <div className="row-between">
                    <span className="muted">تاریخ پرداخت:</span>
                    <strong>{paidAt.toLocaleString('fa-IR')}</strong>
                  </div>
                )}
                {order.items?.length > 0 && (
                  <div
                    style={{ borderTop: '1px dashed var(--border)', paddingTop: 10, marginTop: 2 }}
                  >
                    <div className="muted" style={{ fontSize: 12.5, marginBottom: 6 }}>اقلام خریداری‌شده</div>
                    {order.items.map((i) => (
                      <div key={i.id} className="row-between" style={{ marginTop: 4 }}>
                        <span>{i.title}</span>
                        <span className="muted">{toman(i.price)} تومان</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <p className="muted" style={{ fontSize: 12, marginTop: 16, lineHeight: 1.9 }}>
                {ok
                  ? 'این شماره را نگه دارید؛ در صورت هرگونه پیگیری مالی، بانک و پشتیبانی با همین شماره تراکنش را بررسی می‌کنند.'
                  : 'این تراکنش تایید نشد. اگر مبلغی از حساب شما کسر شده، حداکثر تا ۷۲ ساعت بازمی‌گردد؛ برای پیگیری همین شماره تراکنش را به پشتیبانی اعلام کنید.'}
              </p>

              <button
                type="button"
                onClick={() => setReceiptOpen(false)}
                className="btn btn-gold"
                style={{ width: '100%', marginTop: 14, justifyContent: 'center' }}
              >
                متوجه شدم
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
