'use client'

import { useEffect, useState } from 'react'
import { trackOnce } from '@/lib/track.js'
import { toman, depositWords } from '@/lib/api.js'
import CoursePackage from '@/components/CoursePackage.jsx'
import ConsultButton from '@/components/ConsultButton.jsx'
import InstructorPicker, { OPEN_TEACHER_EVENT } from '@/components/instructors/InstructorPicker.jsx'
import VideoPlayer from '@/components/VideoPlayer.jsx'
import { formatDuration } from '@/components/instructors/labels.js'
import TeacherPhoto from '@/components/instructors/TeacherPhoto.jsx'
import { restingImage } from '@/components/instructors/restingImage.js'
import GlowImage from '@/components/GlowImage.jsx'
import { isFull, unavailableLabel } from '@/components/instructors/SeatMeter.jsx'
import '@/components/instructors/instructors.css'
import Link from 'next/link'
import {
  FiGift,
  FiAward,
  FiClock,
  FiCheck,
  FiCheckCircle,
  FiBookOpen,
  FiShield,
  FiUser,
  FiUsers,
  FiStar,
  FiCalendar,
  FiChevronDown,
  FiChevronUp,
  FiPlayCircle,
  FiHelpCircle,
  FiFileText,
  FiTarget,
  FiTrendingUp,
  FiLock,
  FiZap,
  FiVideo,
  FiClipboard,
  FiArrowLeft,
} from 'react-icons/fi'
import Image from 'next/image'

/** At most this many student videos on the course page; the rest are on each teacher's profile. */
const COURSE_VIDEOS_MAX = 6

/**
 * One of the course's people as a small card: a teacher opens the picker's carousel at
 * them; a mentor (never a choice) links to their profile.
 */
function TeacherMini({ person, course }) {
  const full = person.type !== 'MENTOR' && isFull(person)
  const inner = (
    <>
      <span className="ip-mini-img">
        <GlowImage as="span" variant="waves" frameClassName="ip-card-glow">
          {restingImage(person) ? <TeacherPhoto teacher={person} loading="lazy" /> : <FiUser />}
        </GlowImage>
        {full && <span className="ip-card-full" aria-hidden="true">{person.seats.full ? 'تکمیل' : 'ثبت‌نام بسته'}</span>}
      </span>
      <span className="ip-mini-name">{person.name}</span>
      {person.title && <span className="ip-mini-title">{person.title}</span>}
    </>
  )
  if (person.type === 'MENTOR') {
    return (
      <Link href={`/instructors/${person.slug}?course=${encodeURIComponent(course.slug)}`} className="ip-mini is-mentor">
        <span className="ip-mini-role"><FiShield /> مدرس ناظر</span>
        {inner}
      </Link>
    )
  }
  return (
    <button
      type="button"
      className={`ip-mini${full ? ' is-full' : ''}`}
      aria-haspopup="dialog"
      aria-label={`${person.name}${person.title ? `، ${person.title}` : ''}${full ? ` — ${unavailableLabel(person)}` : ''}`}
      onClick={() => window.dispatchEvent(new CustomEvent(OPEN_TEACHER_EVENT, { detail: person.slug }))}
    >
      {inner}
    </button>
  )
}

