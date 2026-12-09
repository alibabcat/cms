import { notFound } from 'next/navigation'
import { getCourseBySlug } from '@/lib/courses.js'
import CourseDetailView from '@/components/CourseDetailView.jsx'
import { getCourseInstructors } from '@/lib/instructors.js'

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
  const { teachers, mentors } = await getCourseInstructors(course.id)
  return <CourseDetailView course={course} teachers={teachers} mentors={mentors} />
}
