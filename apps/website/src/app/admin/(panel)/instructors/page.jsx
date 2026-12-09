import AdminInstructors from '@/admin/AdminInstructors.jsx'
import { getCourses } from '@/lib/courses.js'

export const metadata = { title: 'مدرسین' }

// Read the ERP's course list on each visit, not once at build time.
export const dynamic = 'force-dynamic'

// The ERP's courses, for the «show on these courses» checkboxes. The form still
// works without them (the ERP being down only hides the list).
export default async function Page() {
  const courses = await getCourses({ sort: 'oldest' }).catch(() => [])
  return <AdminInstructors courses={courses.map((c) => ({ id: String(c.id), title: c.title }))} />
}
