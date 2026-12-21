'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'motion/react'
import { FiUser, FiCheck, FiColumns, FiHeart, FiX, FiCalendar, FiMapPin, FiArrowLeft, FiArrowRight, FiChevronLeft, FiChevronRight, FiAward, FiStar, FiVolume2, FiVolumeX, FiZap, FiZapOff } from 'react-icons/fi'
import { CLASS_MODE_LABEL, forCourseLabel } from '@/components/instructors/labels.js'
import SeatMeter, { isFull, unavailableLabel } from '@/components/instructors/SeatMeter.jsx'
import TeacherPhoto from '@/components/instructors/TeacherPhoto.jsx'
import { restingImage } from '@/components/instructors/restingImage.js'
import GlowImage from '@/components/GlowImage.jsx'
import InstructorCompare from '@/components/instructors/InstructorCompare.jsx'

const fa = (n) => Number(n).toLocaleString('fa-IR')
const EASE = [0.16, 1, 0.3, 1]

/** A card's place around the active one: 0 is the middle, +1 the next (on the left, RTL). */
function offsetOf(i, active, n) {
  if (n < 3) return i - active
  let d = (((i - active) % n) + n) % n
  if (d > n / 2) d -= n
  return d
}

/** Confetti for «انتخاب این مدرس»: a short burst from the button, then the confirm card. */
function Burst() {
  const pieces = Array.from({ length: 26 }, (_, i) => {
    const angle = (i / 26) * Math.PI * 2
    const dist = 90 + ((i * 37) % 70)
    return { i, x: Math.cos(angle) * dist, y: Math.sin(angle) * dist - 40, r: (i * 47) % 360, gold: i % 3 !== 0 }
  })
  return (
    <span className="tc-burst" aria-hidden="true">
      {pieces.map((p) => (
        <motion.i
          key={p.i}
          className={p.gold ? 'is-gold' : 'is-green'}
          initial={{ x: 0, y: 0, scale: 0.4, opacity: 1, rotate: 0 }}
          animate={{ x: p.x, y: [0, p.y, p.y + 60], scale: 1, opacity: [1, 1, 0], rotate: p.r }}
          transition={{ duration: 0.75, ease: 'easeOut' }}
        />
      ))}
    </span>
  )
}

/**
 * The teachers as a carousel in a modal, opened from a teacher's small card on the course
 * page. The middle card is the whole introduction; its neighbours peek in at an angle and
 * bring themselves to the middle on a click. Swipe, the arrows and ←/→ move; Escape closes.
 *
 * The game in it: each teacher is «discovered» the first time they reach the middle (the
 * row of dots up top, a «+۱» toast), all of them found shows a badge, the heart pops, and
 * choosing throws confetti before the confirm card. `still` (simple mode, reduced motion,
 * or effects off in /admin/settings) keeps all of it but without the movement.
 */
