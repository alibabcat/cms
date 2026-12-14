import { prisma } from '../config.js'
import { erpAsset } from '../services/erp.js'
import { displayOrder } from './instructors.js'

/**
 * «الان وقتشه» teachers now live in the ERP (GET /public/teachers: every active teacher
 * with the courses they teach, each with its class and seats). This site keeps only what
 * is its own: student videos and written reviews, linked to an ERP teacher by `teacherId`.
 *
 * The rows are returned in the shape the site's Instructor rows had, so the pages and
 * components keep reading the same fields; `id` is now the ERP teacher's id (a string),
 * `courseIds` the ERP products they teach, and each has `courses` with `seats`
 * ({ capacity, taken, remaining, full }; null for a mentor).
 */

const ERP_API_URL = (process.env.ERP_API_URL || 'http://localhost:4600/api').replace(/\/+$/, '')
const TTL_MS = 60_000

let cache = null // { at, rows }

/** Only pictures the ERP itself serves go through /erp-media; a URL kept from this site's own uploads stays as it is. */
export function teacherAsset(url) {
  const value = String(url || '')
  return value.startsWith('/api/public/') ? erpAsset(value) : value
}

export function toInstructorRow(t) {
  const asset = teacherAsset
  const courses = Array.isArray(t.courses) ? t.courses : []
  return {
    ...t,
    portraitUrl: asset(t.portraitUrl),
    poseUrl: asset(t.poseUrl),
    transitionGifUrl: asset(t.transitionGifUrl),
    cutoutUrl: asset(t.cutoutUrl),
    introVideoCover: asset(t.introVideoCover),
    ogImage: asset(t.ogImage),
    gallery: (t.gallery || []).map((g) => ({ ...g, url: asset(g.url) })),
    teachingSamples: (t.teachingSamples || []).map((s) => ({ ...s, coverUrl: asset(s.coverUrl) })),
    courseIds: courses.map((c) => String(c.productId)),
    courses,
    // Without a course in view, the first course's class stands for the teacher's.
    scheduleText: classSchedule(courses[0]),
    classMode: courses[0]?.classMode || '',
    seats: courses[0]?.seats ?? null,
  }
}

const faDigits = (text) => String(text).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d])

/**
 * A class's days and hours as one line: a course with several teachers is several
 * classes, told apart by their hours (ERP ProductTeacher startTime/endTime).
 */
export function classSchedule(course) {
  const hours = course?.startTime && course?.endTime ? `ساعت ${faDigits(course.startTime)} تا ${faDigits(course.endTime)}` : ''
  return [course?.scheduleText || '', hours].filter(Boolean).join(' · ')
}

async function fetchTeachers() {
  const res = await fetch(`${ERP_API_URL}/public/teachers`, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`ERP answered ${res.status}`)
  const data = (await res.json())?.data
  if (!Array.isArray(data)) throw new Error('ERP answered without a teacher list')
  return data.map(toInstructorRow)
}

/**
 * Every active teacher, cached a minute. A failed refresh keeps the last list it had
 * (seats a minute old at worst: the ERP checks them again when money arrives); with no
 * list at all, it throws.
 */
export async function erpTeachers({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < TTL_MS) return cache.rows
  try {
    const rows = await fetchTeachers()
    cache = { at: Date.now(), rows }
    backfillLegacyLinks(rows).catch((e) => console.warn('[teachers] legacy link backfill failed:', e.message))
    return rows
  } catch (e) {
    if (cache) {
      console.warn(`[teachers] ERP unavailable (${e.message}); using the last list`)
      return cache.rows
    }
    throw e
  }
}

/** Test hook. */
export function resetTeacherCache() { cache = null }

/**
 * One course's lineup: its teachers with that course's class and seats in place of the
 * first course's. Mentors first, then the ERP's order for that course, or rotated daily.
 */
export function forCourse(rows, courseId, { rotate = false } = {}) {
  const id = String(courseId)
  const list = rows
    .map((row) => {
      const course = row.courses.find((c) => String(c.productId) === id)
      return course ? { ...row, scheduleText: classSchedule(course), classMode: course.classMode, seats: course.seats, sortOrder: course.sortOrder ?? row.sortOrder } : null
    })
    .filter(Boolean)
  return displayOrder(list, { rotate })
}

/**
 * Videos and reviews entered before the move point at this site's old Instructor rows.
 * Each gets the ERP teacher with the same slug, once; a slug the ERP does not have yet
 * is tried again on the next refresh.
 */
async function backfillLegacyLinks(rows) {
  const bySlug = new Map(rows.map((r) => [r.slug, r.id]))
  const [videos, reviews] = await Promise.all([
    prisma.studentVideo.findMany({ where: { teacherId: null, instructorId: { not: null } }, select: { id: true, instructor: { select: { slug: true } } } }),
    prisma.instructorReview.findMany({ where: { teacherId: null, instructorId: { not: null } }, select: { id: true, instructor: { select: { slug: true } } } }),
  ])
  for (const v of videos) {
    const teacherId = bySlug.get(v.instructor?.slug)
    if (teacherId) await prisma.studentVideo.update({ where: { id: v.id }, data: { teacherId } })
  }
  for (const r of reviews) {
    const teacherId = bySlug.get(r.instructor?.slug)
    if (teacherId) await prisma.instructorReview.update({ where: { id: r.id }, data: { teacherId } })
  }
}
