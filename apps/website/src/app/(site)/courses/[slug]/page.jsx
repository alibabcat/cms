import { notFound } from 'next/navigation'
import { getCourseBySlug } from '@/lib/courses.js'
import CourseDetailView from '@/components/CourseDetailView.jsx'
import { getCourseInstructorsWithVideos } from '@/lib/instructors.js'
import { getSettings } from '@/lib/server-api.js'
import { parsePickerSettings } from '@/components/instructors/labels.js'

// Rendered per request, like every page under the site layout (see its `dynamic`).

export async function generateMetadata({ params }) {
  const { slug } = await params
  const course = await getCourseBySlug(slug)
  if (!course) return { title: 'دوره یافت نشد' }
  return {
    title: course.title,
    description: course.excerpt || course.description || undefined,
    alternates: { canonical: `/courses/${course.slug}` },
    openGraph: {
      title: course.title,
      description: course.excerpt || course.description || undefined,
      type: 'article',
      images: course.image ? [course.image] : undefined,
    },
  }
}

export default async function CoursePage({ params }) {
  const { slug } = await params
  const course = await getCourseBySlug(slug)
  if (!course) notFound()
  // The «الان وقتشه» teachers and supervising mentor linked to this course in
  // /admin/instructors; a course with none renders as before.
  const [{ teachers, mentors, studentVideos }, settings] = await Promise.all([getCourseInstructorsWithVideos(course.id), getSettings()])
  return (
    <CourseDetailView
      course={course}
      teachers={teachers}
      mentors={mentors}
      studentVideos={studentVideos}
      pickerSettings={parsePickerSettings(settings.instructorPicker)}
    />
  )
}
