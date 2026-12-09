import { normalizePhone } from './ippanel.js'

/**
 * Phone numbers of everyone enrolled on the class platform, read through its
 * root-token API:
 *   GET /api/courses?includeHidden=true      every course, hidden ones too
 *   GET /api/courses/:id/students            that course's enrolled students
 * Auth is `Authorization: Bearer <root key>` (x-api-key also works there).
 *
 * Used to keep newcomer-only gatherings (`status.newcomersOnly` in events.json)
 * closed to existing students. The response shapes were taken from the other
 * project's description, not its source, so the parsing below accepts the
 * usual variants (bare array or `{ courses | students | items | data: [...] }`,
 * `phone` / `phoneNumber` / `mobile`).
 *
 * The whole set is cached: a purchase must not cost one request per course.
 * A failed refresh falls back to the last good set for up to a day; with no
 * set at all the caller gets a StudentsUnavailable and refuses the purchase —
 * letting a student through because the platform was down is what this exists
 * to prevent. No URL/key configured means "no check" (how local dev runs).
 */

const BASE_URL = (process.env.STUDENTS_API_URL || '').replace(/\/+$/, '')
const API_KEY = process.env.STUDENTS_API_KEY || ''
const TIMEOUT_MS = Number(process.env.STUDENTS_API_TIMEOUT_MS || 8000)
const FRESH_MS = 10 * 60 * 1000
const STALE_MS = 24 * 60 * 60 * 1000
const PARALLEL = 5

export class StudentsUnavailable extends Error {
  constructor(message) {
    super(message)
    this.name = 'StudentsUnavailable'
  }
}

export function studentsCheckConfigured() {
  return Boolean(BASE_URL && API_KEY)
}

async function get(path) {
  let res
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      headers: { Authorization: `Bearer ${API_KEY}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (e) {
    throw new StudentsUnavailable(`class platform unreachable at ${BASE_URL}: ${e.message}`)
  }
  if (!res.ok) throw new StudentsUnavailable(`class platform ${path} answered ${res.status}`)
  return res.json()
}

function listOf(data, ...keys) {
  if (Array.isArray(data)) return data
  for (const k of [...keys, 'items', 'data', 'results']) {
    if (Array.isArray(data?.[k])) return data[k]
    if (Array.isArray(data?.data?.[k])) return data.data[k]
  }
  return []
}

const phoneOf = (s) => normalizePhone(s?.phone ?? s?.phoneNumber ?? s?.phone_number ?? s?.mobile ?? '')

async function fetchAll() {
  const courses = listOf(await get('/api/courses?includeHidden=true'), 'courses')
  const ids = courses.map((c) => c?.id ?? c?._id).filter((id) => id != null)

  const phones = new Set()
  for (let i = 0; i < ids.length; i += PARALLEL) {
    const batch = await Promise.all(
      ids.slice(i, i + PARALLEL).map((id) => get(`/api/courses/${encodeURIComponent(id)}/students`)),
    )
    for (const data of batch) {
      for (const s of listOf(data, 'students')) {
        const p = phoneOf(s)
        if (p) phones.add(p)
      }
    }
  }
  return phones
}

let cache = null // { phones: Set, at: number }
let inflight = null

async function studentPhones() {
  const now = Date.now()
  if (cache && now - cache.at < FRESH_MS) return cache.phones

  if (!inflight) {
    inflight = fetchAll()
      .then((phones) => {
        cache = { phones, at: Date.now() }
        return phones
      })
      .finally(() => {
        inflight = null
      })
  }
  try {
    return await inflight
  } catch (err) {
    if (cache && now - cache.at < STALE_MS) {
      console.warn('student list refresh failed, using the last good copy:', err.message)
      return cache.phones
    }
    throw err instanceof StudentsUnavailable ? err : new StudentsUnavailable(err.message)
  }
}

/**
 * true if this phone belongs to an enrolled student; false when it does not or
 * when the check is not configured. Throws StudentsUnavailable when it is
 * configured but no student list can be had.
 */
export async function isStudentPhone(phone) {
  if (!studentsCheckConfigured()) return false
  const p = normalizePhone(phone)
  if (!p) return false
  return (await studentPhones()).has(p)
}
