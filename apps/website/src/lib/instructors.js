import 'server-only'
import { serverGet } from '@/lib/server-api.js'

// «الان وقتشه» instructors, from the Express API (routes/instructors.js). Only
// published instructors and published student videos ever reach the site.

const API_ORIGIN = process.env.API_ORIGIN || 'http://localhost:4635'

/** A course's instructors split into the mentor(s) who supervise and the teachers to choose from. */
export async function getCourseInstructors(courseId) {
  // The API being down shows the course without the picker rather than failing the page.
  const list = (await serverGet(`/instructors?course=${encodeURIComponent(courseId)}`)) || []
  return {
    mentors: list.filter((i) => i.type === 'MENTOR'),
    teachers: list.filter((i) => i.type === 'TEACHER'),
  }
}

/**
 * One instructor, or null when there is none by that slug (the page answers 404).
 * Any other failure throws, so the page answers 500: a search engine retries a 5xx
 * later, but treats a 404 as the page being gone and drops it from its index.
 */
export async function getInstructorBySlug(slug) {
  const res = await fetch(`${API_ORIGIN}/api/instructors/${encodeURIComponent(slug)}`, {
    next: { revalidate: 60 },
    headers: { Accept: 'application/json' },
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`instructors API answered ${res.status}`)
  return res.json()
}

export async function getAllInstructors() {
  return (await serverGet('/instructors')) || []
}

/**
 * Any instructor, published or not, as the public page would show it (AD-12), for a
 * signed-in panel account: the visitor's own session cookie is passed on, so the API
 * decides. Null when the visitor may not preview or there is no such instructor.
 */
export async function getInstructorPreview(slug) {
  const { cookies } = await import('next/headers')
  const cookie = (await cookies()).toString()
  if (!cookie) return null
  const res = await fetch(`${API_ORIGIN}/api/instructors/admin/preview/${encodeURIComponent(slug)}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json', cookie },
  }).catch(() => null)
  return res?.ok ? res.json() : null
}
