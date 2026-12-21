'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, useReducedMotion } from 'motion/react'
import { saveChoice, COMPARE_MAX, compareKey as compareKeyOf, PICKER_DEFAULTS } from '@/components/instructors/labels.js'
import ChoiceConfirm from '@/components/instructors/ChoiceConfirm.jsx'
import { isFull } from '@/components/instructors/SeatMeter.jsx'
import TeacherCarousel from '@/components/instructors/TeacherCarousel.jsx'
import { track, trackOnce } from '@/lib/track.js'
import '@/components/instructors/instructors.css'

const SIMPLE_KEY = 'kiawosch.pickerSimple'

/** Fired with a teacher's slug to open the carousel at them. */
export const OPEN_TEACHER_EVENT = 'kiawosch:open-teacher'

/**
 * The link address that opens the carousel: `#instructors` (the «انتخاب مدرس» buttons),
 * or `#instructors:<slug>` to open it at that teacher (the links back from a profile).
 */
const HASH = '#instructors'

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
 * «الان وقتشه»: choosing the course's teacher, in the carousel modal (TeacherCarousel).
 * The page has no section of its own for it: the carousel opens from the «مدرسین دوره»
 * cards (OPEN_TEACHER_EVENT, at that teacher) and from any link to `#instructors` (the
 * «انتخاب مدرس» buttons, and the links back from a teacher's profile), at the teacher
 * looked at last.
 *
 * «انتخاب این مدرس» shows the choice card («در انتظار تکمیل ثبت‌نام») and then hands
 * over to the course's existing registration: nothing here books a seat. A full class
 * stays browsable but cannot be chosen (GM-16, CM-06); the ERP takes the seat only once
 * the deposit is confirmed.
 *
 * `settings` come from /admin/settings (AD-11): whether there are effects at all, the
 * entry clips and whether a sound toggle is offered. A visitor can switch to the simple
 * mode themselves, and the system's reduced-motion setting always wins (GM-17).
 */
export default function InstructorPicker({ course, teachers, settings = PICKER_DEFAULTS }) {
  const reduce = useReducedMotion()
  const lastKey = `kiawosch.lastInstructor:${course.id}`
  const seenKey = `kiawosch.seenInstructors:${course.id}`
  const compareKey = compareKeyOf(course.id)
  const favKey = 'kiawosch.favoriteInstructors'

  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState([])
  const [compare, setCompare] = useState([])
  const [favorites, setFavorites] = useState([])
  const [notice, setNotice] = useState('')
  const [chosen, setChosen] = useState(null)
  const [simpleByUser, setSimpleByUser] = useState(false)
  // Sound starts off on every visit; the visitor turns it on (GM-06, UX-11).
  const [soundOn, setSoundOn] = useState(false)
  const courseId = String(course.id)

  // Restored after hydration (storage is browser-only): the last teacher looked at, so
  // the carousel opens where the visitor left it.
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

  const teacher = teachers[active]

  // A teacher counts as seen once they are the middle card of the open carousel.
  useEffect(() => {
    if (!teacher || !open) return
    sessionStorage.setItem(lastKey, teacher.slug)
    setSeen((prev) => {
      if (prev.includes(teacher.slug)) return prev
      const next = [...prev, teacher.slug]
      writeJson(sessionStorage, seenKey, next)
      return next
    })
  }, [teacher, open, lastKey, seenKey])

  const select = useCallback((idx) => {
    const n = teachers.length
    const i = ((idx % n) + n) % n
    setActive(i)
    setNotice('')
    track('card_select', { courseId, instructor: teachers[i]?.slug })
    if (soundOn) playTick()
  }, [teachers, courseId, soundOn])

  const show = useCallback(() => {
    setOpen(true)
    // «ورود به بخش انتخاب» (BI-02), once per course and visit.
    trackOnce(`picker:${courseId}`, 'picker_view', { courseId })
  }, [courseId])

  // Closing also takes `#instructors` off the address, so the same link opens it again.
  const closeCarousel = useCallback(() => {
    setOpen(false)
    if (window.location.hash.startsWith(HASH)) history.replaceState(null, '', window.location.pathname + window.location.search)
  }, [])

  // A «مدرسین دوره» card: the carousel at that teacher.
  useEffect(() => {
    const onOpen = (e) => {
      const i = teachers.findIndex((t) => t.slug === e.detail)
      if (i < 0) return
      select(i)
      show()
    }
    window.addEventListener(OPEN_TEACHER_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_TEACHER_EVENT, onOpen)
  }, [teachers, select, show])

  // `#instructors`: on arrival (a link from a profile) and from the page's own buttons.
  useEffect(() => {
    const onHash = () => {
      const hash = decodeURIComponent(window.location.hash)
      if (hash !== HASH && !hash.startsWith(`${HASH}:`)) return
      const i = teachers.findIndex((t) => t.slug === hash.slice(HASH.length + 1))
      if (i >= 0) select(i)
      show()
    }
    onHash()
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [show, select, teachers])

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
    closeCarousel()
    setChosen(t)
  }

  function toggleSimple() {
    const next = !simpleByUser
    setSimpleByUser(next)
    writeJson(localStorage, SIMPLE_KEY, next)
  }

  const compared = useMemo(() => compare.map((s) => teachers.find((t) => t.slug === s)).filter(Boolean), [compare, teachers])

  if (!teacher) return null
  // Simple mode: no movement and no clips, for the admin's setting, the visitor's choice
  // or the system's reduced-motion preference.
  const still = reduce || simpleByUser || !settings.effects

  return (
    <>
      <AnimatePresence>
        {open && (
          <TeacherCarousel
            course={course}
            teachers={teachers}
            active={active}
            onSelect={select}
            onClose={closeCarousel}
            still={still}
            settings={settings}
            compare={compare}
            compared={compared}
            favorites={favorites}
            seen={seen}
            notice={notice}
            onToggleCompare={toggleCompare}
            onToggleFavorite={toggleFavorite}
            onChoose={choose}
            simpleToggle={settings.effects && !reduce ? { on: simpleByUser, toggle: toggleSimple } : null}
            soundToggle={settings.sound ? { on: soundOn, toggle: () => setSoundOn((v) => !v) } : null}
          />
        )}
      </AnimatePresence>

      {/* «بازگشت و انتخاب مدرس دیگر» opens the carousel again. */}
      {chosen && <ChoiceConfirm course={course} teacher={chosen} onClose={() => setChosen(null)} onBack={() => { setChosen(null); show() }} />}
    </>
  )
}