export default function TeacherCarousel({
  course, teachers, active, onSelect, onClose, still, settings,
  compare, compared = [], favorites, seen, notice, onToggleCompare, onToggleFavorite, onChoose,
  simpleToggle, soundToggle,
}) {
  const n = teachers.length
  const teacher = teachers[active]
  const closeRef = useRef(null)
  const [bursting, setBursting] = useState(false)
  const [toast, setToast] = useState(0)
  const [clipDone, setClipDone] = useState({})
  const prevSeen = useRef(seen.length)
  // «مقایسه مدرسین»: the compare table in place of the cards, from two teachers on.
  const [comparing, setComparing] = useState(false)
  const showCompare = comparing && compared.length >= 2

  // The page stays put behind the modal, and focus starts on its close button.
  useEffect(() => {
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    return () => { document.body.style.overflow = overflow }
  }, [])

  // RTL: ← is the next teacher.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      else if (showCompare) return
      else if (e.key === 'ArrowLeft') onSelect(active + 1)
      else if (e.key === 'ArrowRight') onSelect(active - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, onSelect, onClose, showCompare])

  // «+۱ مدرس کشف شد» each time the discovered count grows.
  useEffect(() => {
    if (seen.length > prevSeen.current) {
      setToast((t) => t + 1)
      const id = setTimeout(() => setToast(0), 1600)
      prevSeen.current = seen.length
      return () => clearTimeout(id)
    }
    prevSeen.current = seen.length
  }, [seen.length])

  function choose(t) {
    if (bursting || isFull(t) || course.soldOut) return
    if (still) return onChoose(t)
    setBursting(true)
    setTimeout(() => { setBursting(false); onChoose(t) }, 700)
  }

  const found = Math.min(seen.length, n)
  const allFound = found === n
  const t = (s) => (still ? { duration: 0 } : s)

  return (
    <motion.div
      className="tc-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="مدرسین دوره"
      initial={still ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={still ? undefined : { opacity: 0, transition: { duration: 0.2 } }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="tc-top">
        <div className="tc-quest">
          <span className="tc-quest-label"><FiStar aria-hidden="true" /> مدرسین کشف‌شده: {fa(found)} از {fa(n)}</span>
          <span className="tc-dots" aria-hidden="true">
            {teachers.map((x, i) => (
              <button
                key={x.slug}
                type="button"
                tabIndex={-1}
                className={`tc-dot${seen.includes(x.slug) ? ' is-found' : ''}${i === active ? ' is-active' : ''}`}
                onClick={() => onSelect(i)}
              />
            ))}
          </span>
          <AnimatePresence>
            {allFound && (
              <motion.span
                className="tc-badge"
                initial={still ? false : { scale: 0, rotate: -20 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={t({ type: 'spring', stiffness: 420, damping: 14 })}
              >
                <FiAward aria-hidden="true" /> همه را دیدی، حالا انتخاب کن
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <div className="tc-tools">
          <button
            type="button"
            className={`ip-mini-btn${showCompare ? ' is-on' : ''}`}
            aria-pressed={showCompare}
            disabled={compared.length < 2}
            title={compared.length < 2 ? 'دست‌کم دو مدرس را به مقایسه اضافه کنید' : undefined}
            onClick={() => setComparing((v) => !v)}
          >
            {showCompare ? <><FiArrowRight /> بازگشت به کارت‌ها</> : <><FiColumns /> مقایسه{compared.length > 0 ? ` (${fa(compared.length)})` : ''}</>}
          </button>
          {simpleToggle && (
            <button type="button" className="ip-mini-btn" aria-pressed={simpleToggle.on} onClick={simpleToggle.toggle}>
              {simpleToggle.on ? <FiZap /> : <FiZapOff />} {simpleToggle.on ? 'نمایش با افکت' : 'حالت ساده'}
            </button>
          )}
          {soundToggle && (
            <button type="button" className="ip-mini-btn" aria-pressed={soundToggle.on} onClick={soundToggle.toggle}>
              {soundToggle.on ? <FiVolume2 /> : <FiVolumeX />} {soundToggle.on ? 'صدا روشن' : 'صدا خاموش'}
            </button>
          )}
          <button ref={closeRef} type="button" className="tc-close" aria-label="بستن" onClick={onClose}><FiX /></button>
        </div>
      </div>

      {showCompare && (
        <div className="tc-compare">
          <InstructorCompare
            teachers={compared}
            soldOut={course.soldOut}
            onRemove={onToggleCompare}
            onChoose={onChoose}
            courseSlug={course.slug}
          />
        </div>
      )}

      <div className="tc-stage" hidden={showCompare} onClick={(e) => e.target === e.currentTarget && onClose()}>
        {teachers.map((x, i) => {
          const d = offsetOf(i, active, n)
          const isActive = d === 0
          const far = Math.abs(d) > 1
          return (
            <motion.article
              key={x.slug}
              className={`tc-card${isActive ? ' is-active' : ''}${isFull(x) ? ' is-full' : ''}`}
              aria-hidden={!isActive}
              style={{ zIndex: 10 - Math.abs(d), pointerEvents: far ? 'none' : 'auto' }}
              initial={false}
              animate={{
                x: `${-d * 66}%`,
                scale: isActive ? 1 : 0.8,
                rotateY: still ? 0 : d * 24,
                opacity: isActive ? 1 : far ? 0 : 0.45,
                filter: isActive ? 'blur(0px)' : 'blur(1.5px)',
              }}
              transition={t({ type: 'spring', stiffness: 260, damping: 30 })}
              drag={isActive && !still && n > 1 ? 'x' : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.35}
              onDragEnd={(_, info) => {
                if (info.offset.x > 70) onSelect(active + 1)
                else if (info.offset.x < -70) onSelect(active - 1)
              }}
              onClick={isActive ? undefined : () => onSelect(i)}
            >
              {isActive && !still && <span className="tc-shine" aria-hidden="true" key={`shine-${x.slug}`} />}
              <div className="tc-photo" inert={!isActive}>
                <GlowImage variant="waves" frameClassName="tc-glow">
                  {restingImage(x) ? <TeacherPhoto teacher={x} alt={`تصویر ${x.name}`} play={isActive} /> : <span className="ip-portrait-empty"><FiUser /></span>}
                </GlowImage>
                {isActive && !still && settings.entryClips && x.entryClipUrl && !clipDone[x.slug] && (
                  <video
                    key={x.entryClipUrl}
                    className="ip-clip"
                    src={x.entryClipUrl}
                    muted
                    playsInline
                    autoPlay
                    preload="auto"
                    aria-hidden="true"
                    data-tracked=""
                    onEnded={() => setClipDone((c) => ({ ...c, [x.slug]: true }))}
                    onError={() => setClipDone((c) => ({ ...c, [x.slug]: true }))}
                  />
                )}
                <span className="tc-level">{fa(i + 1)} / {fa(n)}</span>
                {isFull(x) && <span className="tc-full">{unavailableLabel(x)}</span>}
              </div>

              <div className="tc-info" inert={!isActive}>
                <motion.h3
                  className="tc-name"
                  initial={false}
                  animate={isActive && !still ? { y: [14, 0], opacity: [0, 1] } : { y: 0, opacity: 1 }}
                  transition={t({ duration: 0.4, ease: EASE })}
                >
                  {x.name}
                </motion.h3>
                {x.title && <p className="ip-role">{x.title}</p>}
                {x.summary && <p className="tc-summary">{x.summary}</p>}
                {(x.styleTraits || []).length > 0 && (
                  <ul className="ip-traits">
                    {x.styleTraits.slice(0, 4).map((s, k) => (
                      <motion.li
                        key={s}
                        initial={false}
                        animate={isActive && !still ? { scale: [0.6, 1.08, 1], opacity: [0, 1, 1] } : { scale: 1, opacity: 1 }}
                        transition={t({ duration: 0.45, delay: 0.15 + k * 0.08 })}
                      >
                        {s}
                      </motion.li>
                    ))}
                  </ul>
                )}
                <div className="ip-meta">
                  {x.scheduleText && <span><FiCalendar /> {x.scheduleText}</span>}
                  {CLASS_MODE_LABEL[x.classMode] && <span><FiMapPin /> {CLASS_MODE_LABEL[x.classMode]}</span>}
                </div>
                <SeatMeter seats={x.seats} />

                <div className="tc-actions">
                  {course.soldOut ? (
                    <button type="button" className="btn btn-gold btn-matte" disabled>{course.closedLabel}</button>
                  ) : isFull(x) ? (
                    <button type="button" className="btn btn-gold btn-matte" disabled>{unavailableLabel(x)}</button>
                  ) : (
                    <button type="button" className="btn btn-gold btn-matte tc-choose" onClick={() => choose(x)} aria-busy={bursting}>
                      <FiCheck /> <span className="ip-choose-text">انتخاب این مدرس<small>{forCourseLabel(course)}</small></span>
                      {bursting && isActive && <Burst />}
                    </button>
                  )}
                  <Link href={`/instructors/${x.slug}?course=${encodeURIComponent(course.slug)}`} className="btn btn-outline">
                    مشاهده پروفایل و ویدئو <FiArrowLeft />
                  </Link>
                </div>
                <div className="ip-actions-sub">
                  <button
                    type="button"
                    className={`ip-icon-btn${compare.includes(x.slug) ? ' is-on' : ''}`}
                    aria-pressed={compare.includes(x.slug)}
                    onClick={() => onToggleCompare(x.slug)}
                  >
                    <FiColumns /> {compare.includes(x.slug) ? 'در مقایسه' : 'افزودن به مقایسه'}
                  </button>
                  <button
                    type="button"
                    className={`ip-icon-btn${favorites.includes(x.slug) ? ' is-on' : ''}`}
                    aria-pressed={favorites.includes(x.slug)}
                    onClick={() => onToggleFavorite(x.slug)}
                  >
                    <motion.span
                      key={favorites.includes(x.slug) ? 'on' : 'off'}
                      className="tc-heart"
                      initial={still ? false : { scale: 0.4 }}
                      animate={{ scale: [0.4, 1.45, 1] }}
                      transition={t({ duration: 0.45 })}
                    >
                      <FiHeart />
                    </motion.span>
                    {favorites.includes(x.slug) ? 'در علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'}
                  </button>
                </div>
                {isActive && notice && <p className="ip-notice" role="status">{notice}</p>}
              </div>
            </motion.article>
          )
        })}

        {n > 1 && (
          <>
            <button type="button" className="tc-arrow is-prev" aria-label="مدرس قبلی" onClick={() => onSelect(active - 1)}><FiChevronRight /></button>
            <button type="button" className="tc-arrow is-next" aria-label="مدرس بعدی" onClick={() => onSelect(active + 1)}><FiChevronLeft /></button>
          </>
        )}
      </div>

      <AnimatePresence>
        {toast > 0 && (
          <motion.div
            key={toast}
            className="tc-toast"
            role="status"
            initial={still ? false : { y: 30, opacity: 0, scale: 0.8 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -20, opacity: 0 }}
            transition={t({ type: 'spring', stiffness: 380, damping: 20 })}
          >
            <strong>+۱</strong> مدرس کشف شد: {teacher?.name}
          </motion.div>
        )}
      </AnimatePresence>

      {!showCompare && <p className="tc-hint" aria-hidden="true">بکشید یا با فلش‌ها بین مدرسین جابه‌جا شوید</p>}
    </motion.div>
  )
}
