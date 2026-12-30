import { connection } from 'next/server'
import AdminLinks from '@/admin/AdminLinks.jsx'
import { getCourses } from '@/lib/courses.js'
import { getArticles } from '@/lib/articles.js'

export const metadata = { title: 'لینک‌های کوتاه' }

export default async function Page() {
  // Per request, so a course added in the ERP shows without a rebuild.
  await connection()
  const courses = await getCourses().catch(() => [])
  // The pages under a target, offered once it is picked: each course, each article.
  const subTargets = {
    '/courses': courses.map((c) => [`/courses/${c.slug}`, c.title]),
    '/articles': (await getArticles()).map((a) => [`/articles/${a.slug}`, a.title]),
  }
  return <AdminLinks subTargets={subTargets} />
}
