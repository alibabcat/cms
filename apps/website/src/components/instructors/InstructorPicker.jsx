'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { FiUser, FiCheck, FiColumns, FiHeart, FiX, FiCalendar, FiMapPin, FiArrowLeft, FiAward } from 'react-icons/fi'
import { CLASS_MODE_LABEL, cardImage, saveChoice } from '@/components/instructors/labels.js'
import InstructorCompare from '@/components/instructors/InstructorCompare.jsx'
import '@/components/instructors/instructors.css'

const COMPARE_MAX = 3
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
 * registration: nothing here books a seat or changes capacity, which stay with the ERP.
 * The supervising mentor is shown apart and is never a choice.
 */
export default function InstructorPicker({ course, teachers, mentors = [] }) {
  const reduce = useReducedMotion()
  const lastKey = `kiawosch.lastInstructor:${course.id}`
  const seenKey = `kiawosch.seenInstructors:${course.id}`
  const compareKey = `kiawosch.compare:${course.id}`
  const favKey = 'kiawosch.favoriteInstructors'

  const [active, setActive] = useState(0)
  const [seen, setSeen] = useState([])
  const [compare, setCompare] = useState([])
  const [favorites, setFavorites] = useState([])
  const [notice, setNotice] = useState('')
  const [showCompare, setShowCompare] = useState(false)
  const [chosen, setChosen] = useState(null)
  const cardRefs = useRef([])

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
  }, [lastKey, seenKey, compareKey, teachers])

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
  }, [teachers.length])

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
    setCompare((prev) => {
      let next
      if (prev.includes(slug)) next = prev.filter((s) => s !== slug)
      else if (prev.length >= COMPARE_MAX) {
        setNotice(`حداکثر ${fa(COMPARE_MAX)} مدرس را می‌توانید مقایسه کنید؛ برای افزودن، یکی را حذف کنید.`)
        return prev
      } else next = [...prev, slug]
      writeJson(localStorage, compareKey, next)
      if (next.length < 2) setShowCompare(false)
      return next
    })
  }

  function toggleFavorite(slug) {
    setFavorites((prev) => {
      const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
      writeJson(localStorage, favKey, next)
      return next
    })
  }

  function choose(t) {
    saveChoice({ courseId: String(course.id), courseTitle: course.title, slug: t.slug, name: t.name })
    setChosen(t)
  }

  const compared = useMemo(() => compare.map((s) => teachers.find((t) => t.slug === s)).filter(Boolean), [compare, teachers])
  const registerUrl = (t) => `${course.buyUrl}${course.buyUrl.includes('?') ? '&' : '?'}instructor=${encodeURIComponent(t.slug)}`

  if (!teacher) return null
  const anim = reduce
    ? { initial: false, animate: { opacity: 1 }, exit: { opacity: 1 }, transition: { duration: 0 } }
    : { initial: { opacity: 0, scale: 0.97, y: 12 }, animate: { opacity: 1, scale: 1, y: 0 }, exit: { opacity: 0, scale: 1.02 }, transition: { duration: 0.38, ease: [0.16, 1, 0.3, 1] } }

  return (
    <section id="instructors" className="ip-section" aria-labelledby="ip-title">
      <div className="container">
        <header className="ip-head">
          <span className="ip-eyebrow">الان وقتشه</span>
          <h2 id="ip-title" className="ip-title">{fa(teachers.length)} نگاه، یک متد</h2>
          <p className="ip-sub">مدرس خودت رو انتخاب کن</p>
        </header>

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

        <div className="ip-stage">
          <div className="ip-portrait">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={teacher.slug} className="ip-portrait-inner" {...anim}>
                {cardImage(teacher) ? (
                  <img src={cardImage(teacher)} alt={`تصویر ${teacher.name}`} />
                ) : (
                  <span className="ip-portrait-empty"><FiUser /></span>
                )}
              </motion.div>
            </AnimatePresence>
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
              </motion.div>
            </AnimatePresence>

            <div className="ip-actions">
              {course.soldOut ? (
                <button type="button" className="btn btn-gold btn-matte" disabled>{course.closedLabel}</button>
              ) : (
                <button type="button" className="btn btn-gold btn-matte" onClick={() => choose(teacher)}>
                  <FiCheck /> انتخاب این مدرس
                </button>
              )}
              <Link href={`/instructors/${teacher.slug}`} className="btn btn-outline">
                مشاهده پروفایل و ویدئو <FiArrowLeft />
              </Link>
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
                aria-label="علاقه‌مندی"
                onClick={() => toggleFavorite(teacher.slug)}
              >
                <FiHeart />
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
              className={`ip-card${i === active ? ' is-active' : ''}`}
              onClick={() => select(i)}
            >
              <span className="ip-card-img">
                {cardImage(t) ? <img src={cardImage(t)} alt="" loading="lazy" /> : <FiUser />}
              </span>
              <span className="ip-card-name">{t.name}</span>
              {i === active && <span className="ip-card-state">انتخاب فعلی</span>}
              {favorites.includes(t.slug) && <FiHeart className="ip-card-fav" aria-label="علاقه‌مندی" />}
            </button>
          ))}
        </div>

        <div className="ip-foot">
          <span className="muted">{fa(Math.min(seen.length, teachers.length))} از {fa(teachers.length)} مدرس را دیده‌اید</span>
          {compared.length > 0 && (
            <div className="ip-compare-bar">
              {compared.map((t) => (
                <span key={t.slug} className="ip-chip">
                  {t.name}
                  <button type="button" aria-label={`حذف ${t.name} از مقایسه`} onClick={() => toggleCompare(t.slug)}><FiX /></button>
                </span>
              ))}
              <button type="button" className="btn btn-outline btn-sm" disabled={compared.length < 2} onClick={() => setShowCompare((v) => !v)}>
                <FiColumns /> {showCompare ? 'بستن مقایسه' : `مقایسه (${fa(compared.length)})`}
              </button>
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
      </div>

      {chosen && (
        <div className="ip-confirm-backdrop" role="dialog" aria-modal="true" aria-labelledby="ip-confirm-title" onClick={(e) => e.target === e.currentTarget && setChosen(null)}>
          <div className="ip-confirm">
            <button type="button" className="ip-confirm-close" aria-label="بستن" onClick={() => setChosen(null)}><FiX /></button>
            <h3 id="ip-confirm-title">مدرس منتخب شما</h3>
            <div className="ip-confirm-card">
              <span className="ip-confirm-img">{cardImage(chosen) ? <img src={cardImage(chosen)} alt="" /> : <FiUser />}</span>
              <strong>{chosen.name}</strong>
              <span className="muted">{course.title}</span>
              {chosen.scheduleText && <span className="muted"><FiCalendar /> {chosen.scheduleText}</span>}
              <span className="ip-pending">در انتظار تکمیل ثبت‌نام</span>
            </div>
            <p className="muted" style={{ fontSize: 13 }}>انتخاب انجام شد؛ ثبت‌نام هنوز قطعی نیست و تا پیش از تکمیل آن می‌توانید مدرس دیگری انتخاب کنید.</p>
            <div className="ip-confirm-actions">
              <a href={registerUrl(chosen)} className="btn btn-gold btn-matte">ادامه فرایند ثبت‌نام</a>
              <button type="button" className="btn btn-outline" onClick={() => setChosen(null)}>انتخاب مدرس دیگر</button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
