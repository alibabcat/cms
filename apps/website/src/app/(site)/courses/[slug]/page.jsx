import { pageMetadata, breadcrumbJsonLd, absoluteUrl, SITE_URL, SITE_NAME } from '@/lib/seo.js'
import JsonLd from '@/components/JsonLd.jsx'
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
  return pageMetadata({
    title: course.title,
    description: course.excerpt || course.description,
    path: `/courses/${course.slug}`,
    image: course.image,
  })
}

/** schema.org Course, with the website price as its offer while registration is open. */
function courseJsonLd(course) {
  const url = `${SITE_URL}/courses/${encodeURIComponent(course.slug)}`
  const amount = course.preRegistration ? course.preRegistrationAmount : course.price
  return [
    {
      '@type': 'Course',
      '@id': `${url}#course`,
      name: course.title,
      description: course.excerpt || course.description || course.details?.tagline || course.title,
      url,
      image: course.image ? absoluteUrl(course.image) : undefined,
      inLanguage: 'fa-IR',
      educationalLevel: course.level || undefined,
      provider: { '@type': 'EducationalOrganization', name: SITE_NAME, sameAs: `${SITE_URL}/` },
      offers:
        amount > 0
          ? {
              '@type': 'Offer',
              category: 'Paid',
              // Amounts are in toman; schema.org wants an ISO currency, and IRR is rials.
              price: amount * 10,
              priceCurrency: 'IRR',
              url,
              availability: course.soldOut ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
            }
          : undefined,
    },
    breadcrumbJsonLd([
      ['دوره‌های آموزشی', '/courses'],
      [course.title, `/courses/${encodeURIComponent(course.slug)}`],
    ]),
  ]
}

export default async function CoursePage({ params }) {
  const { slug } = await params
  const course = await getCourseBySlug(slug)
  if (!course) notFound()
  // The «الان وقتشه» teachers and supervising mentor linked to this course in
  // /admin/instructors; a course with none renders as before.
  const [{ teachers, mentors, studentVideos }, settings] = await Promise.all([getCourseInstructorsWithVideos(course.id), getSettings()])
  return (
    <>
      <JsonLd data={courseJsonLd(course)} />
      <CourseDetailView
        course={course}
        teachers={teachers}
        mentors={mentors}
        studentVideos={studentVideos}
        pickerSettings={parsePickerSettings(settings.instructorPicker)}
      />
    </>
  )
}
