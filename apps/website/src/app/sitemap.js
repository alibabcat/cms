import { getCourses, getAllEvents } from '@/lib/courses.js'
import { getArticles } from '@/lib/articles.js'
import { getAllInstructors } from '@/lib/instructors.js'
import { SITE_URL } from '@/lib/seo.js'

// Regenerated in the background about once a minute (the instructor and ERP reads
// cache for 60s, which sets the pace; this 300 is only the upper bound), so a course
// added in the ERP or an instructor published in /admin/instructors appears without a
// deploy. A sitemap.js is otherwise built once, at `next build`.
export const revalidate = 300

const url = (path) => `${SITE_URL}${path}`
// One source being down leaves its pages out of this copy, not the whole sitemap.
const safe = (p) => Promise.resolve().then(p).catch(() => [])

export default async function sitemap() {
  const [courses, events, instructors, articles] = await Promise.all([
    safe(() => getCourses()),
    safe(() => getAllEvents()),
    safe(() => getAllInstructors()),
    safe(() => getArticles()),
  ])

  return [
    { url: url('/'), changeFrequency: 'daily', priority: 1 },
    { url: url('/courses'), changeFrequency: 'daily', priority: 0.9 },
    ...courses.map((c) => ({ url: url(`/courses/${encodeURIComponent(c.slug)}`), changeFrequency: 'weekly', priority: 0.9 })),
    ...instructors.map((i) => ({ url: url(`/instructors/${encodeURIComponent(i.slug)}`), changeFrequency: 'weekly', priority: 0.7 })),
    { url: url('/gatherings'), changeFrequency: 'weekly', priority: 0.6 },
    ...events.map((e) => ({ url: url(`/gatherings/${encodeURIComponent(e.slug)}`), changeFrequency: 'weekly', priority: 0.6 })),
    { url: url('/articles'), changeFrequency: 'weekly', priority: 0.6 },
    ...articles.map((a) => ({
      url: url(`/articles/${encodeURIComponent(a.slug)}`),
      lastModified: a.createdAt ? new Date(a.createdAt) : undefined,
      changeFrequency: 'monthly',
      priority: 0.5,
    })),
    { url: url('/questionnaire'), changeFrequency: 'monthly', priority: 0.5 },
    { url: url('/about'), changeFrequency: 'monthly', priority: 0.4 },
    { url: url('/contact'), changeFrequency: 'yearly', priority: 0.3 },
  ]
}
