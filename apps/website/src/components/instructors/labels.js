// Shared wording for the instructor picker, compare table and profile page.
export const CLASS_MODE_LABEL = { in_person: 'حضوری', online: 'آنلاین', hybrid: 'حضوری و آنلاین' }

/** The image a card shows: the background-free cut-out when there is one. */
export const cardImage = (i) => i.cutoutUrl || i.portraitUrl || ''

/** Where a chosen instructor is remembered until registration (never sent as a booking). */
export const CHOICE_KEY = 'kiawosch.instructorChoice'

export function readChoice() {
  try {
    return JSON.parse(localStorage.getItem(CHOICE_KEY) || 'null')
  } catch {
    return null
  }
}

export function saveChoice(choice) {
  try {
    localStorage.setItem(CHOICE_KEY, JSON.stringify({ ...choice, at: new Date().toISOString() }))
  } catch {}
}

export function formatDuration(sec) {
  if (!sec) return ''
  const m = Math.floor(sec / 60)
  const s = String(sec % 60).padStart(2, '0')
  return `${m.toLocaleString('fa-IR')}:${Number(s).toLocaleString('fa-IR', { minimumIntegerDigits: 2 })}`
}

/** At most this many teachers side by side (CP-01, GM-09). */
export const COMPARE_MAX = 3
/** Where a course's compare list is kept; the picker and the profile pages share it. */
export const compareKey = (courseId) => `kiawosch.compare:${courseId}`

export function readList(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(v) ? v.filter((s) => typeof s === 'string') : []
  } catch {
    return []
  }
}

export function writeList(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(list))
  } catch {}
}

/**
 * The picker's settings from /admin/settings (server lib/picker-settings.js), as stored:
 * a JSON string. Anything missing or unreadable falls back to the defaults.
 */
export const PICKER_DEFAULTS = {
  eyebrow: 'الان وقتشه',
  title: '',
  subtitle: 'مدرس خودت رو انتخاب کن',
  effects: true,
  entryClips: true,
  sound: false,
  order: 'fixed',
  faqs: [],
}

/** `keepIncomplete`: the admin form keeps FAQ rows still being typed (the server drops them on save). */
export function parsePickerSettings(raw, { keepIncomplete = false } = {}) {
  let value = {}
  try {
    value = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw || {}
  } catch {}
  const out = { ...PICKER_DEFAULTS }
  for (const k of Object.keys(PICKER_DEFAULTS)) {
    if (value[k] !== undefined && typeof value[k] === typeof PICKER_DEFAULTS[k]) out[k] = value[k]
  }
  const faqs = Array.isArray(value.faqs) ? value.faqs.filter((f) => f && typeof f === 'object') : []
  out.faqs = keepIncomplete ? faqs : faqs.filter((f) => f.q && f.a)
  return out
}

/** «برای دوره …» under a choose button, so it is clear which course the choice is for. */
export function forCourseLabel(course) {
  const title = String(course?.title || '').trim()
  if (!title) return ''
  return /^دوره[\s‌]/.test(title) ? `برای ${title}` : `برای دوره ${title}`
}
