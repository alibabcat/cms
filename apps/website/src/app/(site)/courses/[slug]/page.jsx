import { notFound } from 'next/navigation'
import { getCourseBySlug } from '@/lib/courses.js'
import CourseDetailView from '@/components/CourseDetailView.jsx'

// Rendered per request, like every page under the site layout (see its `dynamic`).

export async function generateMetadata({ params }) {
  const { slug } = await params
  const course = await getCourseBySlug(slug)
  if (!course) return { title: 'دوره یافت نشد' }
  return {
    title: course.title,
    description: course.excerpt || course.description || undefined,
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
  return <CourseDetailView course={course} />
}
