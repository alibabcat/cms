import { toman } from '@/lib/api.js'
import { formatEventDate, formatEventTimeRange, NEWCOMERS_NOTICE } from '@/lib/events.js'
import EventRegisterButton, { SeatsLeft } from '@/components/EventRegisterButton.jsx'
import {
  FiCalendar,
  FiClock,
  FiMapPin,
  FiUsers,
  FiCheck,
  FiCheckCircle,
  FiCoffee,
  FiHelpCircle,
  FiInfo,
  FiMessageCircle,
  FiShield,
  FiHeart,
  FiCompass,
  FiMic,
} from 'react-icons/fi'
import Image from 'next/image'

const GOAL_ICONS = [FiMic, FiUsers, FiCoffee, FiCompass]

/**
 * A gathering's page. A Server Component like the rest of the public site —
 * the only live parts are the register button and the seat count, which are
 * client islands (EventRegisterButton) because seats change after the build.
 */
export default function EventDetailView({ event }) {
  const { details } = event
  const date = formatEventDate(event.startsAt)
  const time = formatEventTimeRange(event)
  const price = event.price > 0 ? `${toman(event.price)} تومان` : 'رایگان'

  return (
    <>
      <section className="course-detail-hero">
        <div className="container">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="badge badge-gold">دورهمی کیاوش</span>
            <span className="badge badge-green">رویداد حضوری</span>
            <SeatsLeft event={event} />
          </div>

          <h1 style={{ fontSize: 'clamp(22px, 3.5vw, 32px)', fontWeight: 900, marginTop: 14, lineHeight: 1.5 }}>
            {event.title}
          </h1>

          <p className="muted" style={{ fontSize: 15, maxWidth: 840, marginTop: 10, lineHeight: 1.9 }}>
            {event.tagline || event.excerpt}
          </p>

          {event.newcomersOnly && (
            <div className="newcomers-notice">
              <FiInfo /> {NEWCOMERS_NOTICE}
            </div>
          )}

          <div className="course-quick-stats">
            {date && (
              <span className="course-stat-pill">
                <FiCalendar style={{ color: 'var(--green)' }} /> <strong>{date}</strong>
              </span>
            )}
            {time && (
              <span className="course-stat-pill">
                <FiClock style={{ color: 'var(--green)' }} /> {event.timeLabel ? '' : 'ساعت '}<strong>{time}</strong>
              </span>
            )}
            {event.city && (
              <span className="course-stat-pill">
                <FiMapPin style={{ color: 'var(--green)' }} /> <strong>{event.city}</strong>
              </span>
            )}
            <span className="course-stat-pill">
              <FiUsers style={{ color: 'var(--green)' }} /> <strong>ظرفیت محدود</strong>
            </span>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 32 }}>
        <div className="container">
          <div className="course-layout">
            <div className="course-main">
              <div className="course-section-card">
                <h3 className="course-section-title">
                  <FiHeart /> دورهمی کیاوش چیست؟
                </h3>
                <div className="content" style={{ lineHeight: 2, fontSize: 14.5 }}>
                  {/* An ERP gathering's intro comes as plain-text paragraphs; events.json's as description + HTML content. */}
                  {(event.paragraphs?.length ? event.paragraphs : [event.description || event.excerpt]).map((text, i) => <p key={i}>{text}</p>)}
                  {event.content && <div dangerouslySetInnerHTML={{ __html: event.content }} />}
                </div>
              </div>

              {details.goals.length > 0 && (
                <div className="course-section-card">
                  <h3 className="course-section-title">
                    <FiCompass /> اهداف دورهمی
                  </h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
                    {details.goals.map((g, idx) => {
                      const Icon = GOAL_ICONS[idx % GOAL_ICONS.length]
                      return (
                        <div key={g.title} className="curriculum-chapter" style={{ padding: '14px 16px', margin: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15 }}>
                            <Icon style={{ color: 'var(--green)', flexShrink: 0 }} /> {g.title}
                          </div>
                          <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.9, marginTop: 6 }}>{g.text}</p>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {details.program.length > 0 && (
                <div className="course-section-card">
                  <h3 className="course-section-title">
                    <FiMessageCircle /> در دورهمی چه می‌گذرد؟
                  </h3>
                  <div>
                    {details.program.map((p, idx) => (
                      <div key={p.title} className="curriculum-chapter" style={{ padding: '14px 18px', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                        <span className="curriculum-index">{(idx + 1).toLocaleString('fa-IR')}</span>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: 14.5 }}>{p.title}</div>
                          <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.8, marginTop: 2 }}>{p.text}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>
                    جزئیات دقیق برنامه و زمان‌بندی، پیش از برگزاری برای شرکت‌کنندگان ارسال می‌شود.
                  </p>
                </div>
              )}

              {details.audience.length > 0 && (
                <div className="course-section-card">
                  <h3 className="course-section-title">
                    <FiUsers /> این دورهمی برای چه کسانی است؟
                  </h3>
                  <ul className="checklist" style={{ fontSize: 13.5, lineHeight: 1.9 }}>
                    {details.audience.map((item) => (
                      <li key={item}><FiCheck className="li-icon" /> {item}</li>
                    ))}
                  </ul>
                  {details.audienceNote && (
                    <div className="alert" style={{ marginTop: 14, marginBottom: 0, fontSize: 13.5, display: 'flex', gap: 8, border: '1px solid var(--green)' }}>
                      <FiInfo style={{ flexShrink: 0, marginTop: 4, color: 'var(--green)' }} />
                      <span>{details.audienceNote}</span>
                    </div>
                  )}
                </div>
              )}

              {details.comparison.length > 0 && (
                <div className="course-section-card">
                  <h3 className="course-section-title">
                    <FiInfo /> دورهمی با کلاس آموزشی چه فرقی دارد؟
                  </h3>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>کلاس آموزشی</th>
                          <th style={{ color: 'var(--green)' }}>دورهمی کیاوش</th>
                        </tr>
                      </thead>
                      <tbody>
                        {details.comparison.map((row) => (
                          <tr key={row.gathering}>
                            <td className="muted">{row.class}</td>
                            <td>{row.gathering}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {(details.value || details.disclaimer) && (
                <div className="course-section-card">
                  <h3 className="course-section-title">
                    <FiCheckCircle /> ارزش این تجربه
                  </h3>
                  {details.value && <p style={{ fontSize: 14.5, lineHeight: 2 }}>{details.value}</p>}
                  {details.disclaimer && (
                    <div className="alert" style={{ marginTop: 14, marginBottom: 0, fontSize: 13, display: 'flex', gap: 8, border: '1px solid var(--border)' }}>
                      <FiInfo style={{ flexShrink: 0, marginTop: 4, color: 'var(--green)' }} />
                      <span>{details.disclaimer}</span>
                    </div>
                  )}
                </div>
              )}

              {details.faqs.length > 0 && (
                <div className="course-section-card">
                  <h3 className="course-section-title">
                    <FiHelpCircle /> سوالات متداول
                  </h3>
                  {details.faqs.map((faq) => (
                    <details key={faq.q} className="curriculum-chapter">
                      <summary className="curriculum-header" style={{ cursor: 'pointer' }}>{faq.q}</summary>
                      <div className="curriculum-body is-open" style={{ color: 'var(--muted)' }}>{faq.a}</div>
                    </details>
                  ))}
                </div>
              )}
            </div>

            <aside className="course-aside">
            <div className="course-aside-card">
              <div
                style={{
                  height: 190,
                  borderRadius: 14,
                  overflow: 'hidden',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  marginBottom: 18,
                  position: 'relative',
                }}
              >
                {event.image ? (
                  <Image src={event.image} unoptimized={String(event.image).startsWith('http')} alt={event.title} fill sizes="(max-width: 960px) 100vw, 400px" style={{ objectFit: 'cover' }} />
                ) : null}
              </div>

              <div className="row-between" style={{ alignItems: 'flex-end', marginBottom: 16 }}>
                <div className="price" style={{ fontSize: 24, fontWeight: 900, color: 'var(--green)' }}>{price}</div>
                <SeatsLeft event={event} />
              </div>

              <ul className="checklist" style={{ fontSize: 13.5, marginBottom: 20 }}>
                {date && (
                  <li><FiCalendar className="li-icon" /> تاریخ: <strong>{date}</strong></li>
                )}
                {time && (
                  <li><FiClock className="li-icon" /> زمان: <strong>{time}</strong></li>
                )}
                {event.city && (
                  <li><FiMapPin className="li-icon" /> مکان: <strong>{event.city}</strong></li>
                )}
              </ul>
              {event.newcomersOnly && (
                <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--green)', marginTop: -8, marginBottom: 18 }}>
                  {NEWCOMERS_NOTICE}
                </p>
              )}

              <EventRegisterButton
                event={event}
                label="ثبت‌نام و پرداخت آنلاین"
                style={{ width: '100%', justifyContent: 'center', padding: '14px 20px', fontSize: 15, fontWeight: 900 }}
              />

              <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border)', textAlign: 'center' }}>
                <p className="muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <FiShield style={{ color: 'var(--green)' }} />
                  پرداخت مستقیم شاپرکی از درگاه رسمی زیبال
                </p>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 8 }}>
                  <img src="/uploads/zibal.svg" alt="زیبال" style={{ height: 16, background: '#fff', borderRadius: 4, padding: '2px 4px' }} />
                  <img src="/uploads/enamad.svg" alt="اینماد" style={{ height: 16, background: '#fff', borderRadius: 4, padding: '2px 4px' }} />
                </div>
              </div>
            </div>
            </aside>
          </div>
        </div>
      </section>

      <div className="mobile-sticky-cta">
        <div>
          <span style={{ fontSize: 11, color: 'var(--muted)', display: 'block' }}>هزینه شرکت در دورهمی:</span>
          <strong style={{ fontSize: 16, color: 'var(--green)', fontWeight: 900 }}>{price}</strong>
        </div>
        <EventRegisterButton
          event={event}
          label="ثبت‌نام"
          className="btn btn-gold btn-sm"
          style={{ padding: '10px 18px', fontWeight: 800 }}
        />
      </div>
    </>
  )
}
