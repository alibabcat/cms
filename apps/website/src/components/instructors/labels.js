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
