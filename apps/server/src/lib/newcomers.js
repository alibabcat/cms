import { isStudentPhone, StudentsUnavailable } from '../services/students.js'

export const STUDENT_BLOCKED_MESSAGE = 'این نشست ویژه مخاطبین جدید است و شماره شما به‌عنوان دانشجوی کیاوش ثبت شده است. منتظر حضور شما در نشست‌های بعدی هستیم.'
export const STUDENTS_UNAVAILABLE_MESSAGE = 'امکان بررسی ثبت‌نام در حال حاضر وجود ندارد؛ لطفاً چند دقیقه دیگر دوباره تلاش کنید.'

/**
 * Whether `phone` may register for `event`. A newcomer-only gathering refuses
 * anyone whose phone is on the class platform's student list.
 * Returns { ok: true } or { ok: false, status, message, isStudent? }.
 */
export async function checkNewcomer(event, phone) {
  if (!event.newcomersOnly) return { ok: true }
  try {
    if (await isStudentPhone(phone)) {
      return { ok: false, status: 403, isStudent: true, message: STUDENT_BLOCKED_MESSAGE }
    }
    return { ok: true }
  } catch (err) {
    if (!(err instanceof StudentsUnavailable)) throw err
    console.error('student check failed:', err.message)
    return { ok: false, status: 503, message: STUDENTS_UNAVAILABLE_MESSAGE }
  }
}
