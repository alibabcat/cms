import AdminInstructorReport from '@/admin/AdminInstructorReport.jsx'
import { getCourses } from '@/lib/courses.js'

export const metadata = { title: 'گزارش الان وقتشه' }

// Read the ERP's course list on each visit, for the course filter.
export const dynamic = 'force-dynamic'

export default async function Page() {
  const courses = await getCourses({ sort: 'oldest' }).catch(() => [])
  return <AdminInstructorReport courses={courses.map((c) => ({ id: String(c.id), title: c.title }))} />
}
