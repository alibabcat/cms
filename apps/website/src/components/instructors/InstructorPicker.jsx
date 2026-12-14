'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { FiUser, FiCheck, FiColumns, FiHeart, FiX, FiCalendar, FiMapPin, FiArrowLeft, FiAward, FiVolume2, FiVolumeX, FiZap, FiZapOff, FiInfo, FiArrowUp } from 'react-icons/fi'
import { CLASS_MODE_LABEL, cardImage, saveChoice, COMPARE_MAX, compareKey as compareKeyOf, PICKER_DEFAULTS } from '@/components/instructors/labels.js'
import InstructorCompare from '@/components/instructors/InstructorCompare.jsx'
import SeatMeter, { isFull, unavailableLabel } from '@/components/instructors/SeatMeter.jsx'
import TeacherPhoto, { restingImage } from '@/components/instructors/TeacherPhoto.jsx'
import GlowImage from '@/components/GlowImage.jsx'
import { track, trackOnce } from '@/lib/track.js'
import '@/components/instructors/instructors.css'

const SIMPLE_KEY = 'kiawosch.pickerSimple'

/**
 * A short, quiet click for a card change, made in the browser (no audio file to load).
 * Only ever after the visitor turned sound on, and only on their own action (UX-11).
 */
function playTick() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    playTick.ctx ||= new Ctx()
    const ctx = playTick.ctx
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = 660
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16)
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.18)
  } catch {}
}

const fa = (n) => Number(n).toLocaleString('fa-IR')

