import { prisma } from '../config.js'
import { toFaqs } from './instructors.js'

// The «الان وقتشه» picker's settings (AD-11, AD-05, LP-13), kept as one JSON value in the
// `Setting` table under PICKER_KEY and edited in /admin/settings. Public: the course page
// reads them through GET /api/settings.

export const PICKER_KEY = 'instructorPicker'

export const PICKER_DEFAULTS = Object.freeze({
  eyebrow: 'الان وقتشه',
  // '' shows «<n> نگاه، یک متد» with the number of teachers.
  title: '',
  subtitle: 'مدرس خودت رو انتخاب کن',
  // Animations on the card change; off is the simple mode for everyone.
  effects: true,
  // The selected teacher's short entry clip, where one is uploaded.
  entryClips: true,
  // Whether the picker offers a sound toggle at all. Sound is always off until the visitor turns it on.
  sound: false,
  // 'fixed': the admin's order. 'rotate': shifted by one place a day.
  order: 'fixed',
  // Questions about choosing a teacher, shown under the picker.
  faqs: [],
})

const bool = (v, fallback) => (typeof v === 'boolean' ? v : v === 'true' ? true : v === 'false' ? false : fallback)
const text = (v, fallback, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : fallback)

/** Cleaned settings from a stored or submitted value (an object or its JSON); unknown keys dropped. */
export function cleanPickerSettings(input) {
  let raw = input
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw || '{}')
    } catch {
      return { error: 'تنظیمات بخش انتخاب مدرس نامعتبر است' }
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {}
  const d = PICKER_DEFAULTS
  const faqs = toFaqs(raw.faqs ?? d.faqs)
  if (faqs.error) return faqs
  return {
    value: {
      eyebrow: text(raw.eyebrow, d.eyebrow, 80),
      title: text(raw.title, d.title, 120),
      subtitle: text(raw.subtitle, d.subtitle, 200),
      effects: bool(raw.effects, d.effects),
      entryClips: bool(raw.entryClips, d.entryClips),
      sound: bool(raw.sound, d.sound),
      order: raw.order === 'rotate' ? 'rotate' : 'fixed',
      faqs: faqs.value,
    },
  }
}

export async function readPickerSettings() {
  const row = await prisma.setting.findUnique({ where: { key: PICKER_KEY } }).catch(() => null)
  return cleanPickerSettings(row?.value).value || { ...PICKER_DEFAULTS }
}