export default function CourseDetailView({ course, teachers = [], mentors = [], studentVideos = [], pickerSettings }) {
  // The top of the «الان وقتشه» funnel (BI-01), on courses that have teachers to choose.
  const hasTeachers = teachers.length > 0
  useEffect(() => {
    if (hasTeachers) trackOnce(`course:${course.id}`, 'course_view', { courseId: String(course.id) })
  }, [hasTeachers, course.id])

  const [openChapter, setOpenChapter] = useState(0) // Default open first chapter
  const [openFaq, setOpenFaq] = useState(null)

  const { details } = course

  return (
    <>
      {/* 1. Rich Course Hero Section */}
      <section id="course-info" className="course-detail-hero">
        <div className="container">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="badge badge-gold">{course.level || 'سطح تخصصی'}</span>
            {course.soldOut ? (
              <span className="badge badge-fail" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <FiLock /> {course.closedLabel}
              </span>
            ) : (
              <span className="badge badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <FiZap /> ظرفیت محدود
              </span>
            )}
            <span style={{ fontSize: 13, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <FiStar style={{ color: 'var(--gold)' }} fill="var(--gold)" size={14} />
              <strong style={{ color: 'var(--text)' }}>{details.rating}</strong> ({details.reviewsCount} نظر دانشجو)
            </span>
          </div>

          <h1 style={{ fontSize: 'clamp(22px, 3.5vw, 32px)', fontWeight: 900, marginTop: 14, lineHeight: 1.5 }}>
            {course.title}
          </h1>

          <p className="muted" style={{ fontSize: 15, maxWidth: 840, marginTop: 10, lineHeight: 1.9 }}>
            {details.tagline}
          </p>

          {/* Quick Specifications Pills */}
          <div className="course-quick-stats">
            <span className="course-stat-pill">
              <FiClock style={{ color: 'var(--green)' }} />
              مدت: <strong>{course.duration || '۳۶ ساعت'}</strong>
            </span>
            <span className="course-stat-pill">
              <FiUsers style={{ color: 'var(--green)' }} />
              شرکت‌کنندگان: <strong>{details.studentsCount}</strong>
            </span>
            {details.certificate && (
              <span className="course-stat-pill">
                <FiAward style={{ color: 'var(--green)' }} />
                <strong>{details.certificate}</strong>
              </span>
            )}
            {details.accessType && (
              <span className="course-stat-pill">
                <FiCheckCircle style={{ color: 'var(--green)' }} />
                <strong>{details.accessType}</strong>
              </span>
            )}
          </div>

          {/* Wireframe 01: the course's introduction ends with the invitation to choose a teacher. */}
          {hasTeachers && !course.soldOut && (
            <a href="#instructors" className="btn btn-gold btn-matte" style={{ marginTop: 18 }}>
              مدرس خودت رو انتخاب کن <FiArrowLeft />
            </a>
          )}
        </div>
      </section>

      {/* 2. Main Responsive Content Grid */}
      <section className="section" style={{ paddingTop: 32 }}>
        <div className="container">
          <div className="course-layout">
            
            {/* MAIN CONTENT COLUMN */}
            <div className="course-main">
              
              {/* Box A: About & Description */}
              {details.package && (
                <div className="course-section-card">
                  <h3 className="course-section-title">
                    <FiGift /> آنچه در این دوره دریافت می‌کنید
                  </h3>
                  <CoursePackage pkg={details.package} />
                </div>
              )}

              {/* «مدرسین دوره»: the supervising mentor(s), then the teachers to choose from.
                  A course's teachers are only its «مدرسین» in the ERP: with none, no box. */}
              {(mentors.length > 0 || teachers.length > 0) && (
                <div className="course-section-card" id="course-teachers">
                  <div className="row-between" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 12, marginBottom: 6, gap: 10, flexWrap: 'wrap' }}>
                    <h3 className="course-section-title" style={{ borderBottom: 'none', paddingBottom: 0, margin: 0 }}>
                      <FiUsers /> مدرسین دوره
                    </h3>
                    {hasTeachers && !course.soldOut && (
                      <a href="#instructors" className="btn btn-outline btn-sm">
                        مدرس خودت رو انتخاب کن <FiArrowLeft />
                      </a>
                    )}
                  </div>
                  {hasTeachers && (
                    <p className="muted" style={{ fontSize: 13, lineHeight: 1.9, marginTop: 8 }}>
                      {mentors.length > 0 ? 'همه‌ی کلاس‌ها زیر نظر مدرس ناظر برگزار می‌شوند؛ ' : ''}برای دیدن پروفایل، ویدئوی معرفی و ظرفیت هر مدرس روی کارتش بزنید.
                    </p>
                  )}
                  <ul className="ip-minis">
                    {[...mentors, ...teachers].map((t) => (
                      <li key={t.slug}><TeacherMini person={t} course={course} /></li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="course-section-card">
                <h3 className="course-section-title">
                  <FiBookOpen /> معرفی و اهداف آموزشی دوره
                </h3>
                {/* Plain text from the ERP, one <p> per paragraph: never HTML. */}
                <div style={{ lineHeight: 2, fontSize: 14.5, color: 'var(--text)', display: 'grid', gap: 12 }}>
                  {(course.intro.length ? course.intro : [course.description || course.excerpt]).filter(Boolean).map((text, idx) => (
                    <p key={idx} style={{ whiteSpace: 'pre-line' }}>{text}</p>
                  ))}
                </div>
              </div>

              {/* Box B: Learning Outcomes (دستاوردهای کلیدی) */}
              {details.outcomes.length > 0 && (
                <div className="course-section-card">
                  <h3 className="course-section-title">
                    <FiTarget /> دستاوردهای شما در پایان این دوره
                  </h3>
                  <ul className="course-outcomes">
                    {details.outcomes.map((item, idx) => (
                      <li key={idx}>
                        <FiCheckCircle />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Box C: Interactive Detailed Curriculum Accordion */}
              <div className="course-section-card">
                <div className="row-between" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 12, marginBottom: 18 }}>
                  <h3 className="course-section-title" style={{ borderBottom: 'none', paddingBottom: 0, margin: 0 }}>
                    <FiFileText /> سرفصل‌ها و مباحث جلسات
                  </h3>
                  <span className="muted" style={{ fontSize: 13 }}>
                    {details.chapters.length} فصل جامع
                  </span>
                </div>

                <div>
                  {details.chapters.map((ch, idx) => {
                    const isOpen = openChapter === idx
                    return (
                      <div key={idx} className="curriculum-chapter">
                        <div
                          className="curriculum-header"
                          onClick={() => setOpenChapter(isOpen ? null : idx)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
                            <span className={`curriculum-index${isOpen ? ' is-open' : ''}`}>
                              {idx + 1}
                            </span>
                            <span style={{ color: isOpen ? 'var(--green)' : 'var(--text)' }}>
                              {ch.title}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <span className="muted" style={{ fontSize: 12 }}>{ch.duration}</span>
                            {isOpen ? <FiChevronUp /> : <FiChevronDown />}
                          </div>
                        </div>

                        <div className={`curriculum-body${isOpen ? ' is-open' : ''}`}>
                          {isOpen && (
                            <>
                            {ch.description && (
                              <p style={{ marginBottom: 14, fontSize: 13.5, lineHeight: 1.9, color: 'var(--muted)' }}>
                                {ch.description}
                              </p>
                            )}
                            {ch.topics.map((t, tIdx) => (
                              <div key={tIdx} className="curriculum-topic">
                                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <FiPlayCircle size={14} style={{ color: 'var(--green)' }} />
                                  {t}
                                </span>
                                <span style={{ fontSize: 11, color: 'var(--green)', display: 'flex', alignItems: 'center', gap: 4 }}>
                                  <FiCheck size={11} />
                                  تخصصی
                                </span>
                              </div>
                            ))}
                            </>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Box D: Target Audience & Prerequisites */}
              {(details.targetAudience.length > 0 || details.prerequisites.length > 0) && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 18 }}>
                {details.targetAudience.length > 0 && (
                <div className="course-section-card">
                  <h4 style={{ fontSize: 16, fontWeight: 800, marginBottom: 14, color: 'var(--green)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <FiUsers /> مخاطبان دوره
                  </h4>
                  <ul className="checklist" style={{ fontSize: 13.5, lineHeight: 1.9 }}>
                    {details.targetAudience.map((item, idx) => (
                      <li key={idx}><FiCheck className="li-icon" /> {item}</li>
                    ))}
                  </ul>
                </div>
                )}

                {details.prerequisites.length > 0 && (
                <div className="course-section-card">
                  <h4 style={{ fontSize: 16, fontWeight: 800, marginBottom: 14, color: 'var(--green)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <FiCheckCircle /> پیش‌نیازهای دوره
                  </h4>
                  <ul className="checklist" style={{ fontSize: 13.5, lineHeight: 1.9 }}>
                    {details.prerequisites.map((item, idx) => (
                      <li key={idx}><FiCheck className="li-icon" /> {item}</li>
                    ))}
                  </ul>
                </div>
                )}
              </div>
              )}

              {/* Student experience (wireframe 01): videos from this course's teachers' students. */}
              {studentVideos.length > 0 && (
                <div className="course-section-card">
                  <h3 className="course-section-title">
                    <FiVideo /> تجربه دانشجویان
                  </h3>
                  <div className="pf-videos">
                    {studentVideos.slice(0, COURSE_VIDEOS_MAX).map((v) => (
                      <article key={v.id} className="pf-video-card">
                        <VideoPlayer
                          src={v.videoUrl}
                          sources={v.sources}
                          poster={v.coverUrl}
                          title={v.title || 'تجربه دانشجو'}
                          track={{ videoId: `student:${v.id}`, instructor: v.teacher.slug, courseId: String(course.id) }}
                        />
                        <div className="pf-video-body">
                          <h4 style={{ fontSize: 14.5, fontWeight: 800, lineHeight: 1.8 }}>{v.title || 'تجربه دانشجو'}</h4>
                          <p className="pf-video-meta">
                            {[v.student?.name || 'دانشجوی دوره', v.student?.courseLabel].filter(Boolean).join(' · ')}
                            {v.durationSec ? <span className="pf-duration">{formatDuration(v.durationSec)}</span> : null}
                          </p>
                          <p className="pf-video-meta">
                            کلاس <Link href={`/instructors/${v.teacher.slug}?course=${encodeURIComponent(course.slug)}`}>{v.teacher.name}</Link>
                          </p>
                          {v.financialClaim && v.riskNote && <p className="pf-risk">{v.riskNote}</p>}
                        </div>
                      </article>
                    ))}
                  </div>
                  <p className="pf-disclaimer">
                    نتایج هر دانشجو به شرایط و عملکرد خود او بستگی دارد و معامله در بازارهای مالی همراه با ریسک است؛ این تجربه‌ها تضمین سود نیستند.
                  </p>
                </div>
              )}

              {/* Box F: FAQ Accordion */}
              {details.faqs.length > 0 && (
              <div className="course-section-card">
                <h3 className="course-section-title">
                  <FiHelpCircle /> سوالات متداول دوره
                </h3>
                <div>
                  {details.faqs.map((faq, idx) => {
                    const isOpen = openFaq === idx
                    return (
                      <div key={idx} className="curriculum-chapter">
                        <div
                          className="curriculum-header"
                          role="button"
                          tabIndex={0}
                          aria-expanded={isOpen}
                          onClick={() => setOpenFaq(isOpen ? null : idx)}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenFaq(isOpen ? null : idx) } }}
                          style={{ cursor: 'pointer' }}
                        >
                          <span style={{ color: isOpen ? 'var(--green)' : 'var(--text)' }}>
                            {faq.q}
                          </span>
                          {isOpen ? <FiChevronUp /> : <FiChevronDown />}
                        </div>
                        <div className={`curriculum-body${isOpen ? ' is-open' : ''}`} style={{ color: 'var(--muted)' }}>
                          {isOpen && faq.a}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
              )}

              {/* The site's existing entry assessment (wireframe 01: «ارزیابی ورودی فعلی»). */}
              <div className="course-section-card">
                <h3 className="course-section-title">
                  <FiClipboard /> ارزیابی ورودی
                </h3>
                <p style={{ fontSize: 14, lineHeight: 1.9, color: 'var(--muted)' }}>
                  پیش از ثبت‌نام، با پاسخ به چند سؤال کوتاه سطح دانش، هدف و آمادگی خود را بسنجید تا مسیر مناسب شما روشن‌تر شود.
                </p>
                <Link href="/questionnaire" className="btn btn-outline" style={{ marginTop: 12 }}>
                  شروع ارزیابی ورودی <FiArrowLeft />
                </Link>
              </div>

            </div>

            {/* ASIDE: the sticky purchase card, and the course's «مدرسین» under it */}
            <div className="course-aside">
            <aside className="course-aside-card">
              {/* Course Thumbnail Image */}
              <div
                style={{
                  height: 190,
                  borderRadius: 14,
                  overflow: 'hidden',
                  background: 'linear-gradient(135deg, color-mix(in srgb, var(--emerald-light) 18%, var(--card)), color-mix(in srgb, var(--emerald-dark) 18%, var(--card)))',
                  border: '1px solid var(--border)',
                  display: 'grid',
                  placeItems: 'center',
                  marginBottom: 18,
                  position: 'relative',
                }}
              >
                {course.image ? (
                  <Image
                    src={course.image}
                    unoptimized={String(course.image).startsWith('http')}
                    alt={course.title}
                    fill
                    sizes="(max-width: 960px) 100vw, 400px"
                    style={{ objectFit: 'cover' }}
                  />
                ) : (
                  <FiBookOpen size={44} style={{ color: 'var(--green)' }} />
                )}
                <span
                  style={{
                    position: 'absolute',
                    top: 10,
                    right: 10,
                    background: 'rgba(0, 0, 0, 0.75)',
                    backdropFilter: 'blur(8px)',
                    padding: '3px 10px',
                    borderRadius: 99,
                    fontSize: 11.5,
                    border: '1px solid rgba(255, 255, 255, 0.2)',
                    color: '#fff',
                  }}
                >
                  آموزش پیشرفته
                </span>
              </div>

              {/* A pre-registration shows its fixed deposit; no plans, no installments. */}
              {course.preRegistration && !course.soldOut && (
                <div style={{ marginBottom: 16 }}>
                  <span className="badge badge-gold">پیش‌ثبت‌نام</span>
                  <div className="price" style={{ fontSize: 20, marginTop: 8 }}>
                    <small>بیعانه</small> {depositWords(course.preRegistrationAmount)}
                  </div>
                </div>
              )}

              {/* Deposit price & registration status */}
              {((!course.preRegistration && course.deposit > 0) || course.soldOut) && (
                <div className="row-between" style={{ alignItems: 'center', marginBottom: 16 }}>
                  {!course.preRegistration && course.deposit > 0 && (
                    <div>
                      <span className="muted" style={{ fontSize: 12, display: 'block', marginBottom: 2 }}>
                        بیعانه ثبت‌نام
                      </span>
                      <div className="price" style={{ fontSize: 22, fontWeight: 900, color: 'var(--green)' }}>
                        {toman(course.deposit)} <small>تومان</small>
                      </div>
                    </div>
                  )}
                  {course.soldOut && (
                    <span style={{ fontSize: 12, color: 'var(--red)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <FiLock size={12} />
                      {course.closedLabel}
                    </span>
                  )}
                </div>
              )}

              {/* Checklist specifications */}
              <ul className="checklist" style={{ fontSize: 13.5, marginBottom: 20 }}>
                <li>
                  <FiClock className="li-icon" />
                  مدت آموزش: <strong>{course.duration || '۳۶ ساعت'}</strong>
                </li>
                <li>
                  <FiAward className="li-icon" />
                  سطح دوره: <strong>{course.level || 'پیشرفته'}</strong>
                </li>
                {details.courseType && (
                  <li>
                    <FiUsers className="li-icon" />
                    نوع برگزاری: <strong>{details.courseType}</strong>
                  </li>
                )}
                {details.accessType && (
                  <li>
                    <FiCheck className="li-icon" />
                    دسترسی: <strong>{details.accessType}</strong>
                  </li>
                )}
              </ul>

              {/* Main Checkout & Consultation Buttons */}
              <div style={{ display: 'grid', gap: 10 }}>
                {course.soldOut ? (
                  <button
                    type="button"
                    className="btn btn-gold btn-matte"
                    disabled
                    style={{ width: '100%', justifyContent: 'center', fontSize: 15, opacity: 0.55, cursor: 'not-allowed' }}
                  >
                    {course.closedLabel}
                  </button>
                ) : (
                  <a
                    href={teachers.length > 0 ? '#instructors' : course.buyUrl}
                    className="btn btn-gold btn-matte"
                    style={{ width: '100%', justifyContent: 'center', fontSize: 15 }}
                  >
                    {teachers.length > 0 ? 'انتخاب مدرس و ثبت‌نام' : course.preRegistration ? 'پیش‌ثبت‌نام' : 'خرید'}
                  </a>
                )}

                <ConsultButton fullWidth />
              </div>

              {/* Guarantees and security */}
              <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid rgba(255, 255, 255, 0.08)', textAlign: 'center' }}>
                <p className="muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <FiShield style={{ color: 'var(--green)' }} />
                  پرداخت مستقیم شاپرکی از درگاه رسمی زیبال
                </p>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 8 }}>
                  <img src="/uploads/zibal.svg" alt="زیبال" style={{ height: 16, background: '#fff', borderRadius: 4, padding: '2px 4px' }} />
                  <img src="/uploads/enamad.svg" alt="اینماد" style={{ height: 16, background: '#fff', borderRadius: 4, padding: '2px 4px' }} />
                </div>
              </div>
            </aside>

            {/* The course's teachers as small cards; a card opens the picker's carousel at them. */}
            {teachers.length > 0 && (
              <div className="course-aside-card course-teachers">
                <h3 className="course-section-title"><FiUsers /> مدرسین دوره</h3>
                <ul className="ip-minis is-aside">
                  {teachers.map((t) => (
                    <li key={t.slug}><TeacherMini person={t} course={course} /></li>
                  ))}
                </ul>
              </div>
            )}
            </div>

          </div>
        </div>
      </section>

      {/* «الان وقتشه»: no section of its own; the carousel opens from the «انتخاب مدرس» buttons and the «مدرسین دوره» cards. */}
      {teachers.length > 0 && <InstructorPicker course={course} teachers={teachers} settings={pickerSettings} />}

      {/* 3. Mobile Floating Sticky Purchase CTA Bar */}
      <div className="mobile-sticky-cta" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          {course.deposit > 0 ? (
            <>
              <span style={{ fontSize: 11, color: 'var(--muted)', display: 'block' }}>بیعانه ثبت‌نام:</span>
              <strong style={{ fontSize: 15, color: 'var(--green)', fontWeight: 900 }}>
                {toman(course.deposit)} <small style={{ fontWeight: 500, color: 'var(--muted)' }}>تومان</small>
              </strong>
            </>
          ) : (
            <strong style={{ fontSize: 13.5 }}>{course.title}</strong>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
          {course.soldOut ? (
            <button
              type="button"
              className="btn btn-gold btn-matte btn-sm"
              disabled
              style={{ padding: '9px 14px', fontSize: 12.5, fontWeight: 800, opacity: 0.55, cursor: 'not-allowed' }}
            >
              {course.closedLabel}
            </button>
          ) : teachers.length > 0 ? (
            // With teachers to choose from, registration starts from the picker.
            <a href="#instructors" className="btn btn-gold btn-matte btn-sm" style={{ padding: '9px 14px', fontSize: 13, fontWeight: 800 }}>
              انتخاب مدرس
            </a>
          ) : (
            <a
              href={course.buyUrl}
              className="btn btn-gold btn-matte btn-sm"
              style={{ padding: '9px 14px', fontSize: 13, fontWeight: 800 }}
            >
              {course.preRegistration ? 'پیش‌ثبت‌نام' : 'ثبت نام'}
            </a>
          )}
          <ConsultButton size="sm" />
        </div>
      </div>
    </>
  )
}