function readJson(storage, key, fallback) {
  try {
    return JSON.parse(storage.getItem(key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
function writeJson(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value))
  } catch {}
}

/**
 * «الان وقتشه | n نگاه، یک متد»: the course page's choose-your-teacher section.
 *
 * Touching a card only changes the preview. «انتخاب این مدرس» shows the choice card
 * («در انتظار تکمیل ثبت‌نام») and then hands over to the course's existing
 * registration: nothing here books a seat. Each teacher's class capacity is the ERP's
 * (`seats`); a full class stays browsable but cannot be chosen (GM-16, CM-06), and the
 * ERP takes the seat only once the deposit is confirmed.
 * The supervising mentor is shown apart and is never a choice.
 *
 * `settings` come from /admin/settings (AD-11): the texts, whether there are effects at
 * all, the selected teacher's entry clip, whether a sound toggle is offered, and the
 * FAQ shown under the picker. A visitor can also switch to the simple mode themselves,
 * and the system's reduced-motion setting always wins (GM-17).
 */
export default function InstructorPicker({ course, teachers, mentors = [], settings = PICKER_DEFAULTS }) {
  const reduce = useReducedMotion()
  const lastKey = `kiawosch.lastInstructor:${course.id}`
  const seenKey = `kiawosch.seenInstructors:${course.id}`
  const compareKey = compareKeyOf(course.id)
  const favKey = 'kiawosch.favoriteInstructors'

  const [active, setActive] = useState(0)
  const [seen, setSeen] = useState([])
  const [compare, setCompare] = useState([])
  const [favorites, setFavorites] = useState([])
  const [notice, setNotice] = useState('')
  const [showCompare, setShowCompare] = useState(false)
  const [showFavorites, setShowFavorites] = useState(false)
  const [chosen, setChosen] = useState(null)
  const [simpleByUser, setSimpleByUser] = useState(false)
  // Sound starts off on every visit; the visitor turns it on (GM-06, UX-11).
  const [soundOn, setSoundOn] = useState(false)
  const [clipDone, setClipDone] = useState({})
  const cardRefs = useRef([])
  const sectionRef = useRef(null)
  const courseId = String(course.id)

  // Restored after hydration (storage is browser-only): the last teacher looked at,
  // so coming back from a profile lands on the same card.
  useEffect(() => {
    const last = sessionStorage.getItem(lastKey)
    const idx = teachers.findIndex((t) => t.slug === last)
    if (idx >= 0) setActive(idx)
    setSeen(readJson(sessionStorage, seenKey, []))
    const valid = new Set(teachers.map((t) => t.slug))
    setCompare(readJson(localStorage, compareKey, []).filter((s) => valid.has(s)))
    setFavorites(readJson(localStorage, favKey, []))
    setSimpleByUser(readJson(localStorage, SIMPLE_KEY, false) === true)
  }, [lastKey, seenKey, compareKey, teachers])

  // «ورود به بخش انتخاب» (BI-02): once, when the section is half in view.
  useEffect(() => {
    const el = sectionRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        trackOnce(`picker:${courseId}`, 'picker_view', { courseId })
        io.disconnect()
      }
    }, { threshold: 0.35 })
    io.observe(el)
    return () => io.disconnect()
  }, [courseId])

  const teacher = teachers[active]

  useEffect(() => {
    if (!teacher) return
    sessionStorage.setItem(lastKey, teacher.slug)
    setSeen((prev) => {
      if (prev.includes(teacher.slug)) return prev
      const next = [...prev, teacher.slug]
      writeJson(sessionStorage, seenKey, next)
      return next
    })
  }, [teacher, lastKey, seenKey])

  // The choice card closes on Escape, like any dialog.
  useEffect(() => {
    if (!chosen) return
    const onKey = (e) => e.key === 'Escape' && setChosen(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [chosen])

  const select = useCallback((idx, focus = false) => {
    const n = teachers.length
    const i = ((idx % n) + n) % n
    setActive(i)
    setNotice('')
    if (focus) cardRefs.current[i]?.focus()
    track('card_select', { courseId, instructor: teachers[i]?.slug })
    if (soundOn) playTick()
  }, [teachers, courseId, soundOn])

  // RTL: the strip runs right to left, so ← moves to the next card.
  function onKeyDown(e) {
    const keys = { ArrowLeft: active + 1, ArrowRight: active - 1, Home: 0, End: teachers.length - 1 }
    if (e.key in keys) {
      e.preventDefault()
      select(keys[e.key], true)
    }
  }

  function toggleCompare(slug) {
    setNotice('')
    let next
    if (compare.includes(slug)) next = compare.filter((s) => s !== slug)
    else if (compare.length >= COMPARE_MAX) {
      setNotice(`حداکثر ${fa(COMPARE_MAX)} مدرس را می‌توانید مقایسه کنید؛ برای افزودن، یکی را حذف کنید.`)
      return
    } else {
      next = [...compare, slug]
      track('compare_add', { courseId, instructor: slug })
    }
    setCompare(next)
    writeJson(localStorage, compareKey, next)
    if (next.length < 2) setShowCompare(false)
  }

  function toggleFavorite(slug) {
    const adding = !favorites.includes(slug)
    const next = adding ? [...favorites, slug] : favorites.filter((s) => s !== slug)
    if (adding) track('favorite_add', { courseId, instructor: slug })
    setFavorites(next)
    writeJson(localStorage, favKey, next)
  }

  function choose(t) {
    if (isFull(t)) return
    saveChoice({ courseId, courseTitle: course.title, slug: t.slug, name: t.name })
    track('instructor_choose', { courseId, instructor: t.slug })
    setChosen(t)
  }

  function toggleSimple() {
    const next = !simpleByUser
    setSimpleByUser(next)
    writeJson(localStorage, SIMPLE_KEY, next)
  }

  const compared = useMemo(() => compare.map((s) => teachers.find((t) => t.slug === s)).filter(Boolean), [compare, teachers])
  const favored = useMemo(() => teachers.filter((t) => favorites.includes(t.slug)), [favorites, teachers])
  const registerUrl = (t) => `${course.buyUrl}${course.buyUrl.includes('?') ? '&' : '?'}instructor=${encodeURIComponent(t.slug)}`

  if (!teacher) return null
  // Simple mode: no movement and no clips, for the admin's setting, the visitor's choice
  // or the system's reduced-motion preference.
  const still = reduce || simpleByUser || !settings.effects
  const clip = !still && settings.entryClips && teacher.entryClipUrl && !clipDone[teacher.slug] ? teacher.entryClipUrl : ''
  const anim = still
    ? { initial: false, animate: { opacity: 1 }, exit: { opacity: 1 }, transition: { duration: 0 } }
    : { initial: { opacity: 0, scale: 0.97, y: 12 }, animate: { opacity: 1, scale: 1, y: 0 }, exit: { opacity: 0, scale: 1.02 }, transition: { duration: 0.38, ease: [0.16, 1, 0.3, 1] } }

  return (
    <section id="instructors" ref={sectionRef} className="ip-section" aria-labelledby="ip-title">
      <div className="container">
        {mentors.length > 0 && (
          <div className="ip-mentors">
            {mentors.map((m) => (
              <Link key={m.id} href={`/instructors/${m.slug}`} className="ip-mentor">
                <span className="ip-mentor-img">
                  {cardImage(m) ? <img src={cardImage(m)} alt={m.name} loading="lazy" /> : <FiUser />}
                </span>
                <span>
                  <small><FiAward /> مدرس ناظر دوره</small>
                  <strong>{m.name}</strong>
                  {m.title && <em>{m.title}</em>}
                </span>
              </Link>
            ))}
          </div>
        )}

        <header className="ip-head">
          {settings.eyebrow && <span className="ip-eyebrow">{settings.eyebrow}</span>}
          <h2 id="ip-title" className="ip-title">{settings.title || `${fa(teachers.length)} نگاه، یک متد`}</h2>
          {settings.subtitle && <p className="ip-sub">{settings.subtitle}</p>}
        </header>

        <div className="ip-stage">
          <div className="ip-portrait">
            {/* The «waves» glow behind the teacher; a transparent pose or cutout stands on it. */}
            <GlowImage variant="waves" frameClassName="ip-glow">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={teacher.slug} className="ip-portrait-inner" {...anim}>
                {restingImage(teacher) ? (
                  // The chosen teacher moves into their pose (the ERP's transition GIF), once.
                  <TeacherPhoto teacher={teacher} alt={`تصویر ${teacher.name}`} play />
                ) : (
                  <span className="ip-portrait-empty"><FiUser /></span>
                )}
              </motion.div>
            </AnimatePresence>
            </GlowImage>
            {/* The selected teacher's entry clip only (GM-05): silent, once, then the portrait. */}
            {clip && (
              <video
                key={clip}
                className="ip-clip"
                src={clip}
                muted
                playsInline
                autoPlay
                preload="auto"
                aria-hidden="true"
                data-tracked=""
                onEnded={() => setClipDone((d) => ({ ...d, [teacher.slug]: true }))}
                onError={() => setClipDone((d) => ({ ...d, [teacher.slug]: true }))}
              />
            )}
          </div>

          <div className="ip-info" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={teacher.slug} {...anim}>
                <h3 className="ip-name">{teacher.name}</h3>
                {teacher.title && <p className="ip-role">{teacher.title}</p>}
                {teacher.summary && <p className="ip-summary">{teacher.summary}</p>}
                {(teacher.styleTraits || []).length > 0 && (
                  <ul className="ip-traits">
                    {teacher.styleTraits.slice(0, 4).map((t) => <li key={t}>{t}</li>)}
                  </ul>
                )}
                <div className="ip-meta">
                  {teacher.scheduleText && <span><FiCalendar /> {teacher.scheduleText}</span>}
                  {CLASS_MODE_LABEL[teacher.classMode] && <span><FiMapPin /> {CLASS_MODE_LABEL[teacher.classMode]}</span>}
                </div>
                <SeatMeter seats={teacher.seats} />
              </motion.div>
            </AnimatePresence>

            <div className="ip-actions">
              <Link href={`/instructors/${teacher.slug}?course=${encodeURIComponent(course.slug)}`} className="btn btn-outline">
                مشاهده پروفایل و ویدئو <FiArrowLeft />
              </Link>
              {course.soldOut ? (
                <button type="button" className="btn btn-gold btn-matte" disabled>{course.closedLabel}</button>
              ) : isFull(teacher) ? (
                <button type="button" className="btn btn-gold btn-matte" disabled>{unavailableLabel(teacher)}</button>
              ) : (
                <button type="button" className="btn btn-gold btn-matte" onClick={() => choose(teacher)}>
                  <FiCheck /> انتخاب این مدرس
                </button>
              )}
            </div>
            <div className="ip-actions-sub">
              <button
                type="button"
                className={`ip-icon-btn${compare.includes(teacher.slug) ? ' is-on' : ''}`}
                aria-pressed={compare.includes(teacher.slug)}
                onClick={() => toggleCompare(teacher.slug)}
              >
                <FiColumns /> {compare.includes(teacher.slug) ? 'در مقایسه' : 'افزودن به مقایسه'}
              </button>
              <button
                type="button"
                className={`ip-icon-btn${favorites.includes(teacher.slug) ? ' is-on' : ''}`}
                aria-pressed={favorites.includes(teacher.slug)}
                onClick={() => toggleFavorite(teacher.slug)}
              >
                <FiHeart /> {favorites.includes(teacher.slug) ? 'در علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'}
              </button>
            </div>
            {notice && <p className="ip-notice" role="status">{notice}</p>}
          </div>
        </div>

        <div className="ip-strip" role="listbox" aria-label="مدرسین دوره" aria-orientation="horizontal" onKeyDown={onKeyDown}>
          {teachers.map((t, i) => (
            <button
              key={t.slug}
              ref={(el) => (cardRefs.current[i] = el)}
              type="button"
              role="option"
              aria-selected={i === active}
              tabIndex={i === active ? 0 : -1}
              className={`ip-card${i === active ? ' is-active' : ''}${isFull(t) ? ' is-full' : ''}`}
              aria-label={isFull(t) ? `${t.name} — ${unavailableLabel(t)}` : undefined}
              onClick={() => select(i)}
            >
              {isFull(t) && <span className="ip-card-full" aria-hidden="true">{t.seats.full ? 'تکمیل' : 'ثبت‌نام بسته'}</span>}
              <span className="ip-card-img">
                <GlowImage as="span" variant="waves" frameClassName="ip-card-glow">
                  {restingImage(t) ? <TeacherPhoto teacher={t} loading="lazy" /> : <FiUser />}
                </GlowImage>
              </span>
              <span className="ip-card-name">{t.name}</span>
              {i === active && <span className="ip-card-state">انتخاب فعلی</span>}
              {favorites.includes(t.slug) && <FiHeart className="ip-card-fav" aria-label="علاقه‌مندی" />}
            </button>
          ))}
        </div>

        {/* «علاقه‌مندی‌ها | مقایسه مدرسین» (wireframe 01–02) */}
        <div className="ip-lists">
          <button
            type="button"
            className={`btn btn-outline${showFavorites ? ' is-on' : ''}`}
            aria-expanded={showFavorites}
            aria-controls="ip-favorites"
            onClick={() => setShowFavorites((v) => !v)}
          >
            <FiHeart /> علاقه‌مندی‌ها{favored.length > 0 ? ` (${fa(favored.length)})` : ''}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            aria-expanded={showCompare}
            disabled={compared.length < 2}
            title={compared.length < 2 ? 'دست‌کم دو مدرس را به مقایسه اضافه کنید' : undefined}
            onClick={() => setShowCompare((v) => !v)}
          >
            <FiColumns /> {showCompare ? 'بستن مقایسه' : 'مقایسه مدرسین'}{compared.length > 0 ? ` (${fa(compared.length)})` : ''}
          </button>
        </div>

        {showFavorites && (
          <div id="ip-favorites" className="ip-favorites">
            {favored.length === 0 ? (
              <p className="muted">هنوز مدرسی را به علاقه‌مندی‌ها اضافه نکرده‌اید؛ روی «افزودن به علاقه‌مندی‌ها» بزنید.</p>
            ) : (
              favored.map((t) => (
                <span key={t.slug} className="ip-chip">
                  <button type="button" className="ip-chip-go" onClick={() => select(teachers.indexOf(t))}>{t.name}</button>
                  <button type="button" aria-label={`حذف ${t.name} از علاقه‌مندی‌ها`} onClick={() => toggleFavorite(t.slug)}><FiX /></button>
                </span>
              ))
            )}
          </div>
        )}

        <div className="ip-foot">
          <span className="ip-foot-start">
            <span className="muted">{fa(Math.min(seen.length, teachers.length))} از {fa(teachers.length)} مدرس را دیده‌اید</span>
            {settings.effects && !reduce && (
              <button type="button" className="ip-mini-btn" aria-pressed={simpleByUser} onClick={toggleSimple}>
                {simpleByUser ? <FiZap /> : <FiZapOff />} {simpleByUser ? 'نمایش با افکت' : 'حالت ساده'}
              </button>
            )}
            {settings.sound && (
              <button type="button" className="ip-mini-btn" aria-pressed={soundOn} onClick={() => setSoundOn((v) => !v)}>
                {soundOn ? <FiVolume2 /> : <FiVolumeX />} {soundOn ? 'صدا روشن' : 'صدا خاموش'}
              </button>
            )}
          </span>
          {compared.length > 0 && (
            <div className="ip-compare-bar">
              {compared.map((t) => (
                <span key={t.slug} className="ip-chip">
                  {t.name}
                  <button type="button" aria-label={`حذف ${t.name} از مقایسه`} onClick={() => toggleCompare(t.slug)}><FiX /></button>
                </span>
              ))}
            </div>
          )}
        </div>

        {showCompare && compared.length >= 2 && (
          <InstructorCompare
            teachers={compared}
            soldOut={course.soldOut}
            onRemove={toggleCompare}
            onChoose={(t) => choose(t)}
          />
        )}

        {/* Questions about choosing a teacher (LP-13), from /admin/settings. */}
        {settings.faqs?.length > 0 && (
          <div className="ip-faq">
            <h3>پرسش‌های متداول انتخاب مدرس</h3>
            {settings.faqs.map((f, i) => (
              <details key={i}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        )}

        <p className="ip-guide"><FiInfo aria-hidden="true" /> راهنما: یک کارت را انتخاب کنید، جزئیات و پروفایل مدرس را ببینید و انتخاب خود را تأیید کنید.</p>
        <a href="#course-info" className="ip-back"><FiArrowUp aria-hidden="true" /> بازگشت به اطلاعات دوره</a>
      </div>

      {chosen && (
        <div className="ip-confirm-backdrop" role="dialog" aria-modal="true" aria-labelledby="ip-confirm-title" onClick={(e) => e.target === e.currentTarget && setChosen(null)}>
          <div className="ip-confirm">
            <button type="button" className="ip-confirm-close" aria-label="بستن" onClick={() => setChosen(null)}><FiX /></button>
            <h3 id="ip-confirm-title">مدرس منتخب شما</h3>
            <div className="ip-confirm-card">
              <span className="ip-confirm-img">{chosen.poseUrl || cardImage(chosen) ? <img src={chosen.poseUrl || cardImage(chosen)} alt="" /> : <FiUser />}</span>
              <strong>{chosen.name}</strong>
              <span className="muted">{course.title}</span>
              {chosen.scheduleText && <span className="muted"><FiCalendar /> {chosen.scheduleText}</span>}
              <SeatMeter seats={chosen.seats} compact />
              <span className="ip-pending">در انتظار تکمیل ثبت‌نام</span>
            </div>
            <p className="muted" style={{ fontSize: 13 }}>انتخاب انجام شد؛ ثبت‌نام هنوز قطعی نیست و تا پیش از تکمیل آن می‌توانید مدرس دیگری انتخاب کنید.</p>
            <div className="ip-confirm-actions">
              <button type="button" className="btn btn-outline" onClick={() => setChosen(null)}>بازگشت و انتخاب مدرس دیگر</button>
              <a href={registerUrl(chosen)} className="btn btn-gold btn-matte">ادامه فرایند ثبت‌نام</a>
            </div>
            <ol className="ip-steps" aria-label="مراحل بعدی">
              <li>ورود با شماره موبایل و تأیید هویت</li>
              <li>ثبت‌نام و پرداخت بیعانه</li>
              <li>تأیید قطعی ثبت‌نام و رزرو صندلی کلاس</li>
            </ol>
          </div>
        </div>
      )}
    </section>
  )
}
