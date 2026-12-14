import 'server-only'
import { serverGet } from '@/lib/server-api.js'

// «الان وقتشه» instructors, from the Express API (routes/instructors.js), which reads
// them from the ERP with each class's seats. Only active teachers and published student
// videos ever reach the site.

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
